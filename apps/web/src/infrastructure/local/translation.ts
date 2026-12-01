/* 本地翻译适配器：把旧运行时的语料/分词与辞书服务接到 features/local-translation。
 * 翻译算法本身位于 src/features/local-translation，本文件只负责取数与字段映射。 */

import type {
  DictionaryHit,
  DictionaryService,
  DictionarySuggestion
} from '../../application/contracts/dictionary';
import {
  createLocalTranslator,
  normalizeSentence,
  type LocalSearchHit,
  type LocalSegment
} from '../../features/local-translation';
import { getLegacyWF } from '../legacy/types';
import { translateOnline } from '../online/translation';
import { strings, text } from './guard';
import { firstZh } from './sentence-analysis';

function toDefinition(hit: DictionaryHit): string {
  const entry = hit.entry;
  if (entry.primaryZh) return entry.primaryZh;
  const sense = entry.senses.find((item) => item.defZh);
  return sense?.defZh || entry.shortDef || '';
}

function toLocalHit(hit: DictionaryHit): LocalSearchHit {
  const entry = hit.entry;
  const sense = entry.senses.find((item) => item.defZh) || entry.senses[0];
  return {
    id: entry.entryId || entry.headword,
    headword: entry.headword,
    kana: entry.kana || entry.headword,
    romaji: entry.romaji,
    definition: toDefinition(hit),
    pos: sense?.pos || '',
    confidence: hit.confidence,
    score: hit.score,
    matched: hit.matched,
    reasons: hit.reasons,
    dictId: strings(entry.dictIds)[0] || ''
  };
}

function toLocalSuggestion(hit: DictionarySuggestion): LocalSearchHit {
  const entry = hit.entry;
  const sense = entry.senses.find((item) => item.defZh) || entry.senses[0];
  return {
    id: entry.entryId || entry.headword,
    headword: entry.headword,
    kana: entry.kana || entry.headword,
    romaji: entry.romaji,
    definition: entry.primaryZh || sense?.defZh || entry.shortDef || '',
    pos: sense?.pos || '',
    confidence: 'low',
    score: hit.score,
    matched: hit.matched,
    reasons: hit.reasons || [],
    dictId: strings(entry.dictIds)[0] || ''
  };
}

function segmentText(input: string, lang: string): LocalSegment[] {
  const wf = getLegacyWF();
  const segmenter = wf.JaSeg;
  if (lang !== 'ja' || !segmenter) {
    return input
      .split(/[\s,，。、!?！？；;：:]+/)
      .filter(Boolean)
      .map((surface) => ({ surface, base: surface, reading: '', pos: '', meaning: '' }));
  }
  try {
    const tokens = segmenter.tokenize(input, lang);
    const groups = segmenter.group(tokens, input);
    return groups.map((group) => {
      const info = group.kind !== 'punct' ? segmenter.infoOfGroup(group) : null;
      const word = group.word ?? null;
      const meaning = text(info?.meaning) || text(group.meaning) || firstZh(word);
      return {
        surface: text(group.surface),
        base: text(info?.base) || text(group.base) || text(word?.spelling) || text(group.surface),
        reading: text(info?.reading) || text(group.reading) || text(word?.kana),
        pos: text(info?.pos) || text(group.pos) || text(word?.pos),
        meaning
      };
    });
  } catch {
    return [];
  }
}

interface ReverseIndex {
  map: Map<string, string>;
  keys: string[];
}

/** 构造一个完全离线的翻译器；dictionary 由应用服务注入。 */
export function createLocalTranslation(services: { dictionary: DictionaryService }) {
  /* 中文反查索引：把 SENT_ZH 的「原句 → 中文」倒过来，按归一化中文取最短原句。 */
  const reverseCache = new Map<string, ReverseIndex>();

  function reverseIndex(target: string): ReverseIndex {
    const cached = reverseCache.get(target);
    if (cached) return cached;
    const wf = getLegacyWF();
    const source = wf.SENT_ZH?.[target] || {};
    const map = new Map<string, string>();
    for (const [sentence, zh] of Object.entries(source)) {
      const key = normalizeSentence(text(zh));
      if (!key) continue;
      const previous = map.get(key);
      if (!previous || sentence.length < previous.length) map.set(key, sentence);
    }
    const built: ReverseIndex = { map, keys: [...map.keys()] };
    reverseCache.set(target, built);
    return built;
  }

  return createLocalTranslator({
    sentenceTranslation(lang, sentence) {
      const wf = getLegacyWF();
      const map = wf.SENT_ZH?.[lang];
      if (!map) return '';
      const value = map[sentence] ?? map[sentence.trim()];
      return typeof value === 'string' ? value : '';
    },
    sentenceKeys(lang) {
      const wf = getLegacyWF();
      const map = wf.SENT_ZH?.[lang];
      return map ? Object.keys(map) : [];
    },
    reverseSentence(target, zh) {
      return reverseIndex(target).map.get(zh) || '';
    },
    reverseSentenceKeys(target) {
      return reverseIndex(target).keys;
    },
    segment: segmentText,
    async search(query, lang, limit) {
      const res = await services.dictionary.search(query, { lang, limit, langStrict: true });
      return res.success ? res.data.results.map(toLocalHit) : [];
    },
    async suggest(query, lang, limit) {
      const res = await services.dictionary.suggest(query, limit);
      if (!res.success) return [];
      return res.data
        .filter((item) => !item.entry.lang || item.entry.lang === lang)
        .map(toLocalSuggestion);
    },
    machineTranslation: translateOnline
  });
}
