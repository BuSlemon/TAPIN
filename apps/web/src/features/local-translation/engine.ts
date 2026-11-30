import { findClosestSentence, normalizeSentence } from './corpus';
import { phraseTranslation, reversePhraseTranslation } from './phrases';
import { lookupProperNoun, normalizeProperNoun } from './proper-nouns';
import type { ProperNounEntry, ProperNounMatch } from './proper-nouns';
import type {
  LocalSearchHit,
  LocalSegment,
  LocalTranslationAdapters,
  LocalTranslationResult,
  LocalWord,
  TranslationConfidence,
  TranslationLang
} from './types';

const RANK: Record<TranslationConfidence, number> = { high: 3, medium: 2, low: 1 };

const SKIP_POS = /助词|助詞|助动词|助動詞|记号|記号|接续|接続|接头|接頭|接尾|词缀|词尾/;
const PUNCT_ONLY = /^[\s。、！？!?.,，；;：:「」『』（）()［］\[\]【】…—\-~〜·]+$/;
const CJK_ONLY = /^[\u4e00-\u9fff\s。、！？!?.,，；;：:「」『』（）()…—\-~〜·]+$/;
const CHUNK_SPLIT = /[，。、！？!?.,；;：:\s]+/;
const CARD_LIMIT = 8;

function firstClause(value: string): string {
  return String(value || '')
    .split(/[；;、/，,]/)[0]
    .trim();
}

function chinesePunct(value: string): string {
  return value
    .replace(/、/g, '，')
    .replace(/[!！]/g, '！')
    .replace(/[?？]/g, '？')
    .replace(/\./g, '。');
}

/** 假名 → 日语；纯拉丁 → 英语；无假名的汉字串 → 中文（可能走反向翻译）。 */
function detectLangOf(text: string): 'ja' | 'en' | 'zh' {
  if (/[\u3040-\u30ff]/.test(text)) return 'ja';
  if (/[a-zA-Z]/.test(text)) return 'en';
  if (CJK_ONLY.test(text)) return 'zh';
  return 'ja';
}

function wordFromHit(hit: LocalSearchHit, source: LocalWord['source']): LocalWord {
  return {
    id: hit.id || hit.headword,
    headword: hit.headword,
    kana: hit.kana,
    romaji: hit.romaji,
    definition: hit.definition,
    pos: hit.pos,
    confidence: hit.confidence,
    matched: hit.matched,
    reasons: hit.reasons,
    source,
    dictId: hit.dictId
  };
}

function pushWords(target: Map<string, LocalWord>, hits: LocalSearchHit[], source: LocalWord['source']): void {
  for (const hit of hits) {
    /* 同形词只保留一张卡片，避免「私（わたし/わたくし）」重复出现。 */
    const key = (hit.headword || hit.id).toLowerCase();
    if (!key) continue;
    const next = wordFromHit(hit, source);
    const current = target.get(key);
    /* 同一词条被整句检索与分词检索同时命中时，保留置信度更高的一次。 */
    if (!current || RANK[next.confidence] > RANK[current.confidence]) {
      target.set(key, next);
    }
  }
}

/** 只保留实词，避免把助词当成检索词。 */
function contentTokens(segments: LocalSegment[], lang: string): string[] {
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const segment of segments) {
    const surface = segment.base || segment.surface;
    if (!surface || PUNCT_ONLY.test(surface)) continue;
    if (lang === 'ja' && SKIP_POS.test(segment.pos)) continue;
    const key = surface.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tokens.push(surface);
    if (tokens.length >= 8) break;
  }
  return tokens;
}

function buildGloss(
  segments: LocalSegment[],
  words: LocalWord[],
  lang: 'ja' | 'en'
): string {
  const meanings = new Map<string, string>();
  for (const word of words) {
    const meaning = firstClause(word.definition);
    if (!meaning) continue;
    for (const key of [word.headword, word.kana]) {
      if (key && !meanings.has(key.toLowerCase())) meanings.set(key.toLowerCase(), meaning);
    }
  }

  const parts: string[] = [];
  for (const segment of segments) {
    const surface = segment.surface.trim();
    if (!surface) continue;
    if (PUNCT_ONLY.test(surface)) {
      parts.push(chinesePunct(surface));
      continue;
    }
    if (lang === 'ja' && SKIP_POS.test(segment.pos)) continue;

    const stripped = surface.replace(/(は|が|を|に|で|の|へ|と|も|や|か|ね|よ|ぞ|わ|な)$/, '');
    const mapped =
      meanings.get(surface.toLowerCase()) ||
      (stripped !== surface ? meanings.get(stripped.toLowerCase()) : undefined) ||
      meanings.get((segment.base || '').toLowerCase()) ||
      '';
    const direct = firstClause(segment.meaning);
    /* 带助词的片段若能在辞书里找到词干释义，优先用词干，避免「今日は→你好」这类误配。 */
    let meaning = stripped !== surface && mapped ? mapped : direct || mapped;
    if (meaning && /形容词|形容動詞|形容动词/.test(segment.pos) && meaning.endsWith('的')) {
      meaning = meaning.slice(0, -1);
    }
    if (meaning) parts.push(meaning);
  }

  const joined = parts.join(lang === 'en' ? ' ' : '').replace(/\s+([。，！？])/g, '$1').trim();
  return joined.length > 160 ? `${joined.slice(0, 160)}…` : joined;
}

/** 日语同形词补上假名，避免「茄子 → 茄子」看起来像没有翻译。 */
function withKana(text: string, words: LocalWord[], input: string, lang: 'ja' | 'en'): string {
  if (lang !== 'ja' || !text) return text;
  const normalized = normalizeSentence(input);
  const hit = words.find(
    (word) =>
      normalizeSentence(word.headword) === normalized &&
      Boolean(word.kana) &&
      word.kana !== word.headword
  );
  if (!hit || !hit.kana || text.includes(hit.kana)) return text;
  return `${text}（${hit.kana}）`;
}

/** 中文反查的拼译：单个日语词补上假名，例如「茄子（なす）」。 */
function reverseGloss(words: LocalWord[], target: 'ja' | 'en'): string {
  if (!words.length) return '';
  if (target === 'ja' && words.length === 1) {
    const [word] = words;
    if (word.kana && word.kana !== word.headword) return `${word.headword}（${word.kana}）`;
  }
  return words.map((word) => word.headword).join(target === 'en' ? ' ' : '');
}

/** 专有名词译文：日英输入给中文常用名，中文输入给日语原名并附拉丁名。 */
function properNounText(
  match: ProperNounMatch,
  target: 'ja' | 'en' | 'zh',
  input: string,
  source: 'ja' | 'en' | 'zh'
): string {
  const { entry } = match;
  if (target === 'zh') {
    let text = entry.zh;
    /* 同形日语专名（任天堂）补读音，避免看起来没翻译。 */
    if (
      source === 'ja' &&
      entry.reading &&
      entry.reading !== text &&
      normalizeSentence(text) === normalizeSentence(input)
    ) {
      text = `${text}（${entry.reading}）`;
    }
    return text;
  }
  if (target === 'en') return entry.en;
  const ja = entry.ja || entry.en;
  return entry.en && ja !== entry.en ? `${ja}（${entry.en}）` : ja;
}

function properNounDefinition(entry: ProperNounEntry): string {
  /* 词卡同时展示正式别名与梗名，方便从任意写法反查回同一专名。 */
  const seen = new Set(
    [entry.zh, entry.en, entry.ja ?? ''].map((form) => normalizeProperNoun(form))
  );
  const extras: string[] = [];
  for (const form of [...(entry.aliases ?? []), ...(entry.nicknames ?? [])]) {
    const key = normalizeProperNoun(form);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    extras.push(form);
  }
  const alias = extras.length ? `｜别称：${extras.slice(0, 4).join('、')}` : '';
  return `${entry.zh}（${entry.en}）${alias}｜${entry.description}`;
}

function properNounWord(
  match: ProperNounMatch,
  source: 'ja' | 'en' | 'zh',
  target: 'ja' | 'en' | 'zh'
): LocalWord {
  const { entry } = match;
  const headword =
    target === 'en'
      ? entry.en
      : target === 'ja'
        ? entry.ja || entry.en
        : source === 'en'
          ? entry.en
          : entry.ja || entry.en;
  return {
    id: `proper:${entry.id}`,
    headword,
    kana: target === 'en' ? entry.ja || entry.en : entry.reading || entry.ja || entry.en,
    romaji: entry.romaji ?? '',
    definition: properNounDefinition(entry),
    pos: '专有名词',
    confidence: 'high',
    matched: match.matched,
    reasons: ['专有名词优先', '别名/梗名'],
    source: 'local',
    dictId: 'proper-noun'
  };
}

/** 短词不走进语料近似检索，避免把单词命中成整段对话。 */
function shouldTryApprox(value: string, lang: 'ja' | 'en' | 'zh'): boolean {
  const normalized = normalizeSentence(value);
  if (lang === 'en') {
    return normalized.length >= 10 || /[\s]/.test(value.trim()) && normalized.length >= 6;
  }
  if (lang === 'zh') return normalized.length >= 4;
  return normalized.length >= 8;
}

/** 中文反查时优先取释义确实包含该片段的词条，避免「我→我(われ)」这类同形命中。 */
function pickReverseHit(hits: LocalSearchHit[], token: string): LocalSearchHit | null {
  if (!hits.length) return null;
    const withDef = hits.filter((hit) => hit.definition.includes(token));
    if (withDef.length) {
      /* 释义与输入完全一致的词条优先，例如「我 → 私」而不是同形汉字「我慢」。 */
      const exactDef = withDef.filter((hit) => firstClause(hit.definition) === token);
      const different = (exactDef.length ? exactDef : withDef).filter((hit) => hit.headword !== token);
      const pool = different.length ? different : exactDef.length ? exactDef : withDef;
      return [...pool].sort((a, b) => b.score - a.score || RANK[b.confidence] - RANK[a.confidence])[0];
    }
    /* 没有释义支撑时只接受同形词，避免「和子子 → 和菓子」这类模糊误配。 */
    const sameForm = hits.filter(
      (hit) => hit.headword === token || (token.length >= 2 && token.includes(hit.headword))
    );
    return sameForm.length
      ? [...sameForm].sort((a, b) => b.score - a.score || RANK[b.confidence] - RANK[a.confidence])[0]
      : null;
  }

/**
 * 创建本地翻译器。
 * 适配器负责提供语料、分词与辞书检索；本函数只做编排与兜底。
 */
export function createLocalTranslator(adapters: LocalTranslationAdapters) {
  const keyCache = new Map<string, string[]>();

  function sentenceKeys(lang: string): string[] {
    const cached = keyCache.get(lang);
    if (cached && cached.length) return cached;
    let keys: string[] = [];
    try {
      keys = adapters.sentenceKeys(lang);
    } catch {
      keys = [];
    }
    if (keys.length) keyCache.set(lang, keys);
    return keys;
  }

  async function collectWords(
    query: string,
    lang: 'ja' | 'en',
    segments: LocalSegment[]
  ): Promise<LocalWord[]> {
    const buckets = new Map<string, LocalWord>();
    const tokens = contentTokens(segments, lang);
    /* 分词检索保证顺序与覆盖率；整句检索只保留高置信命中，避免「島」这类模糊词进入列表。 */
    const wholeHits = await adapters
      .search(query, lang, tokens.length > 1 ? 2 : 4)
      .catch(() => []);
    pushWords(
      buckets,
      tokens.length > 1 ? wholeHits.filter((hit) => hit.confidence === 'high') : wholeHits,
      'local'
    );
    const requests = tokens.map((token) => adapters.search(token, lang, 2).catch(() => []));
    const results = await Promise.all(requests);
    results.forEach((hits) => {
      pushWords(buckets, hits, 'local');
    });

    if (buckets.size < 4) {
      const suggested = await adapters.suggest(query, lang, 2).catch(() => []);
      pushWords(buckets, suggested, 'suggestion');
    }

    return [...buckets.values()]
      .sort((a, b) => {
        const rank = RANK[b.confidence] - RANK[a.confidence];
        if (rank !== 0) return rank;
        return (a.source === 'local' ? 0 : 1) - (b.source === 'local' ? 0 : 1);
      })
      .slice(0, CARD_LIMIT);
  }

  /** 中文反向取词：按最长片段贪心切分，逐段反查目标语言词条。 */
  async function collectReverseWords(
    query: string,
    target: 'ja' | 'en'
  ): Promise<LocalWord[]> {
    const buckets = new Map<string, LocalWord>();
    const chunks = query.split(CHUNK_SPLIT).filter(Boolean);

    for (const chunk of chunks) {
      let index = 0;
      while (index < chunk.length) {
        const maxLen = Math.min(4, chunk.length - index);
        let consumed = 0;
        for (let len = maxLen; len >= 1; len -= 1) {
          const token = chunk.slice(index, index + len);
          if (!token.trim()) {
            consumed = len;
            break;
          }
          const hits = await adapters.search(token, target, 4).catch(() => []);
          const pick = pickReverseHit(hits, token);
          if (!pick) continue;
          const word = wordFromHit(pick, 'local');
          const key = (word.headword || word.id).toLowerCase();
          if (key && !buckets.has(key)) buckets.set(key, word);
          consumed = len;
          break;
        }
        index += consumed || 1;
      }
    }

    return [...buckets.values()]
      .sort((a, b) => RANK[b.confidence] - RANK[a.confidence])
      .slice(0, CARD_LIMIT);
  }

  /** 本地译不出或只会逐词硬拼时，交给在线机翻兜底；失败保持本地结果。 */
  async function refineWithMachine(
    result: LocalTranslationResult,
    source: 'ja' | 'en' | 'zh',
    target: 'ja' | 'en' | 'zh',
    started: number
  ): Promise<LocalTranslationResult> {
    if (!adapters.machineTranslation) return result;
    if (result.kind !== 'none' && result.kind !== 'gloss') return result;
    if (result.query.length < 2 || result.query.length > 500) return result;
    /* 单词已在本地词典精确命中时，释义通常比在线机翻更贴合辞书场景。 */
    if (
      source === 'en' &&
      result.kind === 'gloss' &&
      result.words.some(
        (word) =>
          word.confidence === 'high' &&
          normalizeSentence(word.headword) === normalizeSentence(result.query)
      )
    ) {
      return result;
    }
    let text = '';
    try {
      text = (await adapters.machineTranslation(result.query, source, target)).trim();
    } catch {
      text = '';
    }
    if (!text) return result;
    return { ...result, text, kind: 'machine', note: '', took: Date.now() - started };
  }

  async function translateToChinese(
    trimmed: string,
    lang: 'ja' | 'en',
    started: number
  ): Promise<LocalTranslationResult> {
    /* 完整命中专有名词（含别名、梗名）时，专名结果优先于普通词条与在线机翻。 */
    const proper = lookupProperNoun(trimmed);
    if (proper) {
      return {
        query: trimmed,
        lang,
        target: 'zh',
        text: properNounText(proper, 'zh', trimmed, lang),
        kind: 'proper-noun',
        note: '',
        words: [properNounWord(proper, lang, 'zh')],
        took: Date.now() - started
      };
    }

    let segments: LocalSegment[] = [];
    try {
      segments = adapters.segment(trimmed, lang);
    } catch {
      segments = [{ surface: trimmed, base: trimmed, reading: '', pos: '', meaning: '' }];
    }

    const phrase = phraseTranslation(lang, normalizeSentence(trimmed));
    let exact = '';
    if (!phrase) {
      try {
        exact = adapters.sentenceTranslation(lang, trimmed).trim();
      } catch {
        exact = '';
      }
    }
    const approxKey =
      phrase || exact || !shouldTryApprox(trimmed, lang)
        ? ''
        : findClosestSentence(trimmed, sentenceKeys(lang));
    let approx = '';
    if (approxKey) {
      try {
        approx = adapters.sentenceTranslation(lang, approxKey).trim();
      } catch {
        approx = '';
      }
    }
    const words = await collectWords(trimmed, lang, segments);

    let text = '';
    let kind: LocalTranslationResult['kind'] = 'none';
    let note = '';
    if (phrase) {
      text = phrase;
      kind = 'corpus-exact';
    } else if (exact) {
      text = exact;
      kind = 'corpus-exact';
    } else if (approx) {
      text = approx;
      kind = 'corpus-approx';
      note = '本地语料近似句';
    } else {
      /* 逐词拼译仅用于单个词；多词句子不拼接零散释义，避免生硬拼译。 */
      const gloss = contentTokens(segments, lang).length <= 1 ? buildGloss(segments, words, lang) : '';
      if (gloss) {
        /* 同形词（茄子・日本語）保留释义，避免被「与原文相同」误判成没有翻译。 */
        text = withKana(gloss, words, trimmed, lang);
        kind = 'gloss';
        note = '本地词典逐词拼译';
      }
    }
    if (!text) {
      text = '暂无本地译文';
      note = '';
    }

    const localResult: LocalTranslationResult = {
      query: trimmed,
      lang,
      target: 'zh',
      text,
      kind,
      note,
      words,
      took: Date.now() - started
    };

    /* 英语单词/短语/句子本地多为逐词硬拼，直接交给在线机翻；
     * 日语句子同理，但日语单词的释义足够准确，保留本地结果。 */
    const shouldRefine =
      lang === 'en'
        ? kind === 'none' || kind === 'gloss'
        : kind === 'none' || (kind === 'gloss' && trimmed.length >= 5);
    if (!shouldRefine) return localResult;
    return refineWithMachine(localResult, lang, 'zh', started);
  }

  async function translateFromChinese(
    trimmed: string,
    mode: TranslationLang,
    started: number
  ): Promise<LocalTranslationResult> {
    const target: 'ja' | 'en' = mode === 'en' ? 'en' : 'ja';
    /* 中文侧同样先认专名与网络别名，例如「土豆厂 → 育碧」「母鸡卡 → Ave Mujica」。 */
    const proper = lookupProperNoun(trimmed);
    if (proper) {
      return {
        query: trimmed,
        lang: 'zh',
        target,
        text: properNounText(proper, target, trimmed, 'zh'),
        kind: 'proper-noun',
        note: '',
        words: [properNounWord(proper, 'zh', target)],
        took: Date.now() - started
      };
    }

    const normalized = normalizeSentence(trimmed);
    const phrase = reversePhraseTranslation(target, normalized);
    let exact = '';
    if (!phrase) {
      try {
        exact = adapters.reverseSentence(target, normalized).trim();
      } catch {
        exact = '';
      }
    }
    let approxKey = '';
    if (!phrase && !exact && shouldTryApprox(trimmed, 'zh')) {
      let keys: string[] = [];
      try {
        keys = adapters.reverseSentenceKeys(target);
      } catch {
        keys = [];
      }
      approxKey = findClosestSentence(trimmed, keys);
    }
    let approx = '';
    if (approxKey) {
      try {
        approx = adapters.reverseSentence(target, normalizeSentence(approxKey)).trim();
      } catch {
        approx = '';
      }
    }
    let text = '';
    let kind: LocalTranslationResult['kind'] = 'none';
    let note = '';
    if (phrase) {
      text = phrase;
      kind = 'corpus-exact';
    } else if (exact) {
      text = exact;
      kind = 'corpus-exact';
    } else if (approx) {
      text = approx;
      kind = 'corpus-approx';
      note = '本地语料近似句';
    }

    let words: LocalWord[] = [];
    if (text) {
      /* 已有整句译文时，词卡展示译文本身的词条，而不是中文反查的近似结果。 */
      let segments: LocalSegment[] = [];
      try {
        segments = adapters.segment(text, target);
      } catch {
        segments = [];
      }
      words = await collectWords(text, target, segments);
    } else {
      words = await collectReverseWords(trimmed, target);
      /* 只有单个词条允许反向拼译；多词短语不拼凑词条，交给在线机翻。 */
      if (words.length === 1) {
        text = reverseGloss(words, target);
        kind = 'gloss';
        note = '本地词典反向拼译';
      }
    }
    if (!text) {
      text = target === 'ja' ? '暂无对应日语说法' : '暂无对应英语说法';
    }

    const localResult: LocalTranslationResult = {
      query: trimmed,
      lang: 'zh',
      target,
      text,
      kind,
      note,
      words,
      took: Date.now() - started
    };

    /* 中文短语靠反查词条已经足够；四字以上的整句或完全查不到时才联网机翻。 */
    const shouldRefine = kind === 'none' || (kind === 'gloss' && normalized.length >= 4);
    if (!shouldRefine) return localResult;
    return refineWithMachine(localResult, 'zh', target, started);
  }

  return {
    detectLang: detectLangOf,

    async translate(
      query: string,
      mode: TranslationLang = 'auto'
    ): Promise<LocalTranslationResult> {
      const trimmed = query.trim();
      const started = Date.now();
      if (!trimmed) {
        return { query: '', lang: 'ja', target: 'zh', text: '', kind: 'none', note: '', words: [], took: 0 };
      }

      let lang: 'ja' | 'en' | 'zh' = mode === 'auto' ? detectLangOf(trimmed) : mode;
      /* 汉字串既可能是中文，也可能是不含假名的日语词（日本語・勉強）。
       * 先确认辞书里是否有完整日语词条命中，避免把日语词误当中文反向翻译；
       * 已知专名/别名直接按中文反查处理，避免被同形普通词劫持。 */
      if (lang === 'zh' && mode === 'auto' && !lookupProperNoun(trimmed)) {
        const probe = await adapters.search(trimmed, 'ja', 1).catch(() => []);
        if (probe.some((hit) => hit.confidence === 'high' && hit.score >= 0.9)) lang = 'ja';
      }

      if (lang === 'zh') return translateFromChinese(trimmed, mode, started);
      return translateToChinese(trimmed, lang, started);
    }
  };
}

export type LocalTranslator = ReturnType<typeof createLocalTranslator>;
