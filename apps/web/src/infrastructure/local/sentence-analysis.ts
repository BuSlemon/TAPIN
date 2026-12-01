/* 例句解析适配（学习反馈与 AI 情景训练共用）。
 * 分词、逐词信息与语法卡片全部来自旧运行时的真实工具，不生成虚构内容。
 */

import type {
  AiTrainingGrammarCard,
  AiTrainingSegmentView
} from '../../application/contracts/ai-training';
import type { ReviewSentenceAnalysis } from '../../application/contracts/review';
import type {
  LegacyGrammarCard,
  LegacySegment,
  LegacyToken,
  LegacyWord,
  LegacyWF
} from '../legacy/types';
import { num, strings, text } from './guard';

interface Segmenter {
  infoOfGroup(group: LegacySegment): {
    base?: unknown;
    reading?: unknown;
    pos?: unknown;
    meaning?: unknown;
    note?: unknown;
  } | null;
}

export function firstZh(word: LegacyWord | null): string {
  const senses = word?.senses;
  if (!Array.isArray(senses)) return '';
  for (const sense of senses) {
    const zh = text(sense.defZh);
    if (/[\u4e00-\u9fff]/.test(zh)) return zh;
    const def = text(sense.def);
    if (/[\u4e00-\u9fff]/.test(def)) return def;
  }
  return '';
}

export function toGrammarCard(card: LegacyGrammarCard, index: number): AiTrainingGrammarCard {
  return {
    id: text(card.id) || `g-${index}-${text(card.name)}`,
    name: text(card.name),
    surface: text(card.surface),
    formation: text(card.formation),
    meaning: text(card.meaning),
    role: text(card.role),
    category: text(card.category),
    level: text(card.level),
    explanation: text(card.explanation),
    usage: text(card.usage),
    example: text(card.example),
    exampleTranslation: text(card.exampleTranslation),
    similar: strings(card.similar),
    confusables: strings(card.confusables),
    mistakes: strings(card.mistakes)
  };
}

/** 把分词分组映射为可点击的逐词视图，字段口径与 AI 情景训练一致。 */
export function segmentViews(
  segmenter: Segmenter | null | undefined,
  groups: LegacySegment[]
): AiTrainingSegmentView[] {
  return groups.map((group, index) => {
    const info = segmenter && group.kind !== 'punct' ? segmenter.infoOfGroup(group) : null;
    const word = group.word ?? null;
    return {
      index,
      surface: text(group.surface),
      kind: text(group.kind),
      start: num(group.start),
      end: num(group.end),
      base: text(info?.base) || text(group.base) || text(word?.spelling) || text(group.surface),
      reading: text(group.reading) || text(info?.reading) || text(word?.kana),
      pos: text(info?.pos) || text(group.pos) || text(word?.pos),
      meaning: text(info?.meaning) || text(group.meaning) || firstZh(word),
      note: text(info?.note)
    };
  });
}

/* ---------------- 分词后处理 ----------------
 * 旧运行时会按「词 + 助动词」合并分组，也会让未收录的复数后缀单独成组：
 *   お手伝いさん / た(aux) / ち(unk) → 「お手伝いさんた」+「ち」
 * 这里只做表面拼接与分组修复，不改动旧分词器本身。
 */

const PLURAL_SUFFIXES = new Set(['たち', 'ども', 'ら']);
const HONORIFIC_SUFFIXES = new Set(['さん', 'さま', 'ちゃん', 'くん', '君', '氏', '様']);
const POLITE_PREFIXES = new Set(['お', 'ご']);

function isWordKind(kind: string): boolean {
  return kind === 'word' || kind === 'unk';
}

function endsWithAuxTa(group: LegacySegment): boolean {
  const tokens = group.tokens;
  if (Array.isArray(tokens) && tokens.length) {
    const last = tokens[tokens.length - 1];
    return text(last.kind) === 'aux' && text(last.t) === 'た';
  }
  return text(group.surface).endsWith('た');
}

function mergeGroups(prev: LegacySegment, next: LegacySegment): LegacySegment {
  const prevReading = text(prev.reading);
  const nextReading = text(next.reading) || text(next.surface);
  return {
    ...prev,
    surface: `${text(prev.surface)}${text(next.surface)}`,
    end: num(next.end),
    reading: prevReading ? `${prevReading}${nextReading}` : nextReading,
    tokens: [...(prev.tokens || []), ...(next.tokens || [])]
  };
}

function shouldMerge(prev: LegacySegment, next: LegacySegment): boolean {
  const prevSurface = text(prev.surface);
  const nextSurface = text(next.surface);
  if (!prevSurface || !nextSurface) return false;
  if (prev.kind === 'punct' || next.kind === 'punct') return false;

  const nextKind = text(next.kind);
  const prevKind = text(prev.kind);

  // たち 被切成「…た(aux)」+「ち」：补回完整复数后缀。
  if (nextSurface === 'ち' && (nextKind === 'unk' || nextKind === 'word' || nextKind === 'part') && endsWithAuxTa(prev)) {
    return true;
  }
  // 独立的复数后缀 / 敬称后缀并入前一个实词。
  if (
    (PLURAL_SUFFIXES.has(nextSurface) || HONORIFIC_SUFFIXES.has(nextSurface)) &&
    isWordKind(nextKind) &&
    isWordKind(prevKind)
  ) {
    return true;
  }
  // 接头词 お / ご 并入后一个实词。
  if (POLITE_PREFIXES.has(prevSurface) && isWordKind(prevKind) && isWordKind(nextKind)) {
    return true;
  }
  return false;
}

/** 合并被旧分词器拆开的复数后缀、敬称后缀与接头词。 */
export function repairGroups(groups: LegacySegment[]): LegacySegment[] {
  const repaired: LegacySegment[] = [];
  groups.forEach((group) => {
    const prev = repaired[repaired.length - 1];
    if (prev && num(prev.end) === num(group.start) && shouldMerge(prev, group)) {
      repaired[repaired.length - 1] = mergeGroups(prev, group);
      return;
    }
    repaired.push(group);
  });
  return repaired;
}

/** 逐词展示只保留实词：去掉助词、助动词、系动词与标点。 */
const FUNCTION_KINDS = new Set(['part', 'aux', 'auxv', 'cop', 'punct']);

export function contentSegmentViews(
  segmenter: Segmenter | null | undefined,
  groups: LegacySegment[]
): AiTrainingSegmentView[] {
  const content = repairGroups(groups).filter((group) => {
    if (FUNCTION_KINDS.has(text(group.kind))) return false;
    return !/^[\p{P}\p{S}\s]+$/u.test(text(group.surface));
  });
  return segmentViews(segmenter, content);
}

function translationOf(wf: LegacyWF, lang: string, word: LegacyWord, sentence: string): string {
  const mapped = wf.SENT_ZH?.[lang] ? text(wf.SENT_ZH[lang][sentence]) : '';
  const raw = mapped || (word.example ? text(word.example.trans) : '');
  return /[\u4e00-\u9fff]/.test(raw) ? raw : '';
}

/**
 * 为学习反馈生成整句解析。
 * 缺少分词或例句时返回 null，由调用方回退到纯例句文本。
 */
export function buildWordSentenceAnalysis(
  wf: LegacyWF,
  lang: string,
  word: LegacyWord | null
): ReviewSentenceAnalysis | null {
  const sentence = word?.example ? text(word.example.text) : '';
  const segmenter = wf.JaSeg;
  if (!word || !sentence || !segmenter) return null;

  let tokens: LegacyToken[];
  let groups: LegacySegment[];
  try {
    tokens = segmenter.tokenize(sentence, lang);
    groups = segmenter.group(tokens, sentence);
  } catch {
    return null;
  }
  if (!groups.length) return null;

  const segments = contentSegmentViews(segmenter, groups);
  const grammar: AiTrainingGrammarCard[] = [];
  const basics: AiTrainingGrammarCard[] = [];
  if (lang === 'ja' && wf.AiGrammar) {
    const cards = wf.AiGrammar.analyze(sentence, tokens, groups);
    grammar.push(...cards.map(toGrammarCard));
    basics.push(...(cards.basics || []).map(toGrammarCard));
  }

  return {
    lang,
    sentence,
    translation: translationOf(wf, lang, word, sentence),
    segments,
    grammar,
    basics
  };
}
