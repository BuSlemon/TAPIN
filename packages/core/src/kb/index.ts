/* 知识库出题领域逻辑：纯函数、确定性、只从 verified 条目生成。
 * 题型与旧运行时的 11 类保持一致；选项必须 >= 3、互不相同且答案唯一。
 * 领域层不读取 Dexie、不依赖 legacy 运行时，词池由调用方传入。
 */

export const KB_MAX_PER_ITEM = 12;
export const KB_MAX_TOTAL = 400;

export type KbQuestionType =
  | 'kb-meaning'
  | 'kb-pos'
  | 'kb-context'
  | 'kb-spelling'
  | 'kb-grammar-name'
  | 'kb-grammar-meaning'
  | 'kb-grammar-form'
  | 'kb-expression'
  | 'kb-reading-word'
  | 'kb-reading-detail'
  | 'kb-synonym';

export const KB_QUESTION_TYPES: readonly KbQuestionType[] = [
  'kb-meaning',
  'kb-pos',
  'kb-context',
  'kb-spelling',
  'kb-grammar-name',
  'kb-grammar-meaning',
  'kb-grammar-form',
  'kb-expression',
  'kb-reading-word',
  'kb-reading-detail',
  'kb-synonym'
];

export const KB_TYPE_LABELS: Record<string, string> = {
  vocab: '词汇',
  grammar: '语法',
  expression: '表达',
  reading: '短文',
  synonym: '近义词',
  example: '例句'
};

export const KB_STATUS_LABELS: Record<string, string> = {
  verified: '已验证',
  'ai-assisted': 'AI 辅助',
  pending: '待校验',
  deprecated: '已停用'
};

export interface KbItemLike {
  id: string;
  type: string;
  lang: string;
  status: string;
  level?: string;
  payload: Record<string, unknown>;
  provenance?: Array<Record<string, unknown>>;
  materialIds?: string[];
  createdAt?: number;
  updatedAt?: number;
  virtual?: boolean;
}

export interface KbWordLike {
  id: string;
  lang: string;
  spelling: string;
  pos?: string;
  def: string;
}

export interface KbGrammarLike {
  id: string;
  name: string;
  meaning: string;
  formation: string;
}

export interface KbExpressionLike {
  id: string;
  phrase: string;
  meaning: string;
}

export interface KbBuildContext {
  words: KbWordLike[];
  grammar: KbGrammarLike[];
  expressions: KbExpressionLike[];
  readingAnswers: string[];
}

export interface KbQuestionSource {
  sourceId: string;
  name: string;
  url: string;
  license: string;
  materialId: string;
  excerpt: string;
}

export interface KbQuestionDraft {
  id: string;
  itemId: string;
  type: KbQuestionType;
  scope: 'kb';
  lang: string;
  knowledgePoint: string;
  knowledgeLabel: string;
  stem: string;
  options: string[];
  answer: string;
  explanation: string;
  difficulty: string;
  origin: string;
  generatedByAI: boolean;
  reviewStatus: 'verified' | 'ai-assisted';
  source: KbQuestionSource;
  createdAt: number;
  knowledgeType: string;
}

const POS_ZH: Record<string, string> = {
  n: '名词',
  v: '动词',
  adj: '形容词',
  adv: '副词',
  'adj-na': '形容动词',
  'adj-i': '形容词',
  noun: '名词',
  verb: '动词',
  adjective: '形容词',
  adverb: '副词',
  preposition: '介词',
  conjunction: '连词',
  pronoun: '代词',
  interjection: '感叹词',
  auxiliary: '助动词',
  particle: '助词',
  名詞: '名词',
  動詞: '动词',
  形容詞: '形容词',
  副詞: '副词',
  助詞: '助词'
};

const POS_VALUES = [...new Set(Object.values(POS_ZH))];

const LABELS: Record<KbQuestionType, string> = {
  'kb-meaning': '释义',
  'kb-pos': '词性',
  'kb-context': '语境用法',
  'kb-spelling': '拼写',
  'kb-grammar-name': '语法名称',
  'kb-grammar-meaning': '语法含义',
  'kb-grammar-form': '接续形式',
  'kb-expression': '表达场景',
  'kb-reading-word': '短文中词语',
  'kb-reading-detail': '短文理解',
  'kb-synonym': '近义辨析'
};

export const KB_QUESTION_LABELS: Record<string, string> = LABELS;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function kbText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  return '';
}

export function kbClip(value: string, limit: number): string {
  return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}

/** FNV-1a 32 位；用于稳定的题目 id 与随机种子。 */
export function kbHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function seededNumber(seed: string): number {
  return parseInt(kbHash(seed), 36) >>> 0;
}

export function kbShuffle<T>(items: T[], seed: string): T[] {
  const random = mulberry32(seededNumber(seed));
  const copy = items.slice();
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    const swap = copy[index];
    copy[index] = copy[target];
    copy[target] = swap;
  }
  return copy;
}

function uniqueNonEmpty(values: string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  values.forEach((value) => {
    const text = value.trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    output.push(text);
  });
  return output;
}

/** 选项统一洗牌，答案必须恰好出现一次。 */
function makeOptions(answer: string, wrong: string[], seed: string): string[] | null {
  const uniqueWrong = uniqueNonEmpty(wrong).filter((value) => value !== answer).slice(0, 3);
  if (uniqueWrong.length < 3) return null;
  return kbShuffle([answer, ...uniqueWrong], `options|${seed}`);
}

export function validateQuestionOptions(options: string[], answer: string): boolean {
  if (options.length < 3) return false;
  if (new Set(options).size !== options.length) return false;
  return options.filter((option) => option === answer).length === 1;
}

function sourceOf(item: KbItemLike): KbQuestionSource {
  const origin = item.provenance && item.provenance[0] ? item.provenance[0] : {};
  const materialId =
    item.materialIds && item.materialIds[0] ? item.materialIds[0] : kbText(origin.materialId);
  return {
    sourceId: kbText(origin.sourceId) || kbText(origin.source),
    name: kbText(origin.title) || kbText(origin.sourceName) || '知识库素材',
    url: kbText(origin.url),
    license: kbText(origin.license) || kbText(origin.licenseName),
    materialId,
    excerpt: kbClip(kbText(origin.excerpt), 160)
  };
}

function knowledgeLabelOf(item: KbItemLike): string {
  const payload = item.payload;
  return (
    kbText(payload.name) ||
    kbText(payload.spelling) ||
    kbText(payload.phrase) ||
    kbText(payload.title) ||
    item.id
  );
}

function baseDraft(
  item: KbItemLike,
  type: KbQuestionType,
  stem: string,
  answer: string,
  explanation: string,
  difficulty: string
): Omit<KbQuestionDraft, 'options'> & { optionsSeed: string } {
  return {
    id: `kbq-${kbHash(`${item.id}|${type}|${stem}|${answer}`)}`,
    itemId: item.id,
    type,
    scope: 'kb',
    lang: item.lang,
    knowledgePoint: item.id,
    knowledgeLabel: knowledgeLabelOf(item),
    stem,
    answer,
    explanation,
    difficulty,
    origin: 'kb-gen',
    generatedByAI: false,
    reviewStatus: 'verified',
    source: sourceOf(item),
    createdAt: 0,
    knowledgeType: item.type,
    optionsSeed: `${item.id}|${type}`
  };
}

function finalize(
  draft: ReturnType<typeof baseDraft>,
  wrong: string[],
  acc: KbQuestionDraft[]
): void {
  const options = makeOptions(draft.answer, wrong, draft.optionsSeed);
  if (!options) return;
  const { optionsSeed: _seed, ...rest } = draft;
  acc.push({ ...rest, options });
}

function wordByIdOrSpelling(
  words: KbWordLike[],
  lang: string,
  wordId: string,
  spelling: string
): KbWordLike | null {
  if (wordId) {
    const byId = words.find((word) => word.id === wordId);
    if (byId) return byId;
  }
  if (!spelling) return null;
  return (
    words.find(
      (word) =>
        word.lang === lang && word.spelling.toLowerCase() === spelling.toLowerCase()
    ) ?? null
  );
}

function buildVocab(item: KbItemLike, context: KbBuildContext, acc: KbQuestionDraft[]): void {
  const payload = item.payload;
  const wordId = kbText(payload.wordId);
  const spelling = kbText(payload.spelling);
  const word = wordByIdOrSpelling(context.words, item.lang, wordId, spelling);
  const surface = spelling || (word ? word.spelling : '');
  if (!surface) return;

  const def = kbText(payload.def) || (word ? word.def : '');
  const example = kbText(payload.example) || kbText(payload.excerpt);
  const exampleTrans = kbText(payload.exampleTranslation) || kbText(payload.exampleTrans);
  const otherWords = context.words.filter(
    (entry) => entry.lang === item.lang && entry.id !== (word ? word.id : wordId)
  );
  const wrongDefs = otherWords
    .map((entry) => entry.def)
    .filter((entry) => entry && entry !== def);

  if (def) {
    const draft = baseDraft(
      item,
      'kb-meaning',
      `「${surface}」最接近的中文释义是？`,
      def,
      `${surface}：${def}${example ? `。例：${example}${exampleTrans ? `（${exampleTrans}）` : ''}` : ''}`,
      item.level || '未分级'
    );
    finalize(draft, wrongDefs, acc);
  }

  const pos = kbText(payload.pos) || (word ? word.pos : '') || '';
  const posLabel = POS_ZH[pos.toLowerCase()] ?? POS_ZH[pos] ?? pos;
  if (posLabel) {
    const draft = baseDraft(
      item,
      'kb-pos',
      `「${surface}」的词性是？`,
      posLabel,
      `${surface} 的词性为 ${posLabel}。`,
      '基础'
    );
    finalize(
      draft,
      POS_VALUES.filter((value) => value !== posLabel),
      acc
    );
  }

  const wrongSpellings = otherWords.map((entry) => entry.spelling).filter(Boolean);
  if (example && example.includes(surface)) {
    const blanked = example.replace(surface, '＿＿＿');
    const draft = baseDraft(
      item,
      'kb-context',
      `补全句子：${blanked}`,
      surface,
      `${example}${exampleTrans ? `\n${exampleTrans}` : ''}`,
      '进阶'
    );
    finalize(draft, wrongSpellings, acc);
  }

  const reading = kbText(payload.reading);
  if (item.lang === 'ja' && reading && def) {
    const draft = baseDraft(
      item,
      'kb-spelling',
      `${def}（${reading}）的日语拼写是？`,
      surface,
      `${reading} → ${surface}：${def}`,
      item.level || '未分级'
    );
    finalize(draft, wrongSpellings, acc);
  }
}

function buildGrammar(item: KbItemLike, context: KbBuildContext, acc: KbQuestionDraft[]): void {
  const payload = item.payload;
  const name = kbText(payload.name) || kbText(payload.grammarName);
  const meaning = kbText(payload.meaning);
  const formation = kbText(payload.formation);
  if (!name || !meaning) return;
  const others = context.grammar.filter(
    (entry) => entry.id !== item.id && entry.name !== name
  );

  const nameDraft = baseDraft(
    item,
    'kb-grammar-name',
    `「${meaning}」对应的语法是？`,
    name,
    `${name}：${meaning}${formation ? `；接续：${formation}` : ''}`,
    item.level || '未分级'
  );
  finalize(
    nameDraft,
    others.map((entry) => entry.name),
    acc
  );

  const meaningDraft = baseDraft(
    item,
    'kb-grammar-meaning',
    `「${name}」的含义是？`,
    meaning,
    `${name}：${meaning}`,
    item.level || '未分级'
  );
  finalize(
    meaningDraft,
    others.map((entry) => entry.meaning),
    acc
  );

  if (formation) {
    const formDraft = baseDraft(
      item,
      'kb-grammar-form',
      `「${name}」的接续是？`,
      formation,
      `${name}：${formation}${meaning ? `；含义：${meaning}` : ''}`,
      '进阶'
    );
    finalize(
      formDraft,
      others.map((entry) => entry.formation).filter(Boolean),
      acc
    );
  }
}

function buildExpression(
  item: KbItemLike,
  context: KbBuildContext,
  acc: KbQuestionDraft[]
): void {
  const payload = item.payload;
  const phrase = kbText(payload.phrase);
  const meaning = kbText(payload.meaning);
  if (!phrase || !meaning) return;
  const others = context.expressions.filter(
    (entry) => entry.id !== item.id && entry.meaning !== meaning
  );
  const draft = baseDraft(
    item,
    'kb-expression',
    `「${phrase}」最接近的含义是？`,
    meaning,
    `${phrase}：${meaning}${kbText(payload.scene) ? `（场景：${kbText(payload.scene)}）` : ''}`,
    item.level || '未分级'
  );
  finalize(
    draft,
    others.map((entry) => entry.meaning),
    acc
  );
}

function buildReading(item: KbItemLike, context: KbBuildContext, acc: KbQuestionDraft[]): void {
  const payload = item.payload;
  const excerpt = kbText(payload.excerpt);
  if (!excerpt) return;
  const focus = Array.isArray(payload.focusWords)
    ? payload.focusWords.map((value) => kbText(value)).filter(Boolean)
    : [];
  const langWords = context.words.filter((word) => word.lang === item.lang);
  const candidates = focus.length
    ? focus
        .map((surface) =>
          langWords.find(
            (word) => word.spelling.toLowerCase() === surface.toLowerCase()
          )
        )
        .filter((word): word is KbWordLike => word !== undefined)
    : langWords.filter((word) => excerpt.includes(word.spelling));
  const target = candidates[0];
  if (target) {
    const draft = baseDraft(
      item,
      'kb-reading-word',
      `在短文中，「${target.spelling}」的意思是？`,
      target.def,
      `${target.spelling}：${target.def}\n${kbClip(excerpt, 120)}`,
      '进阶'
    );
    finalize(
      draft,
      langWords
        .filter((word) => word.id !== target.id)
        .map((word) => word.def)
        .filter((def) => def !== target.def),
      acc
    );
  }

  const details = Array.isArray(payload.questions) ? payload.questions : [];
  details.forEach((entry, index) => {
    if (!isRecord(entry)) return;
    const stem = kbText(entry.q);
    const answer = kbText(entry.a);
    if (!stem || !answer) return;
    const wrong = context.readingAnswers.filter((value) => value !== answer);
    const draft = baseDraft(
      item,
      'kb-reading-detail',
      stem,
      answer,
      kbText(entry.explanation) || `${stem} → ${answer}`,
      `第 ${index + 1} 题`
    );
    finalize(draft, wrong, acc);
  });
}

/** 生成单个条目的题目；非 verified 条目一律返回空数组。 */
export function buildQuestionsForItem(
  item: KbItemLike,
  context: KbBuildContext
): KbQuestionDraft[] {
  if (item.status !== 'verified') return [];
  const acc: KbQuestionDraft[] = [];
  if (item.type === 'vocab') buildVocab(item, context, acc);
  else if (item.type === 'grammar') buildGrammar(item, context, acc);
  else if (item.type === 'expression') buildExpression(item, context, acc);
  else if (item.type === 'reading') buildReading(item, context, acc);

  return acc
    .filter((draft) => validateQuestionOptions(draft.options, draft.answer))
    .filter((draft) => draft.stem.length > 0 && draft.answer.length > 0)
    .slice(0, KB_MAX_PER_ITEM);
}

/** 题库总量裁剪：已验证优先，其次按生成时间倒序。 */
export function selectQuestionsToKeep<T extends { reviewStatus: string; createdAt: number; id: string }>(
  questions: T[],
  max: number = KB_MAX_TOTAL
): T[] {
  return questions
    .slice()
    .sort((left, right) => {
      const leftVerified = left.reviewStatus === 'verified' ? 1 : 0;
      const rightVerified = right.reviewStatus === 'verified' ? 1 : 0;
      if (leftVerified !== rightVerified) return rightVerified - leftVerified;
      if (left.createdAt !== right.createdAt) return right.createdAt - left.createdAt;
      return left.id.localeCompare(right.id);
    })
    .slice(0, max);
}
