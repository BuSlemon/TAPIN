/* 辞书联网检索源：真实浏览器 fetch 公开接口，不内置任何模拟数据。
 * 单源失败只影响该源；超时、HTTP 错误与空结果都如实上报给页面。
 */

export type OnlineProviderId = 'bangumi' | 'wikipedia' | 'duckduckgo' | 'bing-jina';

export type ProviderRunState = 'ok' | 'empty' | 'error' | 'timeout' | 'unavailable' | 'canceled';

export interface ProviderSourceRef {
  url: string;
  title: string;
  publisher: string;
  retrievedAt: string;
  verified: boolean;
}

export interface ProviderCandidate {
  provider: OnlineProviderId;
  providerLabel: string;
  title: string;
  subtitle: string;
  summary: string;
  url: string;
  /** 候选类型提示：pop-culture / encyclopedia / web，页面据此映射徽章。 */
  kind: string;
  lang: string;
  matchedBy: string;
  sources: ProviderSourceRef[];
}

export interface ProviderOutcome {
  id: OnlineProviderId;
  label: string;
  state: ProviderRunState;
  detail: string;
  ms: number;
  candidates: ProviderCandidate[];
}

export interface OnlineProviderMeta {
  id: OnlineProviderId;
  label: string;
  langs: string[];
  timeoutMs: number;
}

export const ONLINE_PROVIDERS: OnlineProviderMeta[] = [
  { id: 'bangumi', label: 'Bangumi 番组', langs: ['ja'], timeoutMs: 5000 },
  { id: 'wikipedia', label: 'Wikipedia', langs: ['ja', 'en'], timeoutMs: 4500 },
  { id: 'duckduckgo', label: 'DuckDuckGo', langs: ['ja', 'en'], timeoutMs: 3500 },
  { id: 'bing-jina', label: 'Bing（Jina 读取）', langs: ['ja', 'en'], timeoutMs: 7000 }
];

export interface ProviderSearchOptions {
  query: string;
  lang: string;
  timeoutMs?: number;
  /** providerId -> disabledUntil 时间戳；未到期的源直接跳过。 */
  disabled?: Record<string, number>;
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** 外部取消信号：输入变化时中止在途请求，避免过期结果回写。 */
  signal?: AbortSignal;
}

const MAX_PER_PROVIDER = 5;

function labelOf(id: OnlineProviderId): string {
  const meta = ONLINE_PROVIDERS.find((item) => item.id === id);
  return meta ? meta.label : id;
}

function metaOf(id: OnlineProviderId): OnlineProviderMeta {
  const meta = ONLINE_PROVIDERS.find((item) => item.id === id);
  return meta || { id, label: id, langs: ['ja', 'en'], timeoutMs: 5000 };
}

/** 稳定候选键：同源同标题同链接在缓存与不同查询之间保持一致。 */
export function candidateKey(provider: string, title: string, url: string): string {
  return `${provider}:${hashText(`${title.trim().toLowerCase()}|${url.trim()}`)}`;
}

function hashText(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i += 1) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
  }
  return hash.toString(36);
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
}

function cleanText(value: string): string {
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveFetch(options: ProviderSearchOptions): typeof fetch | null {
  if (options.fetchImpl) return options.fetchImpl;
  return typeof fetch === 'function' ? fetch.bind(globalThis) : null;
}

interface FetchContext {
  fetchImpl: typeof fetch;
  timeoutMs: number;
  now: () => number;
  signal?: AbortSignal;
}

/** 把单源超时与外部取消信号合成为一个可中止信号。 */
function abortable(context: FetchContext): { signal: AbortSignal; finish: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), context.timeoutMs);
  const external = context.signal;
  const onAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    finish: () => {
      clearTimeout(timer);
      if (external) external.removeEventListener('abort', onAbort);
    }
  };
}

async function fetchJson(url: string, context: FetchContext): Promise<unknown> {
  const handle = abortable(context);
  try {
    const response = await context.fetchImpl(url, {
      signal: handle.signal,
      headers: { Accept: 'application/json, text/plain, */*' }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as unknown;
  } finally {
    handle.finish();
  }
}

async function fetchText(url: string, context: FetchContext): Promise<string> {
  const handle = abortable(context);
  try {
    const response = await context.fetchImpl(url, { signal: handle.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.text();
  } finally {
    handle.finish();
  }
}

function sourceOf(
  url: string,
  title: string,
  publisher: string,
  now: () => number
): ProviderSourceRef {
  return {
    url,
    title,
    publisher,
    retrievedAt: new Date(now()).toISOString(),
    verified: false
  };
}

function makeCandidate(
  provider: OnlineProviderId,
  lang: string,
  now: () => number,
  fields: {
    title: string;
    subtitle?: string;
    summary?: string;
    url?: string;
    kind: string;
    matchedBy: string;
    publisher: string;
  }
): ProviderCandidate | null {
  const title = cleanText(fields.title);
  if (!title) return null;
  const url = fields.url || '';
  return {
    provider,
    providerLabel: labelOf(provider),
    title,
    subtitle: cleanText(fields.subtitle || ''),
    summary: cleanText(fields.summary || '').slice(0, 320),
    url,
    kind: fields.kind,
    lang,
    matchedBy: fields.matchedBy,
    sources: url ? [sourceOf(url, `${fields.publisher}「${title}」`, fields.publisher, now)] : []
  };
}

/** Bangumi 番组计划：日本流行文化、动画、影视与游戏条目。 */
async function runBangumi(
  query: string,
  lang: string,
  context: FetchContext
): Promise<ProviderCandidate[]> {
  const url =
    `https://api.bgm.tv/search/subject/${encodeURIComponent(query)}` +
    `?type=12&responseGroup=small&max_results=${MAX_PER_PROVIDER}`;
  const data = asRecord(await fetchJson(url, context));
  const list = Array.isArray(data.list) ? data.list : [];
  const candidates: ProviderCandidate[] = [];
  list.slice(0, MAX_PER_PROVIDER).forEach((item) => {
    const record = asRecord(item);
    const name = str(record.name);
    const nameCn = str(record.name_cn);
    const title = nameCn || name;
    const id = str(record.id);
    const pageUrl = str(record.url) || (id ? `https://bgm.tv/subject/${id}` : '');
    const candidate = makeCandidate('bangumi', lang, context.now, {
      title,
      subtitle: nameCn && name && nameCn !== name ? name : '',
      summary: str(record.summary),
      url: pageUrl,
      kind: 'pop-culture',
      matchedBy: 'subject',
      publisher: 'Bangumi 番组计划'
    });
    if (candidate) candidates.push(candidate);
  });
  return candidates;
}

const WIKI_LANGS: Array<{ code: string; label: string }> = [
  { code: 'ja', label: 'Wikipedia (日本語)' },
  { code: 'en', label: 'Wikipedia (English)' },
  { code: 'zh', label: 'Wikipedia (中文)' }
];

const MAX_WIKI = 8;

/** Wikipedia 搜索 API（origin=* 允许浏览器跨域）。
 * 同时检索日 / 英 / 中文版本并合并，覆盖各领域知识而不局限于单一语言站点。 */
async function runWikipedia(
  query: string,
  lang: string,
  context: FetchContext
): Promise<ProviderCandidate[]> {
  const ordered = lang === 'en' ? [WIKI_LANGS[1], WIKI_LANGS[0], WIKI_LANGS[2]] : WIKI_LANGS;
  const settled = await Promise.allSettled(
    ordered.map(async (wiki) => {
      const host = `${wiki.code}.wikipedia.org`;
      const url =
        `https://${host}/w/api.php?action=query&list=search` +
        `&srsearch=${encodeURIComponent(query)}&srlimit=${MAX_PER_PROVIDER}` +
        `&format=json&origin=*`;
      const data = asRecord(await fetchJson(url, context));
      const search = asRecord(data.query).search;
      const items = Array.isArray(search) ? search : [];
      const candidates: ProviderCandidate[] = [];
      items.slice(0, MAX_PER_PROVIDER).forEach((item) => {
        const record = asRecord(item);
        const title = str(record.title);
        const pageUrl = title
          ? `https://${host}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`
          : '';
        const candidate = makeCandidate('wikipedia', wiki.code, context.now, {
          title,
          subtitle: host,
          summary: str(record.snippet),
          url: pageUrl,
          kind: 'encyclopedia',
          matchedBy: 'title',
          publisher: wiki.label
        });
        if (candidate) candidates.push(candidate);
      });
      return candidates;
    })
  );
  const batches: ProviderCandidate[][] = [];
  let firstError: unknown = null;
  settled.forEach((result) => {
    if (result.status === 'fulfilled') batches.push(result.value);
    else if (!firstError) firstError = result.reason;
  });
  if (!batches.length && firstError) throw firstError;
  const merged: ProviderCandidate[] = [];
  const seen = new Set<string>();
  batches.forEach((batch) => {
    batch.forEach((candidate) => {
      const key = candidate.title.trim().toLowerCase();
      if (!key || seen.has(key) || merged.length >= MAX_WIKI) return;
      seen.add(key);
      merged.push(candidate);
    });
  });
  return merged;
}

/** DuckDuckGo Instant Answer：摘要 + 相关主题。该源在实际网络中偶发超时。 */
async function runDuckDuckGo(
  query: string,
  lang: string,
  context: FetchContext
): Promise<ProviderCandidate[]> {
  const url =
    `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}` +
    `&format=json&no_html=1&skip_disambig=1`;
  const data = asRecord(await fetchJson(url, context));
  const candidates: ProviderCandidate[] = [];
  const heading = str(data.Heading);
  const abstract = str(data.AbstractText);
  const abstractUrl = str(data.AbstractURL);
  if (heading && (abstract || abstractUrl)) {
    const candidate = makeCandidate('duckduckgo', lang, context.now, {
      title: heading,
      subtitle: str(data.AbstractSource),
      summary: abstract,
      url: abstractUrl,
      kind: 'web',
      matchedBy: 'abstract',
      publisher: 'DuckDuckGo'
    });
    if (candidate) candidates.push(candidate);
  }
  const related: unknown[] = [];
  const topics = Array.isArray(data.RelatedTopics) ? data.RelatedTopics : [];
  topics.forEach((topic) => {
    const record = asRecord(topic);
    if (Array.isArray(record.Topics)) {
      record.Topics.forEach((child) => related.push(child));
    } else {
      related.push(topic);
    }
  });
  const results = Array.isArray(data.Results) ? data.Results : [];
  results.forEach((item) => related.push(item));
  related.forEach((item) => {
    if (candidates.length >= MAX_PER_PROVIDER) return;
    const record = asRecord(item);
    const rawText = str(record.Text);
    if (!rawText) return;
    const firstUrl = str(record.FirstURL);
    const [titlePart, ...rest] = rawText.split(' - ');
    const candidate = makeCandidate('duckduckgo', lang, context.now, {
      title: titlePart,
      subtitle: rest.join(' - ').slice(0, 80),
      summary: rawText,
      url: firstUrl,
      kind: 'web',
      matchedBy: 'related',
      publisher: 'DuckDuckGo'
    });
    if (candidate && !candidates.some((item2) => item2.title === candidate.title)) {
      candidates.push(candidate);
    }
  });
  return candidates;
}

/** Bing 结果经 r.jina.ai 转为 Markdown 文本，再解析标题链接；仅作为兜底源。 */
async function runBingJina(
  query: string,
  lang: string,
  context: FetchContext
): Promise<ProviderCandidate[]> {
  const langSuffix = lang === 'en' ? '&setlang=en' : '&setlang=ja';
  const url =
    `https://r.jina.ai/http://www.bing.com/search?q=${encodeURIComponent(query)}${langSuffix}`;
  const markdown = await fetchText(url, context);
  const candidates: ProviderCandidate[] = [];
  const seen = new Set<string>();
  const linkPattern = /\[([^\]\n]{2,120})\]\((https?:\/\/[^)\s]+)\)/g;
  let match = linkPattern.exec(markdown);
  while (match && candidates.length < MAX_PER_PROVIDER) {
    const title = cleanText(match[1]);
    const href = match[2];
    match = linkPattern.exec(markdown);
    if (!title || !href || seen.has(href)) continue;
    if (/bing\.com|microsoft\.com|r\.jina\.ai|go\.microsoft/i.test(href)) continue;
    seen.add(href);
    let host = '';
    try {
      host = new URL(href).hostname;
    } catch {
      host = '';
    }
    const candidate = makeCandidate('bing-jina', lang, context.now, {
      title,
      subtitle: host,
      url: href,
      kind: 'web',
      matchedBy: 'search-result',
      publisher: 'Bing 搜索'
    });
    if (candidate) candidates.push(candidate);
  }
  return candidates;
}

type ProviderRunner = (
  query: string,
  lang: string,
  context: FetchContext
) => Promise<ProviderCandidate[]>;

const RUNNERS: Record<OnlineProviderId, ProviderRunner> = {
  bangumi: runBangumi,
  wikipedia: runWikipedia,
  duckduckgo: runDuckDuckGo,
  'bing-jina': runBingJina
};

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return (error as { name?: unknown }).name === 'AbortError';
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return String(error);
}

async function runProvider(
  id: OnlineProviderId,
  query: string,
  lang: string,
  options: ProviderSearchOptions
): Promise<ProviderOutcome> {
  const meta = metaOf(id);
  const now = options.now || Date.now;
  const started = now();
  if (options.signal?.aborted) {
    return { id, label: meta.label, state: 'canceled', detail: '请求已取消', ms: 0, candidates: [] };
  }
  const fetchImpl = resolveFetch(options);
  if (!fetchImpl) {
    return {
      id,
      label: meta.label,
      state: 'unavailable',
      detail: '当前环境不支持 fetch',
      ms: 0,
      candidates: []
    };
  }
  const context: FetchContext = {
    fetchImpl,
    timeoutMs: options.timeoutMs || meta.timeoutMs,
    now,
    signal: options.signal
  };
  try {
    const candidates = await RUNNERS[id](query, lang, context);
    const ms = now() - started;
    if (!candidates.length) {
      return { id, label: meta.label, state: 'empty', detail: '无匹配候选', ms, candidates: [] };
    }
    return {
      id,
      label: meta.label,
      state: 'ok',
      detail: `${candidates.length} 条候选`,
      ms,
      candidates
    };
  } catch (error) {
    const canceled = options.signal?.aborted === true;
    return {
      id,
      label: meta.label,
      state: canceled ? 'canceled' : isAbortError(error) ? 'timeout' : 'error',
      detail: canceled
        ? '请求已取消'
        : isAbortError(error)
          ? `超过 ${context.timeoutMs}ms 未响应`
          : errorMessage(error),
      ms: now() - started,
      candidates: []
    };
  }
}

/** 并发运行与语言匹配的全部检索源；被退避禁用的源直接返回 unavailable。 */
export async function searchOnlineProviders(
  options: ProviderSearchOptions
): Promise<ProviderOutcome[]> {
  const query = options.query.trim();
  if (!query) return [];
  const lang = options.lang === 'en' ? 'en' : 'ja';
  const now = options.now || Date.now;
  const disabled = options.disabled || {};
  const tasks = ONLINE_PROVIDERS.filter((meta) => meta.langs.indexOf(lang) >= 0).map((meta) => {
    const until = disabled[meta.id] || 0;
    if (until > now()) {
      return Promise.resolve<ProviderOutcome>({
        id: meta.id,
        label: meta.label,
        state: 'unavailable',
        detail: `连续失败已暂停至 ${new Date(until).toLocaleTimeString('zh-CN', { hour12: false })}`,
        ms: 0,
        candidates: []
      });
    }
    return runProvider(meta.id, query, lang, options);
  });
  return Promise.all(tasks);
}

export interface MergedCandidate extends ProviderCandidate {
  crossChecked: boolean;
}

/** 多源合并：同名候选出现在两个及以上来源时标记 crossChecked。 */
export function mergeOutcomes(outcomes: ProviderOutcome[]): MergedCandidate[] {
  const byTitle = new Map<string, { candidate: ProviderCandidate; providers: Set<string> }>();
  outcomes.forEach((outcome) => {
    outcome.candidates.forEach((candidate) => {
      const key = candidate.title.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!key) return;
      const existing = byTitle.get(key);
      if (existing) {
        existing.providers.add(candidate.provider);
        return;
      }
      byTitle.set(key, { candidate, providers: new Set([candidate.provider]) });
    });
  });
  return Array.from(byTitle.values()).map(({ candidate, providers }) => ({
    ...candidate,
    crossChecked: providers.size >= 2
  }));
}
