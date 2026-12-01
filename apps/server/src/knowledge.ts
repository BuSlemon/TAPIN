/* 真实词库加载与检索：与 Web 共用同一份 data/*.js 静态语料，只读。
 * 模糊查词不依赖模型猜测：候选、释义、例句、级别全部来自这里的索引。
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT } from './config.ts';

export interface LexSense {
  pos: string;
  zh: string;
  en: string;
}

export interface LexExample {
  text: string;
  trans: string;
  source: string;
}

export interface LexEntry {
  entryId: string;
  lang: 'ja' | 'en';
  spelling: string;
  kana: string;
  romaji: string;
  ipa: string;
  level: string;
  pos: string;
  senses: LexSense[];
  example: LexExample | null;
  dicts: string[];
  source: 'word' | 'corpus' | 'extra';
  extra?: {
    type: string;
    domain: string;
    register: string;
    risk: string;
    verified: boolean;
    standardMeaning: string;
  };
}

export interface SearchOptions {
  lang?: string;
  level?: string;
  pos?: string;
  limit?: number;
}

export interface SearchHit {
  entryId: string;
  lang: string;
  spelling: string;
  kana: string;
  romaji: string;
  ipa: string;
  level: string;
  pos: string;
  primaryZh: string;
  senses: LexSense[];
  example: LexExample | null;
  dicts: string[];
  source: string;
  score: number;
  reasons: string[];
  extra?: LexEntry['extra'];
}

const FILES = [
  'data/words-ja.js',
  'data/words-en.js',
  'data/corpus-ja.js',
  'data/corpus-en.js',
  'data/zh-overrides.js',
  'data/dict-modern.js',
  'data/grammar-ja.js',
  'data/sent-zh.js'
];

const entries: LexEntry[] = [];
const entryIndex = new Map<string, LexEntry>();
const glossIndex = new Map<string, number[]>();
const grammarItems: Array<Record<string, unknown>> = [];
const sentZh = new Map<string, string>();
const loadErrors: string[] = [];
let builtAt = 0;
let buildMs = 0;

function loadSandbox(): Record<string, unknown> {
  const sandbox: Record<string, unknown> = { console };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  for (const relative of FILES) {
    const file = path.join(REPO_ROOT, relative);
    try {
      const code = fs.readFileSync(file, 'utf8');
      vm.runInContext(code, sandbox, { filename: relative, timeout: 30_000 });
    } catch (err) {
      loadErrors.push(`${relative}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return sandbox;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalize(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase();
}

/** 描述性提问里的功能词不参与释义匹配，避免「一个/意思/想不起」造成噪声。 */
const STOP_TOKENS = new Set([
  '一个', '个英', '英语', '语单', '单词', '日语', '本词', '英文', '中文',
  '意思', '思是', '想不', '不起', '什么', '怎么', '这个', '那个', '是不', '不是',
  '比较', '接近', '记得', '经常', '用于', '某种', '表达', '说法', '如何', '哪个',
  '词语', '词汇', '发音', '读音', '拼写', '叫做', '叫什', '么词'
]);

function pickZh(overrides: Record<string, unknown>, id: string, fallback: string): string {
  const row = overrides[id];
  if (Array.isArray(row) && typeof row[0] === 'string' && row[0]) return row[0];
  return fallback;
}

function exampleOf(raw: unknown, transHint: string): LexExample | null {
  if (!Array.isArray(raw) || typeof raw[0] !== 'string' || !raw[0]) return null;
  const text = raw[0];
  const trans = asString(raw[1]) || transHint || sentZh.get(text) || '';
  const source = asString(raw[3]) || '';
  return { text, trans, source };
}

function addEntry(entry: LexEntry): void {
  if (!entry.entryId || !entry.spelling) return;
  entries.push(entry);
  if (!entryIndex.has(entry.entryId)) entryIndex.set(entry.entryId, entry);
}

function buildCuratedWords(words: unknown[]): void {
  for (const raw of words) {
    if (!raw || typeof raw !== 'object') continue;
    const word = raw as Record<string, unknown>;
    const lang = asString(word.lang) === 'en' ? 'en' : 'ja';
    const senses = asArray(word.senses).map((sense) => {
      const item = (sense || {}) as Record<string, unknown>;
      return { pos: asString(item.pos), zh: asString(item.def), en: '' };
    });
    const example = (word.example || null) as Record<string, unknown> | null;
    addEntry({
      entryId: asString(word.id),
      lang,
      spelling: asString(word.spelling),
      kana: asString(word.kana),
      romaji: asString(word.romaji),
      ipa: asString(word.ipa),
      level: asString(word.level),
      pos: asString(word.pos),
      senses,
      example: example
        ? { text: asString(example.text), trans: asString(example.trans) || sentZh.get(asString(example.text)) || '', source: asString(example.scene) }
        : null,
      dicts: asArray(word.dicts).map(asString).filter(Boolean),
      source: 'word'
    });
  }
}

function buildCorpusJa(rows: unknown[], overrides: Record<string, unknown>): void {
  for (const raw of rows) {
    if (!Array.isArray(raw)) continue;
    const id = asString(raw[0]);
    const senses = asArray(raw[6]).map((sense) => {
      const item = asArray(sense);
      return { pos: asString(item[0]), en: asString(item[1]), zh: asString(item[2]) };
    });
    const primary = pickZh(overrides, id, senses[0]?.zh || '');
    if (primary && senses[0]) senses[0] = { ...senses[0], zh: primary };
    addEntry({
      entryId: id,
      lang: 'ja',
      spelling: asString(raw[1]),
      kana: asString(raw[2]),
      romaji: asString(raw[3]),
      ipa: '',
      level: asString(raw[4]),
      pos: asString(raw[5]),
      senses,
      example: exampleOf(raw[7], ''),
      dicts: asArray(raw[11]).map(asString).filter(Boolean),
      source: 'corpus'
    });
  }
}

function buildCorpusEn(rows: unknown[], overrides: Record<string, unknown>): void {
  for (const raw of rows) {
    if (!Array.isArray(raw)) continue;
    const id = asString(raw[0]);
    const senses = asArray(raw[5]).map((sense) => {
      const item = asArray(sense);
      return { pos: asString(item[0]), zh: asString(item[1]), en: '' };
    });
    const primary = pickZh(overrides, id, senses[0]?.zh || '');
    if (primary && senses[0]) senses[0] = { ...senses[0], zh: primary };
    addEntry({
      entryId: id,
      lang: 'en',
      spelling: asString(raw[1]),
      kana: '',
      romaji: '',
      ipa: asString(raw[2]),
      level: asString(raw[3]),
      pos: asString(raw[4]),
      senses,
      example: exampleOf(raw[6], ''),
      dicts: asArray(raw[11]).map(asString).filter(Boolean),
      source: 'corpus'
    });
  }
}

function buildExtra(rows: unknown[]): void {
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const head = asString(item.head);
    if (!head) continue;
    const examples = asArray(item.examples);
    const first = examples[0] as Record<string, unknown> | undefined;
    addEntry({
      entryId: asString(item.id),
      lang: asString(item.lang) === 'ja' ? 'ja' : 'en',
      spelling: head,
      kana: '',
      romaji: '',
      ipa: '',
      level: '',
      pos: `${asString(item.type)}${asString(item.domain) ? '·' + asString(item.domain) : ''}`,
      senses: [{ pos: asString(item.domain) || asString(item.type), zh: asString(item.zh), en: asString(item.en) }],
      example: first
        ? { text: asString(first.text), trans: asString(first.translation), source: asString(item.type) }
        : null,
      dicts: asArray(item.scenes).map(asString).filter(Boolean),
      source: 'extra',
      extra: {
        type: asString(item.type),
        domain: asString(item.domain),
        register: asString(item.register),
        risk: asString(item.risk),
        verified: false,
        standardMeaning: asString(item.standardMeaning)
      }
    });
  }
}

/** 中文/汉字二元组：用于「释义 + 记忆线索」检索，不依赖分词库。 */
function glossTokens(text: string): string[] {
  const tokens = new Set<string>();
  const runs = text.match(/[\u3400-\u9fff]+/g) || [];
  for (const run of runs) {
    if (run.length === 1) {
      tokens.add(run);
      continue;
    }
    for (let i = 0; i + 2 <= run.length; i += 1) tokens.add(run.slice(i, i + 2));
  }
  return [...tokens];
}

function buildGlossIndex(): void {
  const postings = new Map<string, number[]>();
  entries.forEach((entry, index) => {
    const text = entry.senses.map((sense) => sense.zh).join('|') + '|' + (entry.example?.trans || '');
    for (const token of glossTokens(text)) {
      const bucket = postings.get(token);
      if (bucket) bucket.push(index);
      else postings.set(token, [index]);
    }
  });
  for (const [token, list] of postings) glossIndex.set(token, list);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function initKnowledge(): void {
  const started = Date.now();
  entries.length = 0;
  entryIndex.clear();
  glossIndex.clear();
  grammarItems.length = 0;
  sentZh.clear();
  loadErrors.length = 0;

  const sandbox = loadSandbox();
  const wf = (sandbox.WF || {}) as Record<string, unknown>;
  const zhOverrides = (wf.ZH_OVERRIDES || {}) as Record<string, unknown>;
  const zhOverridesEn = (wf.ZH_OVERRIDES_EN || {}) as Record<string, unknown>;

  const sent = (wf.SENT_ZH || {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(sent)) {
    if (typeof value === 'string' && value) sentZh.set(key, value);
  }

  buildCuratedWords(asArray(wf.JA_WORDS));
  buildCuratedWords(asArray(wf.EN_WORDS));
  buildCorpusJa(asArray(wf.JA_CORPUS), zhOverrides);
  buildCorpusEn(asArray(wf.EN_CORPUS), zhOverridesEn);
  buildExtra(asArray(sandbox.DICT_EXTRA_WORDS));

  const grammar = (wf.GrammarJa || {}) as Record<string, unknown>;
  const byId = (grammar.byId || {}) as Record<string, Record<string, unknown>>;
  for (const item of Object.values(byId)) grammarItems.push(item);

  buildGlossIndex();
  builtAt = Date.now();
  buildMs = builtAt - started;
}

export function knowledgeStats(): Record<string, unknown> {
  let ja = 0;
  let en = 0;
  for (const entry of entries) {
    if (entry.lang === 'ja') ja += 1;
    else en += 1;
  }
  return {
    entries: entries.length,
    ja,
    en,
    grammar: grammarItems.length,
    glossTokens: glossIndex.size,
    sentences: sentZh.size,
    builtAt,
    buildMs,
    errors: loadErrors.slice()
  };
}

function toHit(entry: LexEntry, score: number, reasons: string[], primaryZh?: string): SearchHit {
  const senses = entry.senses.filter((sense) => sense.zh || sense.en);
  const ordered = primaryZh ? [...senses].sort((a, b) => (b.zh === primaryZh ? 1 : 0) - (a.zh === primaryZh ? 1 : 0)) : senses;
  return {
    entryId: entry.entryId,
    lang: entry.lang,
    spelling: entry.spelling,
    kana: entry.kana,
    romaji: entry.romaji,
    ipa: entry.ipa,
    level: entry.level,
    pos: entry.pos,
    primaryZh: primaryZh || entry.senses[0]?.zh || entry.senses[0]?.en || '',
    senses: ordered.slice(0, 5),
    example: entry.example,
    dicts: entry.dicts,
    source: entry.source,
    score: Number(clamp(score, 0, 1).toFixed(3)),
    reasons: reasons.slice(0, 3),
    extra: entry.extra
  };
}

/** 模糊查词：释义重合 + 拼写/读音 + 近似拼写 + 约束；候选全部来自真实词库。 */
export function search(rawQuery: string, options: SearchOptions = {}): SearchHit[] {
  const query = normalize(typeof rawQuery === 'string' ? rawQuery : '');
  if (!query) return [];
  const lang = options.lang === 'ja' || options.lang === 'en' ? options.lang : '';
  const limit = clamp(Math.round(options.limit || 8), 1, 20);
  const scores = new Map<number, number>();
  const reasons = new Map<number, string[]>();

  function bump(index: number, amount: number, reason: string): void {
    if (amount <= 0) return;
    const entry = entries[index];
    if (lang && entry.lang !== lang) return;
    if (options.level && entry.level && entry.level !== options.level) return;
    scores.set(index, (scores.get(index) || 0) + amount);
    if (reason) {
      const list = reasons.get(index) || [];
      if (!list.includes(reason)) list.push(reason);
      reasons.set(index, list);
    }
  }

  const hasHan = /[\u3400-\u9fff]/.test(query);
  const hasLatin = /[a-z]/.test(query);

  /* 1) 拼写 / 假名 / 罗马音：完全、前缀、片段。 */
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (lang && entry.lang !== lang) continue;
    const spelling = normalize(entry.spelling);
    const kana = normalize(entry.kana);
    const romaji = normalize(entry.romaji);
    let amount = 0;
    let reason = '';
    if (spelling === query || (kana && kana === query) || (romaji && romaji === query)) {
      amount = 1;
      reason = `拼写与「${entry.spelling}」完全一致`;
    } else if (
      spelling.startsWith(query) ||
      (kana && kana.startsWith(query)) ||
      (romaji && romaji.startsWith(query))
    ) {
      amount = 0.82;
      reason = `拼写以「${query}」开头`;
    } else if (query.length >= 3 && (spelling.includes(query) || (romaji && romaji.includes(query)))) {
      amount = 0.6;
      reason = `拼写包含「${query}」`;
    }
    if (amount) bump(index, amount * 0.5, reason);
  }

  /* 2) 中文释义 / 记忆线索：汉字二元组，覆盖率 + IDF 加权。 */
  const matchedZh = new Map<number, string>();
  if (hasHan) {
    const tokens = glossTokens(query).filter((token) => {
      if (STOP_TOKENS.has(token)) return false;
      const postings = glossIndex.get(token);
      /* 只出现在一个词条里的跨界二元组多半是噪声（如「强维」）。 */
      return Boolean(postings && postings.length >= 2);
    });
    let totalIdf = 0;
    const usable: Array<{ token: string; idf: number; postings: number[] }> = [];
    for (const token of tokens) {
      const postings = glossIndex.get(token);
      if (!postings || postings.length < 2) continue;
      const idf = Math.log(1 + entries.length / postings.length);
      totalIdf += idf;
      usable.push({ token, idf, postings });
    }
    if (totalIdf > 0) {
      const hitIdf = new Map<number, number>();
      const hitCount = new Map<number, number>();
      const best = new Map<number, { token: string; idf: number }>();
      for (const { token, idf, postings } of usable) {
        for (const index of postings) {
          hitIdf.set(index, (hitIdf.get(index) || 0) + idf);
          hitCount.set(index, (hitCount.get(index) || 0) + 1);
          const current = best.get(index);
          if (!current || idf > current.idf) best.set(index, { token, idf });
        }
      }
      for (const [index, idf] of hitIdf) {
        const entry = entries[index];
        if (lang && entry.lang !== lang) continue;
        const coverage = (hitCount.get(index) || 0) / usable.length;
        const idfRatio = idf / totalIdf;
        const score = 0.65 * coverage + 0.35 * idfRatio;
        const token = best.get(index)?.token || '';
        const sense = entry.senses.find((item) => token && normalize(item.zh).includes(token));
        if (sense?.zh) matchedZh.set(index, sense.zh);
        bump(index, score * 0.55, token ? `释义含「${token}」` : '');
      }
    }
  }

  /* 2b) 释义以完整查询开头时明显更贴近用户描述。 */
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (lang && entry.lang !== lang) continue;
    const primary = normalize(entry.senses[0]?.zh || '');
    if (!primary) continue;
    if (primary === query) bump(index, 0.2, `释义与「${query}」一致`);
    else if (primary.startsWith(query)) bump(index, 0.12, `释义以「${query}」开头`);
    else if (normalize(entry.senses.map((sense) => sense.zh).join('|')).includes(query)) {
      bump(index, 0.05, `释义包含「${query}」`);
    }
  }

  /* 2c) 首要释义命中时略微优先，避免同分时把僻义排前面。 */
  for (const index of [...scores.keys()]) {
    const entry = entries[index];
    const primary = normalize(entry.senses[0]?.zh || '');
    if (!primary) continue;
    const tokens = glossTokens(query).filter((token) => !STOP_TOKENS.has(token));
    if (tokens.some((token) => primary.includes(token))) bump(index, 0.05, '');
  }

  /* 3) 拼写近似（编辑距离），只对拉丁输入且不做全量高开销匹配。 */
  if (hasLatin && query.length >= 3) {
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      if (lang && entry.lang !== lang) continue;
      const spelling = normalize(entry.spelling);
      if (Math.abs(spelling.length - query.length) > 2) continue;
      const distance = levenshtein(query, spelling);
      if (distance > 0 && distance <= 2 && distance < query.length * 0.45) {
        bump(index, (1 - distance / Math.max(query.length, spelling.length)) * 0.15, `拼写近似「${entry.spelling}」`);
      }
    }
  }

  /* 4) 级别 / 词性约束：只加分，不排除；让符合描述的候选优先。 */
  if (options.level || options.pos) {
    for (const index of scores.keys()) {
      const entry = entries[index];
      if (options.level && entry.level === options.level) bump(index, 0.08, `级别 ${options.level}`);
      if (options.pos && (entry.pos.includes(options.pos) || entry.senses.some((sense) => sense.pos.includes(options.pos || '')))) {
        bump(index, 0.07, `词性符合「${options.pos}」`);
      }
    }
  }

  const ranked = [...scores.entries()]
    .map(([index, score]) => ({ index, entry: entries[index], score, reasons: reasons.get(index) || [] }))
    .sort((a, b) => b.score - a.score);

  /* 同拼写同语言只保留最高分，避免学习词表与语料重复出现。 */
  const seen = new Set<string>();
  const hits: SearchHit[] = [];
  for (const row of ranked) {
    const key = `${row.entry.lang}:${normalize(row.entry.spelling)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push(toHit(row.entry, row.score, row.reasons, matchedZh.get(row.index)));
    if (hits.length >= limit) break;
  }
  return hits;
}

export function entryById(entryId: string): SearchHit | null {
  const entry = entryIndex.get(entryId);
  if (!entry) return null;
  return toHit(entry, 1, ['按 entryId 读取']);
}

export interface GrammarHit {
  id: string;
  name: string;
  level: string;
  meaning: string;
  formation: string;
  explanation: string;
  usage: string;
  example: string;
  exampleTranslation: string;
  patterns: string[];
}

export function grammarSearch(rawQuery: string, limit = 5): GrammarHit[] {
  const query = normalize(typeof rawQuery === 'string' ? rawQuery : '');
  if (!query) return [];
  const scored: Array<{ item: GrammarHit; score: number }> = [];
  for (const raw of grammarItems) {
    const name = asString(raw.name);
    const meaning = asString(raw.meaning);
    const patterns = asArray(raw.patterns).map(asString);
    const explanation = asString(raw.explanation);
    let score = 0;
    if (normalize(name) === query) score = 1;
    else if (normalize(name).includes(query)) score = 0.85;
    else if (patterns.some((pattern) => normalize(pattern).includes(query))) score = 0.8;
    else if (normalize(meaning).includes(query)) score = 0.7;
    else if (normalize(explanation).includes(query)) score = 0.5;
    if (!score) continue;
    scored.push({
      item: {
        id: asString(raw.id),
        name,
        level: asString(raw.level),
        meaning,
        formation: asString(raw.formation),
        explanation,
        usage: asString(raw.usage),
        example: asString(raw.example),
        exampleTranslation: asString(raw.example_translation),
        patterns
      },
      score
    });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, clamp(limit, 1, 20))
    .map((row) => row.item);
}

/** 供 AI 系统提示使用的真实检索上下文。 */
export function formatForPrompt(hits: SearchHit[]): string {
  if (!hits.length) return '（本次未检索到匹配词条）';
  return hits
    .map((hit, index) => {
      const senses = hit.senses
        .slice(0, 4)
        .map((sense) => `${sense.pos ? sense.pos + '：' : ''}${sense.zh || sense.en}`)
        .join('；');
      const example = hit.example ? `；例句：${hit.example.text}${hit.example.trans ? '（' + hit.example.trans + '）' : ''}` : '';
      return `${index + 1}. [${hit.entryId}] ${hit.spelling}${hit.kana ? '（' + hit.kana + ' / ' + hit.romaji + '）' : ''}${hit.ipa ? ' ' + hit.ipa : ''}｜${hit.pos}｜${hit.level || '未标注'}｜${senses}${example}`;
    })
    .join('\n');
}
