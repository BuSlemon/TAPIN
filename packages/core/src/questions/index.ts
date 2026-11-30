/* 题型引擎（阶段 3 从 js/questions.js 原样迁入，唯一权威实现）。
 * 10 种题型，全部从真实词条数据生成；数据不足时自动降级，不生成伪题。
 * 旧实现依赖的全局（LEVEL_ORDER / Audio / settings）改为显式环境参数，便于测试与平台替换。
 */

import type { QuestionKnowledge, QuestionKnowledgeExample } from './knowledge';
import { equivalentForms, toSimplified } from './answer-equivalence';

export interface QuestionWordExample {
  text?: string;
  trans?: string;
  [key: string]: unknown;
}

export interface QuestionWordSense {
  defZh?: unknown;
  def?: unknown;
  [key: string]: unknown;
}

export interface QuestionWord {
  id: string;
  lang?: string;
  spelling?: string;
  kana?: string | null;
  romaji?: string | null;
  ipa?: string | null;
  /** 东京方言音调核位置：0=平板，1=头高，n=第 n 拍后下降；null/缺省表示无数据。 */
  pitch?: number | null;
  level?: string;
  pos?: string;
  senses?: QuestionWordSense[];
  example?: QuestionWordExample | null;
  forms?: string[];
  synonyms?: string[];
  confusables?: string[];
  readings?: string[];
  antonyms?: string[];
  [key: string]: unknown;
}

export interface QuestionOption {
  id: string;
  text: string;
}

export interface Question {
  id: string;
  type: string;
  typeLabel: string;
  wordId: string;
  lang: string | undefined;
  difficulty: number;
  mode: string;
  inputMode: string | null;
  audio: boolean;
  audioText: string | null;
  hint: string | null;
  example: QuestionWordExample | null;
  promptKind?: string;
  prompt?: string;
  promptSub?: string;
  question?: string;
  highlight?: string;
  options?: QuestionOption[];
  answerId?: string;
  answerText?: string;
  accept?: string[];
  placeholder?: string;
  hintUsedDefault?: boolean;
  [key: string]: unknown;
}

export interface QuestionContext {
  index: number;
  sessionId?: string;
  kind?: 'new' | 'review' | string;
  forceTypes?: string[];
  harder?: boolean;
}

export interface QuestionsEnv {
  levelOrder?: Record<string, string[] | undefined>;
  ttsAvailable?: (lang: string) => boolean;
  questionRatio?: Record<string, number | undefined>;
  random?: () => number;
  /** 站内近义词/易混词/例句知识；缺省时完全按词条自身数据生成。 */
  knowledge?: QuestionKnowledge;
  /** 可选的智能辅助释义干扰项；失败或无缓存时返回空，不影响本地出题。 */
  glossSuggestions?: (word: QuestionWord) => readonly string[] | undefined;
}

export interface QuestionTypeDef {
  label: string;
  bucket: string;
  difficulty: number;
  mode: 'choice' | 'input';
  audio?: boolean;
}

export const TYPES: Record<string, QuestionTypeDef> = {
  meaning: { label: '单词选释义', bucket: 'meaning', difficulty: 1.0, mode: 'choice' },
  translate: { label: '翻译单词', bucket: 'meaning', difficulty: 1.05, mode: 'input' },
  reverse: { label: '释义选单词', bucket: 'meaning', difficulty: 1.0, mode: 'choice' },
  'listen-word': { label: '听音选词', bucket: 'listening', difficulty: 1.1, mode: 'choice', audio: true },
  'listen-meaning': { label: '听音选义', bucket: 'listening', difficulty: 1.15, mode: 'choice', audio: true },
  cloze: { label: '例句填空', bucket: 'cloze', difficulty: 1.15, mode: 'choice' },
  context: { label: '语境理解', bucket: 'cloze', difficulty: 1.1, mode: 'choice' },
  spelling: { label: '拼写挑战', bucket: 'spelling', difficulty: 1.25, mode: 'input' },
  synonym: { label: '近义辨析', bucket: 'relation', difficulty: 1.1, mode: 'choice' },
  confusable: { label: '易混辨析', bucket: 'relation', difficulty: 1.1, mode: 'choice' },
  form: { label: '词形变化', bucket: 'spelling', difficulty: 1.05, mode: 'choice' }
};

export const BUCKETS: Record<string, string[]> = {
  meaning: ['meaning', 'translate', 'reverse'],
  listening: ['listen-word', 'listen-meaning'],
  cloze: ['cloze', 'context'],
  relation: ['synonym', 'confusable'],
  spelling: ['spelling', 'form']
};

const DEFAULT_QUESTION_RATIO: Record<string, number> = {
  meaning: 30,
  listening: 20,
  cloze: 20,
  relation: 15,
  spelling: 15
};

function randomOf(env: QuestionsEnv): () => number {
  return env.random || Math.random;
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const result = list.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

export function normalizeText(value: unknown): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const ANSWER_PUNCT =
  /[\s\u3000。、，．！？!?,.;:；：…·・「」『』（）()\[\]【】{}<>《》〈〉~～〜\/／\\|—–_\-'"“”‘’]/g;

function katakanaToHiragana(value: string): string {
  return value.replace(/[\u30a1-\u30f6]/g, (char) =>
    String.fromCharCode(char.charCodeAt(0) - 0x60)
  );
}

/**
 * 判题归一化：全角/半角、大小写、空白、常见标点、片假名与平假名。
 * 只用于答案比较，normalizeText 仍保留原有契约供题面去重使用。
 */
export function normalizeAnswer(value: unknown): string {
  const base = toSimplified(
    String(value == null ? '' : value)
      .normalize('NFKC')
      .toLowerCase()
  ).replace(ANSWER_PUNCT, '');
  return katakanaToHiragana(base);
}

/** 把一条释义展开为可接受答案：整条、去括注、按标点拆出的单个义项。 */
function answerVariants(values: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  const push = (value: string) => {
    const normalized = normalizeAnswer(value);
    if (normalized && out.indexOf(normalized) < 0) out.push(normalized);
  };
  values.forEach((value) => {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return;
    push(raw);
    const withoutNote = raw.replace(/[（(][^）)]*[）)]/g, '').trim();
    if (withoutNote && withoutNote !== raw) push(withoutNote);
    raw.split(/[，,；;、\/／\n]+/).forEach((part) => {
      const cleaned = part.replace(/[（(][^）)]*[）)]/g, '').trim();
      if (cleaned) push(cleaned);
    });
  });
  return out;
}

function defKey(value: string): string {
  return normalizeText(value).replace(/[，,；;、\/／（）()\s]/g, '');
}

function knowledgeConfusables(word: QuestionWord, env: QuestionsEnv): string[] {
  if (!env.knowledge || !word.lang || !word.spelling) return [];
  return env.knowledge.confusables(word.lang, word.spelling);
}

function uniqueStrings(values: readonly unknown[]): string[] {
  const out: string[] = [];
  values.forEach((value) => {
    const next = String(value == null ? '' : value).trim();
    if (next && out.indexOf(next) < 0) out.push(next);
  });
  return out;
}

/** 近义关系只取词条自身的人工标注；辨析知识只用于易混关系。 */
function effectiveSynonyms(word: QuestionWord, _env: QuestionsEnv = {}): string[] {
  return uniqueStrings(word.synonyms || []);
}

/** 词条自身的易混词 + 站内辨析知识与对比组。 */
function effectiveConfusables(word: QuestionWord, env: QuestionsEnv): string[] {
  return uniqueStrings((word.confusables || []).concat(knowledgeConfusables(word, env)));
}

/** 两个词互为近义词时，彼此都不能作为干扰项，否则会出现第二个合理答案。 */
function synonymsLinked(word: QuestionWord, candidate: QuestionWord, env: QuestionsEnv = {}): boolean {
  const spelling = (word.spelling || '').trim();
  const candidateSpelling = (candidate.spelling || '').trim();
  if (!spelling || !candidateSpelling) return false;
  return (
    effectiveSynonyms(word, env).indexOf(candidateSpelling) >= 0 ||
    effectiveSynonyms(candidate, env).indexOf(spelling) >= 0
  );
}

/** 判断一条干扰释义是否与目标释义重叠，避免同一题出现两个合理答案。 */
function defsConflict(left: string, right: string): boolean {
  const a = defKey(left);
  const b = defKey(right);
  if (!a || !b) return false;
  return a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0;
}

function commonPrefixLength(left: string, right: string): number {
  let index = 0;
  while (index < left.length && index < right.length && left[index] === right[index]) index += 1;
  return index;
}

/** 与目标词有数据关联（近义/反义/易混）或形态、读音相近的候选更适合做干扰项。 */
function relatedToTarget(word: QuestionWord, candidate: QuestionWord, env: QuestionsEnv = {}): boolean {
  const spelling = (word.spelling || '').trim();
  const other = (candidate.spelling || '').trim();
  if (!spelling || !other) return false;
  const spelled = uniqueStrings(
    (word.synonyms || [])
      .concat(word.antonyms || [])
      .concat(word.confusables || [])
      .concat(knowledgeConfusables(word, env))
  );
  if (spelled.indexOf(other) >= 0) return true;
  const reversed = uniqueStrings(
    (candidate.synonyms || [])
      .concat(candidate.antonyms || [])
      .concat(candidate.confusables || [])
      .concat(knowledgeConfusables(candidate, env))
  );
  if (reversed.indexOf(spelling) >= 0) return true;
  if (commonPrefixLength(spelling, other) >= 2) return true;
  const reading = (word.kana || spelling).trim();
  const otherReading = (candidate.kana || other).trim();
  return commonPrefixLength(reading, otherReading) >= 2;
}

function levelIndex(env: QuestionsEnv, lang: string, level: string | undefined): number {
  const order = (env.levelOrder && env.levelOrder[lang]) || [];
  const index = level ? order.indexOf(level) : -1;
  return index < 0 ? 2 : index;
}

function hasCJK(value: unknown): boolean {
  return /[\u4e00-\u9fff]/.test(String(value || ''));
}

/* 中文用户的释义必须来自中文，且只取首义，避免用次要义项冒充正确答案 */
function firstDef(word: QuestionWord | null | undefined): string {
  const sense = word && word.senses && word.senses[0];
  if (!sense) return '';
  if (sense.defZh && hasCJK(sense.defZh)) return String(sense.defZh);
  if (hasCJK(sense.def)) return String(sense.def);
  return '';
}

/* 翻译题允许填任意一条中文释义（同一词的多义项都算答对，避免误判）。 */
function allDefs(word: QuestionWord | null | undefined): string[] {
  const out: string[] = [];
  ((word && word.senses) || []).forEach((sense) => {
    const value =
      sense.defZh && hasCJK(sense.defZh)
        ? String(sense.defZh)
        : hasCJK(sense.def)
          ? String(sense.def)
          : '';
    const trimmed = value.trim();
    if (trimmed && out.indexOf(trimmed) < 0) out.push(trimmed);
  });
  return out;
}

/** 词条例句优先；词条没有可用例句时，用站内近义辨析知识里的例句补齐。 */
function questionExample(word: QuestionWord, env: QuestionsEnv): QuestionWordExample | null {
  const own = word.example;
  if (own && typeof own === 'object' && String(own.text || '').trim()) {
    return own;
  }
  if (!env.knowledge || !word.lang || !word.spelling) return own || null;
  const known: QuestionKnowledgeExample[] = env.knowledge.examples(word.lang, word.spelling, 3);
  const usable = known.find(
    (item) => String(item.text || '').trim() && String(item.trans || '').trim()
  );
  return usable ? { text: usable.text, trans: usable.trans } : own || null;
}

/**
 * 智能辅助释义干扰项：只补充释义，不决定正确答案。
 * 任何异常、未配置或不合规结果都直接丢弃，保证本地出题不受影响。
 */
function suggestedGlosses(
  word: QuestionWord,
  env: QuestionsEnv,
  targetDefs: readonly string[]
): string[] {
  if (!env.glossSuggestions) return [];
  let values: readonly string[] | undefined;
  try {
    values = env.glossSuggestions(word);
  } catch {
    return [];
  }
  if (!Array.isArray(values)) return [];
  const out: string[] = [];
  for (const value of values) {
    const next = String(value == null ? '' : value).trim();
    if (!next) continue;
    if (out.some((item) => normalizeAnswer(item) === normalizeAnswer(next))) continue;
    if (targetDefs.some((target) => defsConflict(next, target))) continue;
    out.push(next);
    if (out.length >= 3) break;
  }
  return out;
}

let NEAR_CACHE: Record<string, Record<number, QuestionWord[]>> = {};
/* 同一词条在同一词池中的可用题型是稳定的，缓存后避免一次会话反复探测全部题型。 */
let AVAILABILITY_CACHE = new WeakMap<QuestionWord[], Record<string, Record<string, boolean>>>();

export function resetNearCache(): void {
  NEAR_CACHE = {};
  AVAILABILITY_CACHE = new WeakMap();
}

/**
 * 近似词池：按等级距离取候选，避免每次对整本词库排序。
 * 词库规模达到数万时，题型生成的开销仍然保持常量级。
 */
function nearWords(pool: QuestionWord[], word: QuestionWord, env: QuestionsEnv): QuestionWord[] {
  const lang = word.lang || '';
  const level = levelIndex(env, lang, word.level);
  const key = `${lang}|${level}|${pool.length}`;
  let buckets = NEAR_CACHE[key];
  if (!buckets) {
    buckets = {};
    pool.forEach((candidate) => {
      if (candidate.lang !== word.lang) return;
      const candidateLevel = levelIndex(env, candidate.lang || '', candidate.level);
      if (!buckets[candidateLevel]) buckets[candidateLevel] = [];
      buckets[candidateLevel].push(candidate);
    });
    NEAR_CACHE[key] = buckets;
  }
  const out: QuestionWord[] = [];
  const visited = new Set<number>();
  for (let distance = 0; distance <= 8 && out.length < 48; distance += 1) {
    [level - distance, level + distance].forEach((index) => {
      if (visited.has(index)) return;
      visited.add(index);
      const array = buckets[index];
      if (!array) return;
      for (let i = 0; i < array.length && out.length < 48; i += 1) {
        if (array[i].id !== word.id) out.push(array[i]);
      }
    });
  }
  return out;
}

/* ---------------- 例句挖空 ---------------- */
export function blankRegion(
  word: QuestionWord,
  text: string | undefined
): { start: number; end: number; matched: string } | null {
  if (!text) return null;
  const spelling = word.spelling || '';
  if (word.lang === 'ja') {
    for (let length = spelling.length; length >= 1; length -= 1) {
      const sub = spelling.slice(0, length);
      const index = text.indexOf(sub);
      if (index >= 0) return { start: index, end: index + length, matched: sub };
    }
    return null;
  }
  const candidates = [spelling].concat(word.forms || []);
  let best: { start: number; end: number; matched: string } | null = null;
  candidates.forEach((candidate) => {
    if (!candidate || candidate === '—' || candidate.length < 2) return;
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'i');
    const match = regex.exec(text);
    if (match && (!best || match[0].length > best.matched.length)) {
      best = { start: match.index, end: match.index + match[0].length, matched: match[0] };
    }
  });
  return best;
}

interface WordSurface {
  start: number;
  end: number;
  matched: string;
  /* -1 表示命中的是原形本身，其余为 word.forms 的下标 */
  formIndex: number;
}

/**
 * 在例句中寻找词的完整词形（原形或已收录的活用形）。
 * 挖空必须覆盖完整词形，否则会出现「食べる＋てから」这类语法不成立的题面。
 */
function findWordSurface(word: QuestionWord, text: string | undefined): WordSurface | null {
  if (!text) return null;
  const spelling = (word.spelling || '').trim();
  const candidates: Array<{ value: string; formIndex: number }> = [];
  const seen: Record<string, number> = {};
  if (spelling) {
    candidates.push({ value: spelling, formIndex: -1 });
    seen[normalizeText(spelling)] = 1;
  }
  (word.forms || []).forEach((form, index) => {
    const value = String(form || '').trim();
    if (!value || value === '—') return;
    const key = normalizeText(value);
    if (seen[key]) return;
    seen[key] = 1;
    candidates.push({ value, formIndex: index });
  });
  /* 长词形优先，避免短形命中长词内部或原形截断活用形 */
  candidates.sort((a, b) => b.value.length - a.value.length);
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    let start = -1;
    if (word.lang === 'ja') {
      start = text.indexOf(candidate.value);
    } else {
      const escaped = candidate.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(`\\b${escaped}\\b`, 'i').exec(text);
      if (match) start = match.index;
    }
    if (start >= 0) {
      return {
        start,
        end: start + candidate.value.length,
        matched: text.slice(start, start + candidate.value.length),
        formIndex: candidate.formIndex
      };
    }
  }
  return null;
}

/* 单假名前缀可能是别的词的一部分，语境题不做这种不可靠的划线。 */
function isReliableRegion(
  word: QuestionWord,
  region: { matched: string } | null
): region is { matched: string } {
  if (!region) return false;
  if (word.lang !== 'ja') return true;
  const spelling = (word.spelling || '').trim();
  return region.matched === spelling || region.matched.length >= 2;
}

/** 干扰项与正确词形保持一致：同一活用形才能构成有效辨析。 */
function inflectedText(candidate: QuestionWord, formIndex: number): string {
  if (formIndex >= 0) {
    const form = (candidate.forms || [])[formIndex];
    return form && form !== '—' ? String(form) : '';
  }
  return candidate.spelling || '';
}

function clozeSentence(
  word: QuestionWord,
  example: QuestionWordExample | null = null
): {
  before: string;
  after: string;
  blank: string;
  matched: string;
  full: string;
  formIndex: number;
} | null {
  const source = example || word.example;
  const exampleText = source && typeof source.text === 'string' ? source.text : '';
  if (!exampleText) return null;
  const surface = findWordSurface(word, exampleText);
  if (!surface) return null;
  return {
    before: exampleText.slice(0, surface.start),
    after: exampleText.slice(surface.end),
    blank: surface.matched,
    matched: surface.matched,
    full: exampleText,
    formIndex: surface.formIndex
  };
}

function assembleWithRandom(
  correctText: string,
  distractorTexts: string[],
  random: () => number
): { options: QuestionOption[]; answerId: string; answerText: string } | null {
  const list: Array<{ text: string; correct: boolean }> = [{ text: correctText, correct: true }];
  const seen: Record<string, number> = {};
  seen[normalizeAnswer(correctText)] = 1;
  const candidates = shuffle(distractorTexts, random);
  for (let i = 0; i < candidates.length && list.length < 4; i += 1) {
    const text = candidates[i];
    if (!text) continue;
    const key = normalizeAnswer(text);
    if (!key || seen[key]) continue;
    seen[key] = 1;
    list.push({ text, correct: false });
  }
  if (list.length < 4) return null;
  const shuffled = shuffle(list, random);
  const options = shuffled.map((option, index) => ({ id: `opt-${index}`, text: option.text }));
  const answerIndex = shuffled.findIndex((option) => option.correct);
  return { options, answerId: options[answerIndex].id, answerText: correctText };
}

/** 把词性归一成粗粒度类别，用于给干扰项做情景分层。 */
function posClassOf(candidate: QuestionWord): string {
  const pos = candidate.pos || '';
  if (!pos) return '';
  if (pos.indexOf('な形容词') >= 0 || pos.indexOf('形容动词') >= 0) return 'adj-na';
  if (pos.indexOf('形容词') >= 0) {
    if (candidate.lang !== 'ja') return 'adj';
    /* 词库中存在把名词误标为「形容词」的词条，用词尾辅助区分，避免名词混入形容词选项。 */
    const surface = (candidate.spelling || candidate.kana || '').trim();
    if (surface.endsWith('い')) return 'adj-i';
    if (surface.endsWith('な')) return 'adj-na';
    return 'noun';
  }
  if (pos.indexOf('动词') >= 0) return 'verb';
  if (pos.indexOf('名词') >= 0) return 'noun';
  if (pos.indexOf('noun') >= 0) return 'noun';
  if (pos.indexOf('verb') >= 0) return 'verb';
  if (pos.indexOf('adjective') >= 0) return 'adj';
  return pos;
}

/**
 * 按题目情景抽取干扰项（默认 3 条）：
 * 1. 同词性（层内按等级距离由近到远）；2. 其余同语言词条（同样按等级距离）。
 * 每层内部随机打乱，既保证选项与题目情景相符，又避免固定选项。
 * 按答案归一化去重，保证四个选项互不相同。
 */
function randomDistractors(
  pool: QuestionWord[],
  word: QuestionWord,
  pick: (candidate: QuestionWord) => string,
  random: () => number,
  env: QuestionsEnv = {},
  accept?: (value: string, candidate: QuestionWord) => boolean,
  need = 3
): string[] {
  const out: string[] = [];
  const seen: Record<string, number> = {};
  if (!pool.length) return out;

  const consider = (candidate: QuestionWord | undefined) => {
    if (!candidate || candidate.lang !== word.lang || candidate.id === word.id) return;
    const value = pick(candidate);
    const key = normalizeAnswer(value);
    if (!key || seen[key]) return;
    if (accept && !accept(value, candidate)) return;
    seen[key] = 1;
    out.push(value);
  };

  const sameLang = pool.filter(
    (candidate) => candidate.lang === word.lang && candidate.id !== word.id
  );
  const targetClass = posClassOf(word);
  const targetLevel = levelIndex(env, word.lang || '', word.level);
  const related = new Set(sameLang.filter((candidate) => relatedToTarget(word, candidate, env)));
  const strata: QuestionWord[][] = [];

  /* 同层内先取等级最接近的词，避免 N5 题目混入 N1 干扰项；同等级内优先关联词。 */
  const pushByLevelDistance = (list: QuestionWord[]) => {
    if (!list.length) return;
    const buckets: QuestionWord[][] = [];
    list.forEach((candidate) => {
      const distance = Math.abs(levelIndex(env, candidate.lang || '', candidate.level) - targetLevel);
      if (!buckets[distance]) buckets[distance] = [];
      buckets[distance].push(candidate);
    });
    for (let distance = 0; distance < buckets.length; distance += 1) {
      const bucket = buckets[distance];
      if (!bucket || !bucket.length) continue;
      const near = bucket.filter((candidate) => related.has(candidate));
      const far = bucket.filter((candidate) => !related.has(candidate));
      if (near.length) strata.push(near);
      if (far.length) strata.push(far);
    }
  };

  if (targetClass) {
    pushByLevelDistance(sameLang.filter((candidate) => posClassOf(candidate) === targetClass));
    pushByLevelDistance(sameLang.filter((candidate) => posClassOf(candidate) !== targetClass));
  } else {
    pushByLevelDistance(sameLang);
  }

  for (const stratum of strata) {
    const candidates = shuffle(stratum, random);
    for (const candidate of candidates) {
      consider(candidate);
      if (out.length >= need) return out;
    }
  }
  return out;
}

/* ---------------- 题型可用性 ---------------- */
function computeAvailability(
  word: QuestionWord,
  pool: QuestionWord[],
  env: QuestionsEnv
): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  const sameLang = nearWords(pool, word, env);
  const spelling = word.spelling || '';
  const example = questionExample(word, env);
  const exampleText = example && typeof example.text === 'string' ? example.text : '';
  const surface = findWordSurface(word, exampleText);
  const contextRegion = exampleText ? blankRegion(word, exampleText) : null;
  result.meaning = sameLang.length >= 3 && !!firstDef(word);
  result.translate = !!firstDef(word);
  result.reverse = sameLang.length >= 3 && !!firstDef(word);

  const tts = !!(env.ttsAvailable && env.ttsAvailable(word.lang || ''));
  result['listen-word'] = tts && sameLang.length >= 3;
  result['listen-meaning'] = tts && sameLang.length >= 3 && !!firstDef(word);
  /* 挖空必须命中完整词形，否则题面语法不成立。 */
  result.cloze = !!surface && sameLang.length >= 3;
  result.context =
    !!contextRegion &&
    isReliableRegion(word, contextRegion) &&
    !!example?.trans &&
    sameLang.length >= 3;
  /* 日语拼写考的是假名读音：单个汉字的词同样可以考，长度门槛应看假名而非汉字。 */
  const spellLength = word.lang === 'ja' ? (word.kana || '').trim().length : spelling.length;
  result.spelling =
    (word.lang === 'ja' ? !!word.kana : !!firstDef(word)) && spellLength >= 2;
  const synonyms = effectiveSynonyms(word, env).filter(
    (value) => value && value !== spelling && !/\s/.test(value)
  );
  result.synonym = synonyms.length > 0 && sameLang.length >= 3;
  const confusables = effectiveConfusables(word, env).filter(
    (value) => value && value !== spelling && !/\s/.test(value)
  );
  /* 没有完整填空句时不再生成「最容易混淆」这类无客观答案的题。 */
  result.confusable = result.cloze && confusables.length > 0;
  const pos = word.pos || '';
  const forms = word.forms || [];
  const teForm = forms[2];
  result.form =
    (word.lang === 'ja' &&
      pos.indexOf('动词') >= 0 &&
      forms.length >= 4 &&
      !!teForm &&
      teForm !== spelling) ||
    (word.lang !== 'ja' &&
      pos.indexOf('verb') >= 0 &&
      forms.length >= 4 &&
      !!forms[0] &&
      forms[0] !== spelling) ||
    (word.lang !== 'ja' &&
      pos.indexOf('noun') >= 0 &&
      pos.indexOf('verb') < 0 &&
      forms.length === 1 &&
      !!forms[0] &&
      forms[0] !== spelling);

  // 实际可否组出 4 个选项
  Object.keys(result).forEach((type) => {
    if (!result[type]) return;
    try {
      const question = make(type, word, pool, { index: 0, sessionId: 'probe' }, env);
      if (!isUsableQuestion(question, word, env)) result[type] = false;
    } catch {
      result[type] = false;
    }
  });
  return result;
}

export function availability(
  word: QuestionWord,
  pool: QuestionWord[],
  env: QuestionsEnv = {}
): Record<string, boolean> {
  const tts = !!(env.ttsAvailable && env.ttsAvailable(word.lang || ''));
  let byWord = AVAILABILITY_CACHE.get(pool);
  if (!byWord) {
    byWord = {};
    AVAILABILITY_CACHE.set(pool, byWord);
  }
  const key = `${word.id || word.spelling || ''}|${tts ? 1 : 0}|${env.knowledge ? 1 : 0}`;
  const cached = byWord[key];
  if (cached) return cached;
  const result = computeAvailability(word, pool, env);
  byWord[key] = result;
  return result;
}

function chooseType(word: QuestionWord, pool: QuestionWord[], context: QuestionContext, env: QuestionsEnv): string {
  const available = availability(word, pool, env);
  const forced = context.forceTypes || null;
  if (forced) {
    for (let i = 0; i < forced.length; i += 1) {
      if (available[forced[i]]) return forced[i];
    }
  }
  const prefer =
    context.kind === 'review'
      ? ['spelling', 'relation', 'cloze', 'meaning', 'listening']
      : ['meaning', 'listening', 'cloze', 'relation', 'spelling'];

  const availableTypes = Object.keys(available).filter((type) => available[type]);
  if (!availableTypes.length) return 'meaning';

  const ratio = env.questionRatio || DEFAULT_QUESTION_RATIO;
  const random = randomOf(env);
  const weighted: Array<{ types: string[]; weight: number }> = [];
  prefer.forEach((bucketKey, index) => {
    const types = BUCKETS[bucketKey].filter((type) => available[type]);
    if (!types.length) return;
    const weight = (ratio[bucketKey] || 10) * Math.pow(0.55, index);
    weighted.push({ types, weight });
  });
  const total = weighted.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = random() * total;
  for (let i = 0; i < weighted.length; i += 1) {
    roll -= weighted[i].weight;
    if (roll <= 0) return weighted[i].types[Math.floor(random() * weighted[i].types.length)];
  }
  return availableTypes[0];
}

/* ---------------- 各题型构造 ---------------- */
export function make(
  type: string,
  word: QuestionWord,
  pool: QuestionWord[],
  context: QuestionContext,
  env: QuestionsEnv = {}
): Question | null {
  if (!TYPES[type]) return null;
  const random = randomOf(env);
  const spelling = word.spelling || '';
  const base: Question = {
    id: `q-${context.sessionId || 'x'}-${context.index}`,
    type,
    typeLabel: TYPES[type].label,
    wordId: word.id,
    lang: word.lang,
    difficulty: TYPES[type].difficulty,
    mode: TYPES[type].mode || 'choice',
    inputMode: TYPES[type].mode === 'input' ? 'text' : null,
    audio: !!TYPES[type].audio,
    audioText: null,
    hint: null,
    example: questionExample(word, env)
  };

  if (type === 'translate') {
    const defs = allDefs(word);
    if (!defs.length) return null;
    return {
      ...base,
      /* 主题词与假名由学习卡头部展示，题面只留输入框，避免重复。 */
      promptKind: 'text',
      prompt: '',
      promptSub: '',
      question: '翻译这个单词',
      inputMode: 'text',
      placeholder: '输入中文释义',
      options: [],
      answerId: '__input__',
      answerText: defs[0],
      accept: defs,
      hint: word.pos ? '词性：' + word.pos : null
    };
  }

  if (type === 'meaning' || type === 'reverse') {
    const correctDef = firstDef(word);
    if (!correctDef) return null;
    const targetDefs = allDefs(word);
    /* 干扰释义不能与正确释义重叠，也不能来自目标词的近义词，否则会出现多个合理答案。 */
    const acceptMeaning = (value: string, candidate: QuestionWord) => {
      if (synonymsLinked(word, candidate, env)) return false;
      return !targetDefs.some((target) => defsConflict(value, target));
    };
    if (type === 'meaning') {
      const local = randomDistractors(pool, word, firstDef, random, env, acceptMeaning);
      const assembled = assembleWithRandom(
        correctDef,
        local.concat(suggestedGlosses(word, env, targetDefs)),
        random
      );
      if (!assembled) return null;
      return {
        ...base,
        promptKind: 'word',
        prompt: spelling,
        promptSub: word.kana ? word.kana + (word.romaji ? ' · ' + word.romaji : '') : word.ipa || '',
        question: '选择正确的释义',
        options: assembled.options,
        answerId: assembled.answerId,
        answerText: assembled.answerText,
        hint: word.kana ? '读音：' + word.kana : word.ipa ? '音标：' + word.ipa : null
      };
    }
    const assembled = assembleWithRandom(
      spelling,
      randomDistractors(
        pool,
        word,
        (candidate) => candidate.spelling || '',
        random,
        env,
        (_value, candidate) => {
          if (synonymsLinked(word, candidate, env)) return false;
          return !allDefs(candidate).some((candidateDef) =>
            targetDefs.some((target) => defsConflict(candidateDef, target))
          );
        }
      ),
      random
    );
    if (!assembled) return null;
    return {
      ...base,
      promptKind: 'text',
      prompt: correctDef,
      promptSub: word.pos,
      question: '选择对应的单词',
      options: assembled.options,
      answerId: assembled.answerId,
      answerText: assembled.answerText,
      hint: '首字母：' + spelling.slice(0, 1) + ' · 共 ' + spelling.length + ' 个字符'
    };
  }

  if (type === 'listen-word' || type === 'listen-meaning') {
    const spoken = word.lang === 'ja' ? word.kana || spelling : spelling;
    base.audioText = spoken || null;
    base.promptKind = 'audio';
    base.prompt = '♪';
    base.promptSub = word.lang === 'ja' ? '日语发音' : '英语发音';
    /* 同音词会让听力题出现两个正确答案，必须排除。 */
    const differentSound = (_value: string, candidate: QuestionWord) => {
      const target = normalizeAnswer(word.kana || spelling);
      const other = normalizeAnswer(candidate.kana || candidate.spelling || '');
      return !target || !other || target !== other;
    };
    if (type === 'listen-word') {
      const assembled = assembleWithRandom(
        spelling,
        randomDistractors(pool, word, (candidate) => candidate.spelling || '', random, env, differentSound),
        random
      );
      if (!assembled) return null;
      return {
        ...base,
        question: '听到的是哪个单词？',
        options: assembled.options,
        answerId: assembled.answerId,
        answerText: assembled.answerText,
        hint: '共 ' + spelling.length + ' 个字符'
      };
    }
    const listenDef = firstDef(word);
    if (!listenDef) return null;
    const targetDefs = allDefs(word);
    const assembled = assembleWithRandom(
      listenDef,
      randomDistractors(pool, word, firstDef, random, env, (value, candidate) => {
        if (!differentSound(value, candidate)) return false;
        if (synonymsLinked(word, candidate, env)) return false;
        return !targetDefs.some((target) => defsConflict(value, target));
      }),
      random
    );
    if (!assembled) return null;
    return {
      ...base,
      question: '听到的单词是什么意思？',
      options: assembled.options,
      answerId: assembled.answerId,
      answerText: assembled.answerText,
      hint: '首字母：' + (word.kana || spelling).slice(0, 1)
    };
  }

  if (type === 'cloze' || type === 'context') {
    const example = questionExample(word, env);
    if (type === 'context') {
      const exampleText = example && typeof example.text === 'string' ? example.text : '';
      const region = exampleText ? blankRegion(word, exampleText) : null;
      const contextDef = firstDef(word);
      if (!exampleText || !isReliableRegion(word, region) || !contextDef) return null;
      const targetDefs = allDefs(word);
      const assembled = assembleWithRandom(
        contextDef,
        randomDistractors(pool, word, firstDef, random, env, (value, candidate) => {
          if (synonymsLinked(word, candidate, env)) return false;
          return !targetDefs.some((target) => defsConflict(value, target));
        }),
        random
      );
      if (!assembled) return null;
      return {
        ...base,
        promptKind: 'sentence',
        prompt: exampleText,
        /* 整句译文会直接泄露划线词含义，因此语境题只给词性提示。 */
        question: '根据语境，划线部分最接近的含义是？',
        highlight: region.matched,
        options: assembled.options,
        answerId: assembled.answerId,
        answerText: assembled.answerText,
        hint: word.pos ? '词性：' + word.pos : null
      };
    }
    const cloze = clozeSentence(word, example);
    if (!cloze) return null;
    const targetDefs = allDefs(word);
    const clozeLower = cloze.full.toLowerCase();
    /* 干扰项与正确词保持同一词形，且不能出现在原句中；语义过近的词也会造成多解。 */
    const poolSpell = randomDistractors(
      pool,
      word,
      (candidate) => inflectedText(candidate, cloze.formIndex),
      random,
      env,
      (value, candidate) => {
        if (!value || clozeLower.indexOf(value.toLowerCase()) >= 0) return false;
        if (synonymsLinked(word, candidate, env)) return false;
        return !allDefs(candidate).some((candidateDef) =>
          targetDefs.some((target) => defsConflict(candidateDef, target))
        );
      }
    );
    const assembled = assembleWithRandom(cloze.matched, poolSpell, random);
    if (!assembled) return null;
    return {
      ...base,
      promptKind: 'cloze',
      prompt: cloze.before + '＿＿＿＿' + cloze.after,
      promptSub: cloze.formIndex >= 0 ? '填入正确的词形' : '填入最合适的单词',
      question: '例句填空',
      options: assembled.options,
      answerId: assembled.answerId,
      answerText: assembled.answerText,
      hint: example && typeof example.trans === 'string' ? '句意：' + example.trans : null
    };
  }

  if (type === 'spelling') {
    if (word.lang === 'en') {
      const spellDef = firstDef(word);
      if (!spellDef) return null;
      return {
        ...base,
        promptKind: 'text',
        prompt: spellDef,
        promptSub: word.pos + ' · ' + spelling.length + ' 个字母',
        question: '拼出这个单词',
        inputMode: 'text',
        placeholder: '输入英文单词',
        options: [],
        answerId: '__input__',
        answerText: spelling,
        accept: [spelling],
        hint: '首字母：' + spelling.slice(0, 1)
      };
    }
    if (!word.kana) return null;
    return {
      ...base,
      promptKind: 'word',
      prompt: spelling,
      promptSub: word.pos,
      question: '写出这个单词的假名读音',
      inputMode: 'text',
      placeholder: '输入平假名',
      options: [],
      answerId: '__input__',
      answerText: word.kana,
      accept: [word.kana, word.romaji || '']
        .concat(word.readings || [])
        .filter(Boolean),
      hint: '首字：' + word.kana.slice(0, 1) + ' · 共 ' + word.kana.length + ' 个假名'
    };
  }

  if (type === 'synonym') {
    const synonyms = effectiveSynonyms(word, env).filter(
      (value) => value && value !== spelling && !/\s/.test(value)
    );
    const synonym = synonyms[0];
    if (!synonym) return null;
    const targetDefs = allDefs(word);
    const distractors = randomDistractors(
      pool,
      word,
      (candidate) => candidate.spelling || '',
      random,
      env,
      (value, candidate) => {
        if (synonyms.indexOf(value) >= 0 || value === spelling) return false;
        if (synonymsLinked(word, candidate, env)) return false;
        /* 释义与目标词重叠的选项实际上也可能是正确答案。 */
        return !allDefs(candidate).some((candidateDef) =>
          targetDefs.some((target) => defsConflict(candidateDef, target))
        );
      }
    );
    const assembled = assembleWithRandom(synonym, distractors, random);
    if (!assembled) return null;
    return {
      ...base,
      promptKind: 'word',
      prompt: spelling,
      promptSub: word.kana || word.ipa || '',
      question: '与它意思最接近的是？',
      options: assembled.options,
      answerId: assembled.answerId,
      answerText: assembled.answerText,
      hint: word.pos ? '词性：' + word.pos : null
    };
  }

  if (type === 'confusable') {
    const cloze = clozeSentence(word, questionExample(word, env));
    if (!cloze) return null;
    const confusables = effectiveConfusables(word, env).filter(
      (value) => value && value !== spelling && !/\s/.test(value)
    );
    if (!confusables.length) return null;
    const formText = (candidate: QuestionWord) => inflectedText(candidate, cloze.formIndex);
    const targetDefs = allDefs(word);
    const clozeLower = cloze.full.toLowerCase();
    const confusableSpellings: string[] = [];
    const hintTexts: string[] = [];
    confusables.forEach((value) => {
      const entry = pool.find(
        (candidate) => candidate.lang === word.lang && candidate.spelling === value
      );
      if (!entry) return;
      const text = formText(entry);
      if (
        !text ||
        clozeLower.indexOf(text.toLowerCase()) >= 0 ||
        normalizeAnswer(text) === normalizeAnswer(cloze.matched)
      ) {
        return;
      }
      /* 与目标词语义重叠的易混词会变成第二个正确答案，不能作为选项。 */
      if (
        synonymsLinked(word, entry, env) ||
        allDefs(entry).some((candidateDef) =>
          targetDefs.some((target) => defsConflict(candidateDef, target))
        )
      ) {
        return;
      }
      const key = normalizeAnswer(text);
      if (hintTexts.some((item) => normalizeAnswer(item) === key)) return;
      confusableSpellings.push(value);
      hintTexts.push(text);
    });
    /* 没有可用的易混词时不再生成没有客观答案的「最容易混淆」题。 */
    if (!hintTexts.length) return null;
    const assembled = assembleWithRandom(
      cloze.matched,
      hintTexts.concat(
        randomDistractors(
          pool,
          word,
          formText,
          random,
          env,
          (value, candidate) =>
            !!value &&
            clozeLower.indexOf(value.toLowerCase()) < 0 &&
            confusableSpellings.indexOf(candidate.spelling || '') < 0 &&
            !synonymsLinked(word, candidate, env)
        )
      ),
      random
    );
    if (!assembled) return null;
    return {
      ...base,
      promptKind: 'cloze',
      prompt: cloze.before + '＿＿＿＿' + cloze.after,
      promptSub: cloze.formIndex >= 0 ? '注意易混词与词形' : '注意易混淆词',
      question: '选出正确的词填入空格',
      options: assembled.options,
      answerId: assembled.answerId,
      answerText: assembled.answerText,
      hint: '易混词：' + hintTexts.join(' / ')
    };
  }

  if (type === 'form') {
    const forms = word.forms || [];
    if (word.lang === 'ja') {
      if (forms.length < 4) return null;
      const te = forms[2];
      if (!te || normalizeAnswer(te) === normalizeAnswer(spelling)) return null;
      const otherForms = [forms[0], forms[1], forms[3]].filter(Boolean);
      const assembled = assembleWithRandom(te, otherForms, random);
      if (!assembled) return null;
      return {
        ...base,
        promptKind: 'word',
        prompt: spelling,
        promptSub: word.pos,
        question: '它的「て形」是？',
        options: assembled.options,
        answerId: assembled.answerId,
        answerText: assembled.answerText,
        hint: '参考：ます形 ' + forms[0]
      };
    }
    if ((word.pos || '').indexOf('noun') >= 0 && forms.length === 1) {
      if (!forms[0] || normalizeAnswer(forms[0]) === normalizeAnswer(spelling)) return null;
      const assembled = assembleWithRandom(
        forms[0],
        randomDistractors(
          pool,
          word,
          (candidate) => (candidate.forms || [])[0] || '',
          random,
          env
        ),
        random
      );
      if (!assembled) return null;
      return {
        ...base,
        promptKind: 'word',
        prompt: spelling,
        promptSub: word.pos,
        question: '它的复数形式是？',
        options: assembled.options,
        answerId: assembled.answerId,
        answerText: assembled.answerText,
        hint: '读音：' + (word.ipa || '—')
      };
    }
    if (!forms.length || !forms[0]) return null;
    if (normalizeAnswer(forms[0]) === normalizeAnswer(spelling)) return null;
    const assembled = assembleWithRandom(forms[0], [forms[1], forms[2], forms[3]].filter(Boolean), random);
    if (!assembled) return null;
    return {
      ...base,
      promptKind: 'word',
      prompt: spelling,
      promptSub: word.pos + ' · ' + (word.ipa || ''),
      question: '它的过去式是？',
      options: assembled.options,
      answerId: assembled.answerId,
      answerText: assembled.answerText,
      hint: '原形：' + spelling
    };
  }

  return null;
}

export interface QuestionValidationIssue {
  code: string;
  message: string;
}

/**
 * 统一校验题目：结构、唯一答案、选项重复、答案一致性、题干与考点是否匹配。
 * 生成后、外部 AI 草稿入库前都走同一套规则。
 */
export function validateQuestion(
  question: Question | null | undefined,
  word?: QuestionWord | null,
  env: QuestionsEnv = {}
): QuestionValidationIssue[] {
  const issues: QuestionValidationIssue[] = [];
  const fail = (code: string, message: string) => issues.push({ code, message });
  if (!question) {
    fail('empty', '题目为空');
    return issues;
  }
  if (!TYPES[question.type]) fail('type', '未知题型：' + String(question.type));
  if (!String(question.question || '').trim()) fail('question', '题干为空');
  if (!String(question.wordId || '').trim()) fail('word', '缺少关联词条');
  if (word && question.wordId !== word.id) fail('word-mismatch', '题目与目标词条不一致');

  if (question.mode === 'input') {
    if (!String(question.answerText || '').trim()) fail('answer', '输入题缺少标准答案');
    if (answerVariants([question.answerText || ''].concat(question.accept || [])).length === 0) {
      fail('answer-variant', '输入题没有可判定的答案');
    }
    return issues;
  }

  const options = question.options || [];
  if (options.length !== 4) fail('option-count', '选择题必须恰好 4 个选项');
  const ids = options.map((option) => String(option.id || ''));
  if (ids.some((id, index) => !id || ids.indexOf(id) !== index)) {
    fail('option-id', '选项 id 缺失或重复');
  }
  const keys = options.map((option) => normalizeAnswer(option.text));
  if (keys.some((key) => !key)) fail('option-empty', '存在空选项');
  if (keys.some((key, index) => !!key && keys.indexOf(key) !== index)) {
    fail('option-duplicate', '选项内容重复');
  }
  const correct = options.filter((option) => option.id === question.answerId);
  if (correct.length !== 1) fail('answer-id', '正确选项必须唯一且存在');
  if (!String(question.answerText || '').trim()) {
    fail('answer-text', '选择题缺少答案文本');
  } else if (correct.length === 1 && keys.length) {
    if (normalizeAnswer(question.answerText) !== normalizeAnswer(correct[0].text)) {
      fail('answer-mismatch', '答案文本与正确选项不一致');
    }
  }

  const prompt = String(question.prompt || '');
  if (question.type === 'cloze' || question.type === 'confusable') {
    if (prompt.indexOf('＿＿＿＿') < 0) fail('cloze-blank', '填空题缺少空格');
  }
  if (question.type === 'context') {
    const highlight = String(question.highlight || '');
    if (!highlight.trim()) fail('context-highlight', '语境题缺少划线部分');
    else if (prompt.indexOf(highlight) < 0) fail('context-region', '划线部分不在题干中');
  }

  /* 提示里直接出现答案文本，会让题目失去考查意义；填空句译文不在此列。 */
  const answerKey = normalizeAnswer(question.answerText || '');
  const strictHint =
    question.type === 'meaning' ||
    question.type === 'reverse' ||
    question.type === 'synonym' ||
    question.type === 'confusable' ||
    question.type === 'form';
  if (strictHint && question.hint && answerKey.length >= 2) {
    const hintKey = normalizeAnswer(question.hint);
    if (hintKey.indexOf(answerKey) >= 0) fail('hint-leak', '提示泄露答案');
  }

  if (word) {
    if (question.type === 'synonym') {
      const linked = effectiveSynonyms(word, env);
      if (!linked.some((item) => normalizeAnswer(item) === answerKey)) {
        fail('synonym-source', '正确答案不在目标词的近义词知识中');
      }
    }
    if (question.type === 'confusable') {
      const forms = [word.spelling || ''].concat(word.forms || []);
      if (!forms.some((item) => normalizeAnswer(item) === answerKey)) {
        fail('confusable-source', '正确答案不是目标词的词形');
      }
    }
  }
  return issues;
}

/** 同一题型、同一题干与答案视为重复题。 */
export function questionSignature(question: Question): string {
  return [
    question.type,
    normalizeAnswer(question.prompt || ''),
    normalizeAnswer(question.question || ''),
    normalizeAnswer(question.answerText || '')
  ].join('|');
}

export function validateQuestionSet(questions: readonly Question[]): QuestionValidationIssue[] {
  const issues: QuestionValidationIssue[] = [];
  const seen: Record<string, number> = {};
  questions.forEach((question, index) => {
    const signature = questionSignature(question);
    if (seen[signature] != null) {
      issues.push({
        code: 'duplicate',
        message: `第 ${index + 1} 题与第 ${seen[signature] + 1} 题重复：${question.prompt || question.question}`
      });
      return;
    }
    seen[signature] = index;
  });
  return issues;
}

/** 统一校验题目结构：唯一正确答案、选项不重复、答案与正确选项一致。 */
function isUsableQuestion(
  question: Question | null | undefined,
  word?: QuestionWord | null,
  env: QuestionsEnv = {}
): question is Question {
  return validateQuestion(question, word, env).length === 0;
}

export function build(
  word: QuestionWord | null | undefined,
  pool: QuestionWord[],
  context: QuestionContext,
  env: QuestionsEnv = {}
): Question | null {
  if (!word) return null;
  const type = chooseType(word, pool, context, env);
  let question = make(type, word, pool, context, env);
  if (!isUsableQuestion(question, word, env)) question = null;
  if (!question) {
    const fallbacks = ['meaning', 'reverse', 'spelling', 'cloze'];
    for (let i = 0; i < fallbacks.length; i += 1) {
      const candidate = make(fallbacks[i], word, pool, context, env);
      if (isUsableQuestion(candidate, word, env)) {
        question = candidate;
        break;
      }
    }
  }
  if (!question) return null;
  question.id = `q-${context.sessionId || 'x'}-${context.index}`;
  question.hintUsedDefault = false;
  return question;
}

/** 站内知识索引：从现有近义辨析数据建立，不复制数据源。 */
export { createQuestionKnowledge, EMPTY_QUESTION_KNOWLEDGE } from './knowledge';
export type {
  QuestionKnowledge,
  QuestionKnowledgeExample,
  SynonymGroup,
  SynonymGroupWord,
  SynonymGroupExample
} from './knowledge';

/** 校验答案（用于文本输入题） */
export function checkInput(question: Question, input: string): boolean {
  const raw = String(input == null ? '' : input);
  /* 学习者可能一次写出多个等价义项（如「正门，主入口」），按标点逐段判断。 */
  const segments = raw
    .split(/[，,；;、\/／\n]+/)
    .map((part) => normalizeAnswer(part))
    .filter(Boolean);
  const whole = normalizeAnswer(raw);
  const candidates = (whole ? [whole] : []).concat(segments);
  if (!candidates.length) return false;

  const values = (question.accept && question.accept.length
    ? question.accept
    : [question.answerText || '']
  ).concat([question.answerText || '']);
  const accepted = new Set<string>();
  answerVariants(values).forEach((variant) => {
    equivalentForms(variant).forEach((form) => {
      const normalized = normalizeAnswer(form);
      if (normalized) accepted.add(normalized);
    });
  });
  if (!accepted.size) return false;

  for (const candidate of candidates) {
    if (accepted.has(candidate)) return true;
    /* 中文释义允许部分表述，如「入口」匹配「主入口」；限定 CJK 且至少两字，避免英文误判。 */
    if (!hasCJK(candidate) || candidate.length < 2) continue;
    for (const answer of accepted) {
      if (!hasCJK(answer) || answer.length < 2) continue;
      if (answer.indexOf(candidate) >= 0 || candidate.indexOf(answer) >= 0) return true;
    }
  }
  return false;
}
