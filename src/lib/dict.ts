import { supabase } from './supabase';

export type DictExample = { jp: string; zh: string };

export type DictEntry = {
  id: string;
  term: string;
  reading: string;
  romaji: string;
  pos: string;
  level: string;
  meanings: string[];
  examples?: DictExample[];
};

export type DictFile = {
  schema: number | string;
  dataset: string;
  version: string;
  title: string;
  description: string;
  license: string;
  generated_at: string;
  entries: DictEntry[];
};

let cache: DictFile | null = null;
let rawCache: string | null = null;
let loading: Promise<DictFile> | null = null;
const byId = new Map<string, DictEntry>();

export const DICTIONARY_URL = '/data/dictionary-v1.json';

export async function loadDictionary(): Promise<DictFile> {
  if (cache) return cache;
  if (loading) return loading;
  loading = (async () => {
    const response = await fetch(DICTIONARY_URL, { cache: 'force-cache' });
    if (!response.ok) throw new Error(`辞书加载失败（HTTP ${response.status}）`);
    const text = await response.text();
    const parsed = JSON.parse(text) as DictFile;
    if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) {
      throw new Error('辞书数据格式不正确');
    }
    cache = parsed;
    rawCache = text;
    for (const entry of parsed.entries) byId.set(entry.id, entry);
    return parsed;
  })();
  try {
    return await loading;
  } finally {
    loading = null;
  }
}

export function getEntry(id: string): DictEntry | null {
  return byId.get(id) ?? null;
}

export function allEntries(): DictEntry[] {
  return cache?.entries ?? [];
}

export function normalize(text: string): string {
  return text.trim().toLowerCase();
}

export function searchEntries(
  entries: DictEntry[],
  query: string,
  options: { level?: string; pos?: string; limit?: number } = {},
): DictEntry[] {
  const q = normalize(query);
  const { level, pos, limit = 200 } = options;
  const result: DictEntry[] = [];
  for (const entry of entries) {
    if (level && entry.level !== level) continue;
    if (pos && entry.pos !== pos) continue;
    if (q) {
      const haystack = `${entry.term} ${entry.reading} ${entry.romaji} ${entry.meanings.join(' ')}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }
    result.push(entry);
    if (result.length >= limit) break;
  }
  if (q) {
    result.sort((a, b) => {
      const aExact = a.term === query.trim() || a.reading === query.trim() ? 0 : 1;
      const bExact = b.term === query.trim() || b.reading === query.trim() ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return a.id.localeCompare(b.id);
    });
  }
  return result;
}

export function entrySummary(entry: DictEntry): string {
  return entry.meanings.join('；');
}

export async function verifyChecksum(): Promise<{ computed: string; expected: string | null; match: boolean }> {
  await loadDictionary();
  if (rawCache == null) throw new Error('辞书尚未加载');
  const bytes = new TextEncoder().encode(rawCache);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const computed = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  const { data } = await supabase
    .from('content_datasets')
    .select('checksum')
    .eq('id', 'tapin-core-ja-zh')
    .maybeSingle();
  const expected = (data?.checksum as string | undefined) ?? null;
  return { computed, expected, match: Boolean(expected && expected === computed) };
}

export const LEVELS = ['N5', 'N4', 'N3', 'N2', 'N1'];

export function levelLabel(level: string): string {
  return level ? `JLPT ${level}` : '未分级';
}

export function posLabel(pos: string): string {
  const map: Record<string, string> = {
    名: '名词',
    代: '代词',
    动: '动词',
    形: '形容词',
    形动: '形容动词',
    副: '副词',
    连体: '连体词',
    接: '接续词',
    助: '助词',
    '名・动': '名词・动词',
  };
  return map[pos] ?? pos ?? '未分类';
}
