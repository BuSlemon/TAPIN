/* 来源网页读取：真实调用 apps/server 的 /api/web/page，由服务端代理抓取并结构化正文。
 * 前端不直接访问外站；网络失败、契约异常均抛出带 code 的 WebPageError，不使用假数据兜底。
 */

import {
  WebPageError,
  type WebPageBlock,
  type WebPageBlockType,
  type WebPageDoc,
  type WebPageErrorCode
} from '../../application/contracts/dictionary';

const BASE = '/api/web';
const TIMEOUT_MS = 15_000;

const BLOCK_TYPES: WebPageBlockType[] = ['heading', 'paragraph', 'list', 'quote', 'code'];

const ERROR_CODES: WebPageErrorCode[] = [
  'INVALID_URL',
  'BLOCKED_HOST',
  'FETCH_FAILED',
  'TIMEOUT',
  'TOO_LARGE',
  'UNSUPPORTED_TYPE',
  'EMPTY_CONTENT',
  'HTTP_ERROR'
];

/** 错误码 → 用户可读中文提示；页面直接展示这里的中文，不暴露上游技术细节。 */
const ERROR_MESSAGE: Record<WebPageErrorCode, string> = {
  INVALID_URL: '网址无效，请返回词书重新选择来源。',
  BLOCKED_HOST: '该站点不允许抓取，请选择其他来源。',
  FETCH_FAILED: '来源网页连接失败，请稍后重试。',
  TIMEOUT: '来源网页响应超时，请稍后重试。',
  TOO_LARGE: '来源网页内容过大，暂时无法在应用内阅读。',
  UNSUPPORTED_TYPE: '该链接不是可阅读的网页，可能指向图片、PDF 或下载文件。',
  EMPTY_CONTENT: '来源网页没有可提取的正文内容。',
  HTTP_ERROR: '来源网页返回错误状态，无法读取。'
};

const MALFORMED = '来源服务返回了无法解析的内容，请稍后重试。';

export interface ReadWebPageOptions {
  signal?: AbortSignal;
  /** 便于单测注入；默认使用全局 fetch。 */
  fetchImpl?: typeof fetch;
}

function resolveFetch(fetchImpl?: typeof fetch): typeof fetch {
  if (fetchImpl) return fetchImpl;
  if (typeof fetch === 'function') return fetch.bind(globalThis);
  return (() => Promise.reject(new Error('当前环境不支持 fetch'))) as typeof fetch;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function asErrorCode(value: unknown): WebPageErrorCode | null {
  return typeof value === 'string' && ERROR_CODES.indexOf(value as WebPageErrorCode) >= 0
    ? (value as WebPageErrorCode)
    : null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

function toBlock(raw: unknown): WebPageBlock | null {
  const row = asRecord(raw);
  const type = str(row.type) as WebPageBlockType;
  if (BLOCK_TYPES.indexOf(type) < 0) return null;
  const rawText = str(row.text);
  const content = type === 'code' ? rawText.replace(/\s+$/, '') : rawText.trim();
  if (!content) return null;
  const block: WebPageBlock = { type, text: content };
  if (type === 'heading') {
    const level = num(row.level);
    block.level = level >= 1 && level <= 6 ? Math.floor(level) : 2;
  }
  if (type === 'list') block.ordered = row.ordered === true;
  return block;
}

function toTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

function toDoc(raw: unknown, requestedUrl: string): WebPageDoc {
  const row = asRecord(raw);
  const url = str(row.url) || requestedUrl;
  const blocks = Array.isArray(row.blocks)
    ? row.blocks.map(toBlock).filter((item): item is WebPageBlock => item !== null)
    : [];
  if (!blocks.length) throw new WebPageError('EMPTY_CONTENT', ERROR_MESSAGE.EMPTY_CONTENT);
  const charCount = num(row.charCount);
  return {
    requestedUrl: str(row.requestedUrl) || requestedUrl,
    url,
    title: str(row.title) || hostOf(url),
    siteName: str(row.siteName) || hostOf(url),
    byline: str(row.byline) || undefined,
    lang: str(row.lang) || undefined,
    fetchedAt: toTimestamp(row.fetchedAt),
    truncated: row.truncated === true,
    charCount: charCount > 0 ? charCount : blocks.reduce((sum, block) => sum + block.text.length, 0),
    blocks
  };
}

function abortReason(signal: AbortSignal): Error {
  const reason: unknown = signal.reason;
  return reason instanceof Error ? reason : new DOMException('请求已取消', 'AbortError');
}

/** 读取来源网页正文：15s 超时，并与调用方 signal（页面卸载）组合取消。 */
export async function readWebPage(
  input: { url: string },
  options: ReadWebPageOptions = {}
): Promise<WebPageDoc> {
  const url = str(input && input.url).trim();
  if (!url) throw new WebPageError('INVALID_URL', ERROR_MESSAGE.INVALID_URL);

  const fetchImpl = resolveFetch(options.fetchImpl);
  if (options.signal?.aborted) throw abortReason(options.signal);

  const timeoutSignal = AbortSignal.timeout(TIMEOUT_MS);
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(options.signal?.reason);
  const onTimeout = () => controller.abort(timeoutSignal.reason);
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });
  timeoutSignal.addEventListener('abort', onTimeout, { once: true });

  try {
    let response: Response;
    try {
      response = await fetchImpl(`${BASE}/page?url=${encodeURIComponent(url)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal
      });
    } catch {
      if (options.signal?.aborted) throw abortReason(options.signal);
      if (timeoutSignal.aborted) throw new WebPageError('TIMEOUT', ERROR_MESSAGE.TIMEOUT);
      throw new WebPageError('FETCH_FAILED', ERROR_MESSAGE.FETCH_FAILED);
    }

    const body: unknown = await response.json().catch(() => null);
    if (options.signal?.aborted) throw abortReason(options.signal);
    if (timeoutSignal.aborted) throw new WebPageError('TIMEOUT', ERROR_MESSAGE.TIMEOUT);

    const record = asRecord(body);
    if (!response.ok) {
      const code = asErrorCode(record.code) || 'HTTP_ERROR';
      throw new WebPageError(code, ERROR_MESSAGE[code]);
    }
    if (record.ok !== true) {
      const code = asErrorCode(record.code);
      throw new WebPageError(code || 'FETCH_FAILED', code ? ERROR_MESSAGE[code] : MALFORMED);
    }
    return toDoc(record.page, url);
  } finally {
    options.signal?.removeEventListener('abort', onExternalAbort);
    timeoutSignal.removeEventListener('abort', onTimeout);
  }
}
