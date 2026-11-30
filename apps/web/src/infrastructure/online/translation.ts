/* 在线机翻：仅在本地词典译不出、或英语/整句只能逐词硬拼时兜底。
 * 端点选用 CORS 开放的 MyMemory；失败、超额、超时都静默返回空串。 */

const ENDPOINT = 'https://api.mymemory.translated.net/get';
const CACHE_STORAGE_KEY = 'tapin.translation.online.v1';
const CACHE_LIMIT = 240;
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 6000;

type Lang = 'ja' | 'en' | 'zh';

interface CacheEntry {
  text: string;
  at: number;
}

let cache: Map<string, CacheEntry> | null = null;

function readCache(): Map<string, CacheEntry> {
  if (cache) return cache;
  cache = new Map();
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return cache;
    const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
    const now = Date.now();
    for (const [key, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry.text !== 'string' || now - entry.at > CACHE_TTL) continue;
      cache.set(key, entry);
    }
  } catch {
    cache = new Map();
  }
  return cache;
}

function writeCache(): void {
  if (!cache) return;
  try {
    const entries = [...cache.entries()].slice(-CACHE_LIMIT);
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* 存储不可用时只保留内存缓存。 */
  }
}

function pairCode(lang: Lang): string {
  if (lang === 'zh') return 'zh-CN';
  if (lang === 'ja') return 'ja-JP';
  return 'en-GB';
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

function looksInvalid(text: string): boolean {
  return /^(PLEASE|MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID)/i.test(text);
}

export async function translateOnline(input: string, source: Lang, target: Lang): Promise<string> {
  const query = input.trim();
  if (!query || query.length > 500 || source === target) return '';

  const key = `${source}>${target}:${query}`;
  const cached = readCache().get(key);
  if (cached && Date.now() - cached.at <= CACHE_TTL) return cached.text;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const pair = `${pairCode(source)}|${pairCode(target)}`;
    const url = `${ENDPOINT}?q=${encodeURIComponent(query)}&langpair=${encodeURIComponent(pair)}`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) return '';
    const data = (await response.json()) as {
      quotaFinished?: boolean;
      responseStatus?: number | string;
      responseData?: { translatedText?: string };
    };
    if (data.quotaFinished) return '';
    const status = Number(data.responseStatus);
    if (Number.isFinite(status) && status !== 200) return '';
    const text = decodeEntities(String(data.responseData?.translatedText ?? '')).trim();
    if (!text || looksInvalid(text)) return '';

    readCache().set(key, { text, at: Date.now() });
    writeCache();
    return text;
  } catch {
    return '';
  } finally {
    window.clearTimeout(timer);
  }
}
