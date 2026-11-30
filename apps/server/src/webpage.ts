/* 来源网页正文抓取：SSRF 防护 + 真实 HTTP 请求 + 可读化块抽取。 */

import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import { ProxyAgent, fetch as undiciFetch } from 'undici';

/** 抓取失败的错误码，路由层据此映射 HTTP 状态。 */
export type WebPageErrorCode =
  | 'INVALID_URL'
  | 'BLOCKED_HOST'
  | 'FETCH_FAILED'
  | 'TIMEOUT'
  | 'TOO_LARGE'
  | 'UNSUPPORTED_TYPE'
  | 'EMPTY_CONTENT'
  | 'HTTP_ERROR';

export class WebPageError extends Error {
  code: WebPageErrorCode;

  constructor(code: WebPageErrorCode, message: string) {
    super(message);
    this.name = 'WebPageError';
    this.code = code;
  }
}

export interface WebPageBlock {
  type: 'heading' | 'paragraph' | 'list' | 'quote' | 'code';
  level?: number;
  ordered?: boolean;
  text: string;
}

export interface WebPageDoc {
  requestedUrl: string;
  url: string;
  title: string;
  siteName: string;
  byline?: string | null;
  lang?: string | null;
  fetchedAt: number;
  truncated: boolean;
  charCount: number;
  blocks: WebPageBlock[];
}

export interface WebPageFetchDeps {
  fetchImpl?: typeof fetch;
  lookup?: (host: string) => Promise<Array<{ address: string; family: number }>>;
}

const TIMEOUT_MS = 12_000;
const MAX_BODY_BYTES = 3 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const MAX_BLOCKS = 200;
const MAX_CHARS = 24_000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 50;

/* 正文根内的导航模板、信息框、脚注、数据表等噪声，先整体移除再抽取。 */
const REMOVE_SELECTORS = [
  'script',
  'style',
  'noscript',
  'nav',
  'header',
  'footer',
  'aside',
  'form',
  'iframe',
  'svg',
  'canvas',
  'template',
  '.navbox',
  '.navbox-styles',
  '.infobox',
  '.sidebar',
  '.metadata',
  '.ambox',
  '.mbox-text',
  '.hatnote',
  '.mw-jump-link',
  '#toc',
  '.toc',
  '.vector-toc',
  '.mw-editsection',
  '.mw-editsection-bracket',
  '.editsection',
  'sup.reference',
  '.reference',
  '.mw-references-wrap',
  '.reflist',
  '.gallery',
  '.mw-empty-elt',
  '.shortdescription',
  '.mw-kartographer-maplink',
  '#header',
  '#nav',
  '.nav',
  '#footer',
  /* bgm.tv 侧栏面板（推荐目录、谁读这本书等）与空分区标题不属于正文。 */
  '.SimpleSidePanel',
  '#panelInterestWrapper',
  '.subject_section',
  'table'
].join(', ');

const ROOT_SELECTORS = [
  '#mw-content-text .mw-parser-output',
  'main article',
  'article',
  'main',
  '[role="main"]',
  /* bgm.tv 等站点正文在 .mainWrapper 内（#main 为空壳），排在通用 #content/body 之前。 */
  '.mainWrapper',
  '#content',
  'body'
];

/* 末尾的 .subject_summary 用于 bgm.tv 这类用裸文本 div 承载简介的站点。 */
const BLOCK_SELECTOR = 'h2, h3, h4, p, li, blockquote, pre, .subject_summary';

/**
 * 解析标准代理环境变量（HTTPS_PROXY 优先，其次 HTTP_PROXY，大小写均识别）。
 * 返回规范化后的 http(s) 代理地址；未配置或格式非法时返回 null。
 */
export function resolveProxyUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/* Node 的 fetch 默认不走系统代理；配置了代理变量时用 undici 的 ProxyAgent，模块级复用。 */
let proxyDispatcher: ProxyAgent | null | undefined;

function getProxyDispatcher(): ProxyAgent | null {
  if (proxyDispatcher === undefined) {
    const proxyUrl = resolveProxyUrl();
    proxyDispatcher = proxyUrl ? new ProxyAgent(proxyUrl) : null;
  }
  return proxyDispatcher;
}

/** 统一请求出口：注入的 fetch 优先，其次代理，最后全局 fetch。 */
async function performFetch(
  target: string,
  init: RequestInit,
  fetchImpl?: typeof fetch,
  dispatcher?: ProxyAgent | null
): Promise<Response> {
  if (fetchImpl) return fetchImpl(target, init);
  if (dispatcher) {
    /* undici 的 fetch 与 DOM fetch 契约一致，仅类型定义不同。 */
    const undiciInit = { ...init, dispatcher } as unknown as Parameters<typeof undiciFetch>[1];
    return (await undiciFetch(target, undiciInit)) as unknown as Response;
  }
  return fetch(target, init);
}

/** 合并空白并去掉零宽字符，保证块文本可直接展示。 */
function normalizeText(value: string): string {
  return value
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 纯符号或仅剩引用标记（如「[1]」「[注 1]」）的块没有可读内容，直接丢弃。 */
function isJunkText(text: string): boolean {
  const meaningful = text.replace(/\[\s*(?:注|注釈|脚注)?\s*\d+\s*\]/g, '').trim();
  return !/[\p{L}\p{N}]/u.test(meaningful);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function metaContent($: cheerio.CheerioAPI, ...selectors: string[]): string {
  for (const selector of selectors) {
    const content = $(selector).first().attr('content');
    const normalized = content ? normalizeText(content) : '';
    if (normalized) return normalized;
  }
  return '';
}

function hostnameOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

/** 去掉 <title> 末尾的站点名，例如「猫 - Wikipedia」→「猫」。 */
function stripSiteSuffix(title: string, siteName: string): string {
  if (!title) return title;
  const candidates = new Set<string>();
  if (siteName) {
    candidates.add(siteName);
    const labels = siteName.split('.').filter(Boolean);
    if (labels.length >= 2) candidates.add(labels.slice(-2).join('.'));
  }
  for (const candidate of candidates) {
    if (candidate.length < 2) continue;
    const pattern = new RegExp(`\\s*[|｜\\-–—·:：]\\s*${escapeRegExp(candidate)}\\s*$`, 'i');
    if (pattern.test(title)) {
      const stripped = title.replace(pattern, '').trim();
      if (stripped.length >= 1) return stripped;
    }
  }
  /* 兜底：末尾一段是 2～24 字的明显站点名时去掉。 */
  const generic = title.match(/^(.*\S)\s*[|｜\-–—·]\s*([^|｜\-–—·]{2,24})$/);
  if (generic && generic[1].trim().length >= 1) return generic[1].trim();
  return title;
}

function isPrivateIPv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return true;
  }
  const [a, b, c] = parts;
  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && c === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  /* 224/4 组播段及 240/4 保留段一并拒绝。 */
  if (a >= 224) return true;
  return false;
}

function parseIPv6(address: string): number[] | null {
  const raw = address.split('%')[0];
  if (!raw.includes(':')) return null;
  const halves = raw.split('::');
  if (halves.length > 2) return null;

  const parseGroups = (text: string): number[] | null => {
    const groups: number[] = [];
    for (const group of text.split(':').filter((item) => item !== '')) {
      if (group.includes('.')) {
        const v4 = group.split('.').map(Number);
        if (v4.length !== 4 || v4.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
          return null;
        }
        groups.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
        groups.push(Number.parseInt(group, 16));
      }
    }
    return groups;
  };

  const left = parseGroups(halves[0]);
  if (!left) return null;
  let groups: number[];
  if (halves.length === 2) {
    const right = parseGroups(halves[1]);
    if (!right) return null;
    const missing = 8 - left.length - right.length;
    if (missing < 0) return null;
    groups = [...left, ...new Array<number>(missing).fill(0), ...right];
  } else {
    groups = left;
  }
  if (groups.length !== 8) return null;

  const bytes: number[] = [];
  for (const group of groups) bytes.push((group >> 8) & 0xff, group & 0xff);
  return bytes;
}

function isPrivateIPv6(address: string): boolean {
  const bytes = parseIPv6(address);
  if (!bytes) return true;
  const allZero = bytes.every((byte) => byte === 0);
  const loopback = bytes.slice(0, 15).every((byte) => byte === 0) && bytes[15] === 1;
  if (allZero || loopback) return true;
  /* fc00::/7 唯一本地地址 */
  if ((bytes[0] & 0xfe) === 0xfc) return true;
  /* fe80::/10 链路本地地址 */
  if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80) return true;
  const zeroPrefix = bytes.slice(0, 10).every((byte) => byte === 0);
  /* ::ffff:a.b.c.d 映射地址与 ::a.b.c.d 兼容地址按内嵌 IPv4 判断 */
  if (zeroPrefix && bytes[10] === 0xff && bytes[11] === 0xff) {
    return isPrivateIPv4(bytes.slice(12).join('.'));
  }
  if (zeroPrefix && bytes[10] === 0 && bytes[11] === 0) {
    return isPrivateIPv4(bytes.slice(12).join('.'));
  }
  return false;
}

/** 私有 / 回环 / 链路本地 / 保留地址一律拒绝。 */
function isBlockedAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPrivateIPv4(address);
  if (version === 6) return isPrivateIPv6(address);
  return true;
}

function normalizePort(url: URL): void {
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new WebPageError('INVALID_URL', '仅支持 80/443 端口的网页');
  }
}

function checkProtocol(url: URL): void {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new WebPageError('INVALID_URL', '仅支持 http/https 网页地址');
  }
  if (url.username || url.password) {
    throw new WebPageError('INVALID_URL', '网页地址不能包含用户名或密码');
  }
  normalizePort(url);
}

const defaultLookup = (host: string): Promise<Array<{ address: string; family: number }>> =>
  dnsLookup(host, { all: true, verbatim: true });

/** 解析主机全部地址并逐一校验，防止 DNS 指向内网。 */
async function assertSafeHost(url: URL, lookup: NonNullable<WebPageFetchDeps['lookup']>): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host) throw new WebPageError('INVALID_URL', '网页地址缺少主机名');
  if (isIP(host)) {
    if (isBlockedAddress(host)) throw new WebPageError('BLOCKED_HOST', '不允许抓取内网或保留地址');
    return;
  }
  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(host);
  } catch {
    throw new WebPageError('FETCH_FAILED', '网页域名解析失败');
  }
  if (!records.length) throw new WebPageError('FETCH_FAILED', '网页域名解析失败');
  for (const record of records) {
    if (isBlockedAddress(record.address)) {
      throw new WebPageError('BLOCKED_HOST', '不允许抓取内网或保留地址');
    }
  }
}

/** 取消与超时可能来自 DOMException、AbortError 或 undici 的超时原因码。 */
function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  const cause = (err as { cause?: { code?: unknown } }).cause;
  const code = cause && typeof cause === 'object' ? (cause as { code?: unknown }).code : undefined;
  return code === 'UND_ERR_CONNECT_TIMEOUT' || code === 'UND_ERR_HEADERS_TIMEOUT' || code === 'UND_ERR_BODY_TIMEOUT';
}

/** 边读边计，超过 3MB 立即中止。 */
async function readBodyLimited(response: Response): Promise<string> {
  const declared = Number(response.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new WebPageError('TOO_LARGE', '网页内容超过 3MB 上限');
  }
  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > MAX_BODY_BYTES) {
      throw new WebPageError('TOO_LARGE', '网页内容超过 3MB 上限');
    }
    return buffer.toString('utf8');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      try {
        await reader.cancel();
      } catch {
        /* 取消失败不影响错误返回 */
      }
      throw new WebPageError('TOO_LARGE', '网页内容超过 3MB 上限');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * 从 HTML 抽取可读正文块（纯函数，便于单测）。
 * charCount 口径：截断后全部块文本的字符数之和（不含块间分隔符）。
 */
export function extractReadable(
  html: string,
  baseUrl: string
): Omit<WebPageDoc, 'requestedUrl' | 'fetchedAt'> {
  const $ = cheerio.load(html);

  const ogTitle = metaContent($, 'meta[property="og:title"]', 'meta[name="og:title"]');
  const ogSiteName = metaContent($, 'meta[property="og:site_name"]', 'meta[name="og:site_name"]');
  const ogLocale = metaContent($, 'meta[property="og:locale"]', 'meta[name="og:locale"]');
  const siteName = ogSiteName || hostnameOf(baseUrl);
  const h1Text = normalizeText($('h1').first().text());
  const pageTitle = normalizeText($('title').first().text());
  const byline = metaContent($, 'meta[name="author"]', 'meta[name="article:author"]') || null;
  const lang = normalizeText($('html').attr('lang') || '') || ogLocale || null;

  let title = ogTitle || h1Text;
  if (!title) title = stripSiteSuffix(pageTitle, siteName);

  $(REMOVE_SELECTORS).remove();

  /* 跳过空壳容器（如 bgm.tv 的 #main.mainWrapper），取第一个有实际文本的候选。 */
  let root = $('body').first();
  for (const selector of ROOT_SELECTORS) {
    const matched = $(selector)
      .toArray()
      .find((element) => normalizeText($(element).text()).length >= 2);
    if (matched) {
      root = $(matched);
      break;
    }
  }

  const blocks: WebPageBlock[] = [];
  const accepted = new Set<AnyNode>();
  let charCount = 0;
  let truncated = false;

  const candidates = root.find(BLOCK_SELECTOR).toArray();
  for (const [index, element] of candidates.entries()) {
    /* 嵌套在已抽取元素内的后代跳过，避免重复。 */
    let parent = element.parent;
    let nested = false;
    while (parent) {
      if (accepted.has(parent)) {
        nested = true;
        break;
      }
      parent = parent.parent;
    }
    if (nested) continue;

    const text = normalizeText($(element).text());
    if (text.length < 2) continue;
    if (isJunkText(text)) continue;
    if (blocks.length && blocks[blocks.length - 1].text === text) continue;

    const tag = element.tagName.toLowerCase();
    const block: WebPageBlock = { type: 'paragraph', text };
    if (tag === 'h2' || tag === 'h3' || tag === 'h4') {
      block.type = 'heading';
      block.level = Number(tag.slice(1));
    } else if (tag === 'li') {
      block.type = 'list';
      block.ordered = $(element).closest('ol, ul').first().is('ol');
    } else if (tag === 'blockquote') {
      block.type = 'quote';
    } else if (tag === 'pre') {
      block.type = 'code';
    }

    const remaining = MAX_CHARS - charCount;
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    if (block.text.length > remaining) {
      const sliced = block.text.slice(0, remaining).trim();
      truncated = true;
      if (sliced.length < 2) break;
      block.text = sliced;
      blocks.push(block);
      accepted.add(element);
      charCount += sliced.length;
      break;
    }

    blocks.push(block);
    accepted.add(element);
    charCount += block.text.length;

    if (blocks.length >= MAX_BLOCKS) {
      truncated = index < candidates.length - 1;
      break;
    }
  }

  if (!blocks.length) throw new WebPageError('EMPTY_CONTENT', '未能抽取到网页正文');

  return {
    url: baseUrl,
    title,
    siteName,
    byline,
    lang,
    truncated,
    charCount,
    blocks
  };
}

interface CacheEntry {
  doc: WebPageDoc;
  expiresAt: number;
}

const pageCache = new Map<string, CacheEntry>();

function cacheGet(key: string): WebPageDoc | null {
  const entry = pageCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    pageCache.delete(key);
    return null;
  }
  /* 命中后移到队尾，实现简单 LRU。 */
  pageCache.delete(key);
  pageCache.set(key, entry);
  return entry.doc;
}

function cacheSet(key: string, doc: WebPageDoc): void {
  pageCache.delete(key);
  while (pageCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = pageCache.keys().next();
    if (oldest.done) break;
    pageCache.delete(oldest.value);
  }
  pageCache.set(key, { doc, expiresAt: Date.now() + CACHE_TTL_MS });
}

/** 真实抓取来源网页并抽取正文；带 10 分钟进程内缓存。 */
export async function fetchWebPage(rawUrl: string, deps: WebPageFetchDeps = {}): Promise<WebPageDoc> {
  const requestedUrl = rawUrl.trim();
  let initial: URL;
  try {
    initial = new URL(requestedUrl);
  } catch {
    throw new WebPageError('INVALID_URL', '网页地址格式不正确');
  }
  checkProtocol(initial);

  const cacheKey = initial.toString();
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const fetchImpl = deps.fetchImpl;
  const dispatcher = fetchImpl ? null : getProxyDispatcher();
  const lookup = deps.lookup ?? defaultLookup;
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let current = initial;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    checkProtocol(current);
    await assertSafeHost(current, lookup);

    let response: Response;
    try {
      response = await performFetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal,
        headers: {
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'user-agent': 'Mozilla/5.0 (compatible; TAPIN-WebPage/1.0)'
        }
      }, fetchImpl, dispatcher);
    } catch (err) {
      if (isAbortError(err)) throw new WebPageError('TIMEOUT', '网页抓取超时');
      throw new WebPageError('FETCH_FAILED', '网页请求失败');
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new WebPageError('HTTP_ERROR', `上游返回 HTTP ${response.status}`);
      if (redirects === MAX_REDIRECTS) {
        throw new WebPageError('FETCH_FAILED', '网页重定向次数过多');
      }
      try {
        await response.body?.cancel();
      } catch {
        /* 忽略取消失败 */
      }
      try {
        current = new URL(location, current);
      } catch {
        throw new WebPageError('INVALID_URL', '重定向地址不合法');
      }
      continue;
    }

    if (!response.ok) {
      try {
        await response.body?.cancel();
      } catch {
        /* 忽略取消失败 */
      }
      throw new WebPageError('HTTP_ERROR', `上游返回 HTTP ${response.status}`);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      try {
        await response.body?.cancel();
      } catch {
        /* 忽略取消失败 */
      }
      throw new WebPageError('UNSUPPORTED_TYPE', '该地址不是 HTML 网页');
    }

    let html: string;
    try {
      html = await readBodyLimited(response);
    } catch (err) {
      if (err instanceof WebPageError) throw err;
      if (isAbortError(err)) throw new WebPageError('TIMEOUT', '网页抓取超时');
      throw new WebPageError('FETCH_FAILED', '网页内容读取失败');
    }

    const doc: WebPageDoc = {
      requestedUrl,
      ...extractReadable(html, current.toString()),
      fetchedAt: Date.now()
    };
    cacheSet(cacheKey, doc);
    return doc;
  }

  throw new WebPageError('FETCH_FAILED', '网页重定向次数过多');
}
