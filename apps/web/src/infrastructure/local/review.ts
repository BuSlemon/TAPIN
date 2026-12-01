/* 学习 / 复习本地适配器。
 * 题目 / 评级 / 调度 / 结算规则全部来自 packages/core（唯一权威实现）；
 * 词条与词库数据仍经旧 Store 适配。所有结果真实写入 Dexie。
 */

import { ok, type ApiResponse } from '../../shared/api';
import type {
  ExtraStatus,
  ReviewAnswerInput,
  ReviewAnswerResult,
  ReviewExtraInput,
  ReviewExtraResult,
  ReviewExtraView,
  ReviewListResult,
  ReviewMode,
  ReviewQuestionView,
  ReviewService,
  ReviewSessionItemView,
  ReviewSessionView,
  ReviewSettlementView,
  ReviewStartResult,
  ReviewStats,
  ReviewWordSummary
} from '../../application/contracts/review';
import type { ServiceHealth } from '../../application/contracts/health';
import type { AiService } from '../../application/contracts/ai';
import { getLegacyWF, type LegacyWF, type LegacyWord } from '../legacy/types';
import { guardAsync, num, text } from './guard';
import { buildWordSentenceAnalysis } from './sentence-analysis';
import { getTapinDatabase, type TapinDatabase } from './db/database';
import { appendEventSafe } from './db/events';
import type { AppendEventInput } from './db/events';
import { ensureLocalDatabase } from './db/ready';
import { countAll } from './db/migration';
import {
  isLang,
  type ProgressRecord,
  type SessionItemRecord,
  type SessionRecord,
  type SettlementRecord,
  type StudyQueueRecord
} from './db/schema';
import { getPlan, getState, setState, STATE_KEYS, type PlanRecord } from './db/state-repository';
import {
  countLearned,
  getProgress,
  listDueProgress,
  listProgress,
  listStarredProgress,
  listWeakProgress,
  listWrongProgress
} from './db/progress-repository';
import {
  findActiveSession,
  getSession,
  getSettlement,
  putSession,
  putSettlement,
  recentSettlements
} from './db/session-repository';
import {
  applyAnswer,
  createProgress,
  type AnswerFacts,
  type ProgressState
} from '@tapin/core/review/progress-policy';
import {
  bandFor,
  compute as computeGrade,
  extraEligible,
  pickExtraWord,
  THRESHOLDS,
  toneFor,
  type ScoringSession
} from '@tapin/core/scoring';
import {
  reviewWeight as srsReviewWeight,
  schedule as scheduleSrs,
  type SrsProgress
} from '@tapin/core/srs';
import { rankForReview } from '@tapin/core/schedule';
import {
  blankRegion,
  build as buildDomainQuestion,
  checkInput,
  createQuestionKnowledge,
  questionSignature,
  validateQuestion,
  type Question as DomainQuestion,
  type QuestionKnowledge,
  type QuestionsEnv,
  type SynonymGroup
} from '@tapin/core/questions';
import {
  buildSettlementCore,
  finalScoreForExtra,
  settlementBonus,
  type SettleSession
} from '@tapin/core/settle';

const MODULE = 'review';
const DAY = 86_400_000;
const LIST_LIMIT = 20;
const MAX_WORDS = 50;
const MAX_ITEMS = 40;
const DEFAULT_DICT: Record<'ja' | 'en', string> = { ja: 'jlpt-n5', en: 'cefr-b1' };

interface CodedError extends Error {
  code: string;
}

function codedError(code: string, message: string): CodedError {
  const error = new Error(message) as CodedError;
  error.code = code;
  return error;
}

function clampInt(value: unknown, low: number, high: number, fallback: number): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(low, Math.min(high, parsed));
}

function dayKey(value: number): string {
  const date = new Date(value);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function startOfDay(value: number): number {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(list: T[], seed: number): T[] {
  const random = mulberry32(seed);
  const result = list.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

function normalizeMode(value: unknown): ReviewMode {
  return value === 'new' ||
    value === 'weak' ||
    value === 'wrong' ||
    value === 'starred' ||
    value === 'queue' ||
    value === 'due'
    ? value
    : 'due';
}

async function listQueueRows(db: TapinDatabase, lang: string): Promise<StudyQueueRecord[]> {
  const rows = await db.studyQueue.where('lang').equals(lang).toArray();
  return rows.sort(
    (left, right) =>
      num(left.addedAt) - num(right.addedAt) || left.wordId.localeCompare(right.wordId)
  );
}

/** 队列模式正常结束或最后一条答题完成时，从笔记队列移除本次真实复习过的词。 */
async function clearQueuedWords(db: TapinDatabase, session: SessionRecord): Promise<void> {
  if (session.mode !== 'queue' || session.items.length === 0) return;
  const wordIds = [...new Set(session.items.map((item) => item.wordId))];
  await db.studyQueue.where('wordId').anyOf(wordIds).delete();
}

function firstDefinition(word: LegacyWord | null): string {
  const sense = word?.senses?.[0];
  if (!sense) return '';
  const zh = typeof sense.defZh === 'string' ? sense.defZh : '';
  if (/[\u4e00-\u9fff]/.test(zh)) return zh;
  const def = typeof sense.def === 'string' ? sense.def : '';
  return /[\u4e00-\u9fff]/.test(def) ? def : '';
}

function hasWords(wf: LegacyWF, dictId: string): boolean {
  try {
    return wf.Store.wordsOfDict(dictId).length > 0;
  } catch {
    return false;
  }
}

function pickDictId(wf: LegacyWF, lang: 'ja' | 'en'): string {
  const candidates = [DEFAULT_DICT[lang]];
  for (const dict of wf.DICTS || []) {
    const id = text(dict.id);
    if (dict.lang === lang && id) candidates.push(id);
  }
  for (const id of candidates) {
    if (id && hasWords(wf, id)) return id;
  }
  return DEFAULT_DICT[lang];
}

function wordsOfLang(wf: LegacyWF, lang: string): LegacyWord[] {
  if (typeof wf.Store.wordsOfLang === 'function') return wf.Store.wordsOfLang(lang);
  return wf.Store.allWords().filter((word) => word.lang === lang);
}

function dictPool(wf: LegacyWF, lang: string, dictId: string): LegacyWord[] {
  const words = hasWords(wf, dictId) ? wf.Store.wordsOfDict(dictId) : wordsOfLang(wf, lang);
  return words.filter((word) => word.lang === lang);
}

async function resolvePlan(wf: LegacyWF, lang: 'ja' | 'en'): Promise<PlanRecord> {
  const db = getTapinDatabase();
  const saved = await getPlan(db, lang);
  const savedDict = text(saved?.dictId);
  const dictId = savedDict && hasWords(wf, savedDict) ? savedDict : pickDictId(wf, lang);
  return {
    lang,
    dictId,
    dailyNew: clampInt(saved?.dailyNew, 0, 200, 10),
    dailyReview: clampInt(saved?.dailyReview, 0, 200, 5),
    order: saved?.order === 'random' ? 'random' : 'sequential',
    startDate: text(saved?.startDate),
    endDate: text(saved?.endDate),
    weekdays: Array.isArray(saved?.weekdays) ? saved!.weekdays : [0, 1, 2, 3, 4, 5, 6],
    updatedAt: num(saved?.updatedAt)
  };
}

interface QueueContext {
  plan: PlanRecord;
  newWords: LegacyWord[];
  dictWords: LegacyWord[];
  allWords: LegacyWord[];
  progressMap: Map<string, ProgressRecord>;
}

async function loadQueueContext(wf: LegacyWF, lang: 'ja' | 'en'): Promise<QueueContext> {
  const db = getTapinDatabase();
  const plan = await resolvePlan(wf, lang);
  const dictWords = dictPool(wf, lang, plan.dictId);
  const progressRows = await listProgress(db, lang);
  const progressMap = new Map(progressRows.map((row) => [row.wordId, row]));

  const seen = new Set<string>();
  let newWords = dictWords.filter((word) => {
    if (!word.id || seen.has(word.id)) return false;
    seen.add(word.id);
    const progress = progressMap.get(word.id);
    return !progress || (!progress.hidden && progress.state === 'new');
  });

  if (plan.order === 'random') {
    const seed = Number(dayKey(Date.now()).split('-').join('')) + (lang === 'en' ? 7 : 0);
    newWords = seededShuffle(newWords, seed);
  }

  return {
    plan,
    newWords,
    dictWords,
    allWords: wordsOfLang(wf, lang),
    progressMap
  };
}

function rankRows(wf: LegacyWF, rows: ProgressRecord[]): ProgressRecord[] {
  return rankForReview(rows, Date.now(), (progress, now) => {
    return wf.Store.word(progress.wordId) ? srsReviewWeight(progress, now) : 0;
  });
}

function summarizeWord(
  wf: LegacyWF,
  wordId: string,
  fallbackLang: string,
  progress: ProgressRecord | undefined,
  now: number
): ReviewWordSummary | null {
  const word = wf.Store.word(wordId);
  if (!word) return null;
  const dueAt = num(progress?.dueAt);
  return {
    wordId,
    spelling: text(word.spelling),
    kana: text(word.kana),
    romaji: text(word.romaji),
    lang: text(word.lang) || fallbackLang,
    level: text(word.level),
    pos: text(word.pos),
    primaryZh: firstDefinition(word),
    state: text(progress?.state) || 'new',
    mastery: num(progress?.mastery),
    streak: num(progress?.streak),
    dueAt,
    overdueDays: dueAt > 0 && dueAt < now ? Math.floor((now - dueAt) / DAY) : 0,
    formalWrong: num(progress?.formalWrong),
    starred: progress?.starred === true,
    intervalDays: num(progress?.intervalDays),
    leech: progress?.leech === true
  };
}

function summarizeNewWord(wf: LegacyWF, word: LegacyWord, lang: string): ReviewWordSummary | null {
  return summarizeWord(wf, word.id, lang, undefined, Date.now());
}

const NON_AUDIO_TYPES = [
  'translate',
  'meaning',
  'reverse',
  'cloze',
  'context',
  'spelling',
  'synonym',
  'confusable',
  'form'
];

function rotate<T>(list: T[], offset: number): T[] {
  const size = list.length;
  const start = ((offset % size) + size) % size;
  return list.slice(start).concat(list.slice(0, start));
}

/* 智能辅助出题的释义干扰项：只作为本地题库不足时的补充，异步预取、读写内存。 */
const GLOSS_TTL_MS = 10 * 60 * 1000;
const GLOSS_CACHE_LIMIT = 80;
const GLOSS_PREFETCH_WORDS = 8;
const GLOSS_RETRY_MS = 60 * 1000;
type GlossSuggestions = NonNullable<QuestionsEnv['glossSuggestions']>;
const GLOSS_HINTS = new WeakMap<LegacyWF, GlossSuggestions>();

/* 站内近义知识只读取一次：同一个旧运行时的 KB_SYNONYMS 不会在会话中变化。 */
const KNOWLEDGE_CACHE = new WeakMap<LegacyWF, QuestionKnowledge>();

function questionKnowledge(wf: LegacyWF): QuestionKnowledge {
  const cached = KNOWLEDGE_CACHE.get(wf);
  if (cached) return cached;
  const groups = Array.isArray(wf.KB_SYNONYMS) ? (wf.KB_SYNONYMS as SynonymGroup[]) : [];
  const knowledge = createQuestionKnowledge(groups);
  KNOWLEDGE_CACHE.set(wf, knowledge);
  return knowledge;
}

function questionsEnv(wf: LegacyWF): QuestionsEnv {
  let questionRatio: Record<string, number | undefined> | undefined;
  try {
    questionRatio = wf.Store.settings().questionRatio as Record<string, number | undefined> | undefined;
  } catch {
    questionRatio = undefined;
  }
  return {
    levelOrder: wf.LEVEL_ORDER as Record<string, string[] | undefined> | undefined,
    ttsAvailable: (lang) => {
      try {
        const audio = wf.Audio as { ttsAvailable?: (value: string) => boolean } | undefined;
        return typeof audio?.ttsAvailable === 'function' && audio.ttsAvailable(lang) === true;
      } catch {
        return false;
      }
    },
    questionRatio,
    knowledge: questionKnowledge(wf),
    glossSuggestions: GLOSS_HINTS.get(wf)
  };
}

function buildQuestion(
  wf: LegacyWF,
  word: LegacyWord,
  pool: LegacyWord[],
  index: number,
  sessionId: string,
  kind: 'new' | 'review'
): DomainQuestion | null {
  const env = questionsEnv(wf);
  const context = { index, sessionId, kind };
  const first = buildDomainQuestion(word, pool, context, env);
  if (first && first.audio !== true) return first;

  const forced = buildDomainQuestion(
    word,
    pool,
    { ...context, forceTypes: rotate(NON_AUDIO_TYPES, index) },
    env
  );
  return forced && forced.audio !== true ? forced : null;
}

/* 按掌握程度决定复习角度：薄弱词多角度重练，已掌握词只保留少量产出型考查。 */
const WEAK_REVIEW_TYPES = [
  'meaning',
  'reverse',
  'spelling',
  'cloze',
  'context',
  'form',
  'synonym',
  'confusable',
  'translate'
];
const MID_REVIEW_TYPES = [
  'cloze',
  'context',
  'spelling',
  'reverse',
  'meaning',
  'form',
  'synonym',
  'confusable',
  'translate'
];
const STRONG_REVIEW_TYPES = ['spelling', 'translate', 'cloze', 'context', 'form', 'confusable', 'synonym'];

function reviewQuestionPlan(progress: ProgressRecord | undefined): {
  types: string[];
  count: number;
} {
  if (!progress) return { types: MID_REVIEW_TYPES, count: 2 };
  const mastery = num(progress.mastery);
  const streak = num(progress.streak);
  const wrongStreak = num(progress.wrongStreak);
  const formalWrong = num(progress.formalWrong);
  const weak =
    progress.leech === true ||
    wrongStreak >= 2 ||
    streak === 0 ||
    (mastery < 40 && formalWrong > 0);
  if (progress.state === 'mastered' && mastery >= 85 && streak >= 2 && !weak) {
    return { types: STRONG_REVIEW_TYPES, count: 1 };
  }
  if (weak) return { types: WEAK_REVIEW_TYPES, count: 3 };
  return { types: MID_REVIEW_TYPES, count: 2 };
}

/* 曾经答错的题型优先重考；其余题型随词序轮转，避免所有词固定同一角度。 */
function orderReviewTypes(
  types: string[],
  progress: ProgressRecord | undefined,
  index: number
): string[] {
  if (!progress) return rotate(types, index);
  const wrongTypes = progress.wrongTypes || {};
  const weak = types
    .filter((type) => num(wrongTypes[type]) > 0)
    .sort((left, right) => num(wrongTypes[right]) - num(wrongTypes[left]));
  const rest = rotate(
    types.filter((type) => num(wrongTypes[type]) <= 0),
    index
  );
  return weak.concat(rest);
}

function buildReviewQuestions(
  wf: LegacyWF,
  word: LegacyWord,
  pool: LegacyWord[],
  index: number,
  sessionId: string,
  progress?: ProgressRecord
): DomainQuestion[] {
  const env = questionsEnv(wf);
  const plan = reviewQuestionPlan(progress);
  const ordered = plan.count === 1 ? rotate(plan.types, index) : orderReviewTypes(plan.types, progress, index);
  const out: DomainQuestion[] = [];
  const seen = new Set<string>();
  for (const type of ordered) {
    if (out.length >= plan.count) break;
    const question = buildDomainQuestion(
      word,
      pool,
      {
        /* 同一词的多次考查使用不同题号，避免生成重复的题目 id。 */
        index: index * 4 + out.length,
        sessionId,
        kind: 'review',
        forceTypes: [type]
      },
      env
    );
    /* forceTypes 失败时会回退到默认题型：只接受真正命中的指定题型，保证多次不重复。 */
    if (!question || question.audio === true || text(question.type) !== type) continue;
    if (validateQuestion(question, word, env).length > 0) continue;
    const signature = questionSignature(question);
    if (seen.has(signature)) continue;
    seen.add(signature);
    out.push(question);
  }
  if (!out.length) {
    const fallback = buildQuestion(wf, word, pool, index * 4, sessionId, 'review');
    if (fallback && validateQuestion(fallback, word, env).length === 0) out.push(fallback);
  }
  return out;
}

function toQuestionView(
  question: DomainQuestion,
  word?: LegacyWord | null
): ReviewQuestionView {
  const options = Array.isArray(question.options)
    ? question.options.map((option) => ({ id: text(option.id), text: text(option.text) }))
    : [];
  const example = question.example && typeof question.example === 'object' ? question.example : null;
  const exampleText = text(example?.text);
  /* 语境题直接沿用引擎生成的词形；其余题型按同一条例句规则补出高亮目标。 */
  const highlight = text(question.highlight) || (word ? blankRegion(word, exampleText)?.matched : '') || '';
  return {
    id: text(question.id),
    type: text(question.type) || 'unknown',
    typeLabel: text(question.typeLabel) || text(question.type) || '未知题型',
    mode: question.inputMode === 'text' ? 'input' : 'choice',
    promptKind: text(question.promptKind) || 'word',
    prompt: text(question.prompt),
    highlight,
    promptSub: text(question.promptSub),
    question: text(question.question),
    options,
    audio: question.audio === true,
    audioText: typeof question.audioText === 'string' ? question.audioText : null,
    hint: typeof question.hint === 'string' ? question.hint : null,
    exampleText
  };
}

/** EXTRA STAGE 偏好高等级、强干扰与实际用法题，且不使用听力。 */
const EXTRA_LEVEL_ORDER: Record<string, string[]> = {
  ja: ['N5', 'N4', 'N3', 'N2', 'N1'],
  en: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']
};

/** 追加题优先从“更高一级”的词典抽词：N2 → N1、N5 → N4。 */
function extraPool(wf: LegacyWF, lang: string, baseDictId: string): LegacyWord[] {
  const order = EXTRA_LEVEL_ORDER[lang] ?? [];
  const baseLevel = text(wf.Store.dict(baseDictId)?.level);
  const start = order.indexOf(baseLevel);
  if (start >= 0) {
    for (let index = start + 1; index < order.length; index += 1) {
      const meta = (wf.DICTS || []).find(
        (entry) =>
          text(entry.lang) === lang && text(entry.level) === order[index] && hasWords(wf, text(entry.id))
      );
      if (!meta) continue;
      const pool = dictPool(wf, lang, text(meta.id));
      if (pool.length) return pool;
    }
  }
  return dictPool(wf, lang, baseDictId);
}

function buildExtraQuestion(
  wf: LegacyWF,
  word: LegacyWord,
  pool: LegacyWord[],
  settlementId: string
): DomainQuestion | null {
  const env = questionsEnv(wf);
  const context = {
    index: 0,
    sessionId: `extra-${settlementId}`,
    forceTypes: ['spelling', 'confusable', 'context', 'synonym'],
    harder: true
  };
  const first = buildDomainQuestion(word, pool, context, env);
  if (first && first.audio !== true) return first;
  const forced = buildDomainQuestion(word, pool, { ...context, forceTypes: NON_AUDIO_TYPES }, env);
  return forced && forced.audio !== true ? forced : null;
}

function toExtraView(wf: LegacyWF, settlement: SettlementRecord): ReviewExtraView | null {
  const extra = extraState(settlement);
  const wordId = text(extra.wordId);
  const word = wordId ? wf.Store.word(wordId) : null;
  const question = extra.question;
  if (!word || !question) return null;
  return {
    settlementId: settlement.id,
    sessionId: settlement.sessionId,
    status: extra.status ?? (extra.eligible === true ? 'available' : 'locked'),
    settled: extra.settled === true,
    wordId: word.id,
    spelling: text(word.spelling),
    kana: text(word.kana),
    romaji: text(word.romaji),
    level: text(word.level),
    difficulty: text(extra.difficulty) || text(word.level),
    pos: text(word.pos),
    primaryZh: firstDefinition(word),
    question: toQuestionView(question, word),
    answerText: text(question.answerText),
    finalScore: num(settlement.finalScore),
    finalGrade: text(settlement.finalGrade)
  };
}

interface SettlementExtraState {
  eligible?: boolean;
  status?: ExtraStatus;
  settled?: boolean;
  wordId?: string;
  difficulty?: string;
  question?: DomainQuestion;
  bonus?: number;
  correct?: boolean | null;
}

function extraState(settlement: SettlementRecord): SettlementExtraState {
  const raw = settlement.extra;
  return raw && typeof raw === 'object' ? (raw as SettlementExtraState) : {};
}

function toSettlementView(settlement: SettlementRecord): ReviewSettlementView {
  const band = bandFor(settlement.finalGrade);
  const total = num(settlement.totalCount);
  const extra = extraState(settlement);
  return {
    id: settlement.id,
    sessionId: settlement.sessionId,
    score: num(settlement.finalScore),
    grade: settlement.finalGrade,
    tone: toneFor(settlement.finalGrade),
    note: band ? band.note : '',
    correctCount: num(settlement.correctCount),
    totalCount: total,
    wrongCount: num(settlement.wrongCount),
    skipped: num(settlement.skipped),
    hintCount: num(settlement.hintCount),
    maxCombo: num(settlement.maxCombo),
    accuracy: total > 0 ? Math.round((num(settlement.correctCount) / total) * 10000) / 100 : 0,
    fullCombo: settlement.fullCombo === true,
    expGained: num(settlement.expGained),
    createdAt: num(settlement.createdAt),
    extraEligible: extra.eligible === true,
    extraStatus: extra.status ?? (extra.eligible === true ? 'available' : 'locked'),
    extraBonus: num(extra.bonus),
    extraWordId: text(extra.wordId)
  };
}

function toSessionView(
  wf: LegacyWF,
  session: SessionRecord,
  settlement: SettlementRecord | null
): ReviewSessionView {
  const items: ReviewSessionItemView[] = session.items.map((item) => {
    const word = wf.Store.word(item.wordId);
    const question = item.question as unknown as DomainQuestion;
    const submittedAnswer = !item.submitted
      ? ''
      : item.skipped
        ? '跳过'
        : item.choiceId
          ? text(question.options?.find((option) => option.id === item.choiceId)?.text)
          : text(item.inputText);
    return {
      wordId: item.wordId,
      spelling: text(word?.spelling),
      kana: text(word?.kana),
      romaji: text(word?.romaji),
      pitch: typeof word?.pitch === 'number' ? word.pitch : null,
      level: text(word?.level),
      pos: text(word?.pos),
      primaryZh: firstDefinition(word),
      kind: item.kind,
      submitted: item.submitted,
      correct: item.correct,
      skipped: item.skipped,
      hintUsed: item.hintUsed,
      answerText: submittedAnswer,
      question: toQuestionView(question, word)
    };
  });

  return {
    id: session.id,
    lang: session.lang,
    kind: session.kind,
    mode: normalizeMode(session.mode),
    dictId: session.dictId,
    startAt: session.startAt,
    finishedAt: session.finishedAt,
    index: session.index,
    total: session.items.length,
    correctCount: session.correctCount,
    wrongCount: session.wrongCount,
    skipCount: session.skipCount,
    hintCount: session.hintCount,
    combo: session.combo,
    maxCombo: session.maxCombo,
    items,
    settlement: settlement ? toSettlementView(settlement) : null
  };
}

function scoringSession(session: SessionRecord): ScoringSession {
  return {
    kind: session.kind,
    wrongCount: session.wrongCount,
    skipCount: session.skipCount,
    hintCount: session.hintCount,
    items: session.items.map((item) => {
      const question = item.question as Record<string, unknown>;
      return {
        wordId: item.wordId,
        submitted: item.submitted,
        skipped: item.skipped,
        correct: item.correct === true,
        hintUsed: item.hintUsed,
        question: {
          type: text(question.type) || 'unknown',
          difficulty: num(question.difficulty, 1)
        }
      };
    })
  };
}

async function addExp(
  lang: string,
  amount: number,
  source: string,
  sessionId: string,
  now: number
): Promise<number> {
  const gained = Math.max(0, Math.round(amount));
  if (!gained) return 0;
  const db = getTapinDatabase();
  const exp = (await getState<Record<string, number>>(db, STATE_KEYS.exp)) ?? {};
  exp[lang] = num(exp[lang]) + gained;
  await setState(db, STATE_KEYS.exp, exp);

  const log = (await getState<Array<Record<string, unknown>>>(db, STATE_KEYS.expLog)) ?? [];
  log.push({ dayKey: dayKey(now), lang, amount: gained, source, sessionId, at: now });
  await setState(db, STATE_KEYS.expLog, log.length > 3000 ? log.slice(-2500) : log);
  return gained;
}

async function touchStreak(lang: string, now: number): Promise<void> {
  const db = getTapinDatabase();
  const streak = (await getState<Record<string, Record<string, unknown>>>(db, STATE_KEYS.streak)) ?? {};
  const row = streak[lang] ?? { days: 0, lastDay: null };
  const today = dayKey(now);
  if (row.lastDay === today) return;
  row.days = row.lastDay === dayKey(now - DAY) ? num(row.days) + 1 : 1;
  row.lastDay = today;
  streak[lang] = row;
  await setState(db, STATE_KEYS.streak, streak);
}

async function commitSettlement(settlement: SettlementRecord, now: number): Promise<void> {
  if (settlement.settled) return;
  const bonus = settlementBonus(num(settlement.formalScore), settlement.fullCombo === true);
  settlement.expGained = await addExp(settlement.lang, bonus, 'settlement', settlement.sessionId, now);
  settlement.settled = true;
  await putSettlement(getTapinDatabase(), settlement);
}

/** 当日新词目标是否已达成：统计当天真实作答的新词（去重、不含跳过与追加题）。 */
async function dailyNewGoalReached(session: SessionRecord, now: number): Promise<boolean> {
  if (session.kind !== 'new') return true;
  const db = getTapinDatabase();
  const plan = await getPlan(db, isLang(session.lang) ? session.lang : 'ja');
  const target = num(plan?.dailyNew);
  if (target <= 0) return true;
  const today = dayKey(now);
  const events = await db.events.where('lang').equals(session.lang).toArray();
  const words = new Set<string>();
  events.forEach((event) => {
    if (text(event.kind) !== 'new' || event.skipped) return;
    if (dayKey(num(event.at)) !== today) return;
    words.add(text(event.wordId));
  });
  return words.size >= target;
}

async function settleSession(
  session: SessionRecord,
  now: number
): Promise<SettlementRecord> {
  const scoringInput = scoringSession(session);
  const grade = computeGrade(scoringInput);
  const core = buildSettlementCore(session as SettleSession, grade, now);
  let extraStageEnabled = true;
  try {
    const settings = await getState<Record<string, unknown>>(
      getTapinDatabase(),
      STATE_KEYS.settings
    );
    extraStageEnabled = settings?.extraStageEnabled !== false;
  } catch {
    extraStageEnabled = true;
  }
  const dailyGoalReached = await dailyNewGoalReached(session, now);
  const eligible = extraEligible(scoringInput, grade, { extraStageEnabled, dailyGoalReached });

  const settlement: SettlementRecord = {
    id: `st-${session.id}`,
    sessionId: session.id,
    lang: session.lang,
    kind: session.kind,
    date: session.date,
    dictId: session.dictId,
    formalCompletion: core.formalCompletion,
    formalScore: core.formalScore,
    formalGrade: core.formalGrade,
    correctCount: core.correctCount,
    totalCount: core.totalCount,
    wrongCount: core.wrongCount,
    skipped: core.skipped,
    hintCount: core.hintCount,
    maxCombo: core.maxCombo,
    elapsedMs: core.elapsedMs,
    fullCombo: core.fullCombo,
    finalScore: grade.score,
    finalGrade: grade.grade,
    expGained: 0,
    settled: false,
    extra: { eligible, status: eligible ? 'available' : 'locked', settled: false },
    createdAt: now
  };

  await putSettlement(getTapinDatabase(), settlement);
  session.settlementId = settlement.id;
  await putSession(getTapinDatabase(), session);
  return settlement;
}

async function loadSessionView(wf: LegacyWF, session: SessionRecord): Promise<ReviewSessionView> {
  const db = getTapinDatabase();
  const settlement = session.settlementId ? await getSettlement(db, session.settlementId) : null;
  return toSessionView(wf, session, settlement);
}

function judgeAnswer(question: DomainQuestion, input: ReviewAnswerInput): boolean {
  if (question.inputMode === 'text') {
    return checkInput(question, typeof input.text === 'string' ? input.text : '');
  }
  return typeof input.optionId === 'string' && input.optionId === text(question.answerId);
}

function startLimit(plan: PlanRecord, mode: ReviewMode, requested: unknown): number {
  const fallback = mode === 'new' ? num(plan.dailyNew, 10) : num(plan.dailyReview, 5);
  return clampInt(requested, 1, MAX_ITEMS, Math.max(1, Math.min(MAX_ITEMS, fallback)));
}

export interface ReviewServiceOptions {
  /** 可选：提供 AI 释义干扰项能力；未注入时完全走本地题库。 */
  ai?: AiService;
}

export function createLocalReviewService(options: ReviewServiceOptions = {}): ReviewService {
  const glossCache = new Map<string, { at: number; values: string[] }>();
  const glossInflight = new Set<string>();
  let glossUnavailableUntil = 0;

  function glossKey(word: LegacyWord): string {
    return `${text(word.lang)}|${text(word.id)}|${text(word.spelling)}`;
  }

  function glossValues(word: LegacyWord): readonly string[] | undefined {
    /* AI 被关闭或 provider 不支持时，立即停止复用此前的缓存，避免状态不一致。 */
    if (Date.now() < glossUnavailableUntil) return undefined;
    const key = glossKey(word);
    const hit = glossCache.get(key);
    if (!hit) return undefined;
    if (Date.now() - hit.at > GLOSS_TTL_MS) {
      glossCache.delete(key);
      return undefined;
    }
    return hit.values;
  }

  function attachGlossHints(wf: LegacyWF): void {
    if (typeof options.ai?.suggestDistractors !== 'function') return;
    GLOSS_HINTS.set(wf, (word) => glossValues(word as LegacyWord));
  }

  /** 后台预取：失败、未配置或超时都静默忽略，绝不阻塞会话开始。 */
  function prefetchGlosses(words: readonly LegacyWord[]): void {
    const ai = options.ai;
    if (!ai || typeof ai.suggestDistractors !== 'function') return;
    if (Date.now() < glossUnavailableUntil) return;
    words.slice(0, GLOSS_PREFETCH_WORDS).forEach((word) => {
      const definition = firstDefinition(word);
      const spelling = text(word.spelling);
      if (!definition || !spelling) return;
      const key = glossKey(word);
      const hit = glossCache.get(key);
      if (hit && Date.now() - hit.at <= GLOSS_TTL_MS) return;
      if (glossInflight.has(key)) return;
      glossInflight.add(key);
      void Promise.resolve(
        ai.suggestDistractors!({
          lang: text(word.lang),
          spelling,
          reading: text(word.kana) || text(word.romaji),
          pos: text(word.pos),
          level: text(word.level),
          definition
        })
      )
        .then((response) => {
          if (!response.success) {
            if (
              response.error.code === 'AI_NOT_CONFIGURED' ||
              response.error.code === 'AI_UNSUPPORTED'
            ) {
              glossUnavailableUntil = Date.now() + GLOSS_RETRY_MS;
              glossCache.clear();
            }
            return;
          }
          const values = response.data.distractors.filter((value) => text(value));
          if (values.length < 2) return;
          glossCache.set(key, { at: Date.now(), values });
          if (glossCache.size > GLOSS_CACHE_LIMIT) {
            const oldest = [...glossCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
            if (oldest) glossCache.delete(oldest[0]);
          }
        })
        .catch(() => undefined)
        .finally(() => glossInflight.delete(key));
    });
  }

  return {
    name: 'review',

    async list(lang: string, mode = 'due', limit?: number): Promise<ApiResponse<ReviewListResult>> {
      return guardAsync(MODULE, async () => {
        if (!isLang(lang)) throw codedError('REVIEW_INVALID_LANG', '只支持 ja / en');
        await ensureLocalDatabase();
        const wf = getLegacyWF();
        attachGlossHints(wf);
        const db = getTapinDatabase();
        const now = Date.now();
        const safeMode = normalizeMode(mode);
        const size = clampInt(limit, 1, MAX_WORDS, LIST_LIMIT);

        const [dueRows, weakRows, wrongRows, starredRows, queueRows, learned, context] =
          await Promise.all([
            listDueProgress(db, lang, now),
            listWeakProgress(db, lang),
            listWrongProgress(db, lang),
            listStarredProgress(db, lang),
            listQueueRows(db, lang),
            countLearned(db, lang),
            loadQueueContext(wf, lang)
          ]);

        const stats: ReviewStats = {
          due: dueRows.length,
          overdue: dueRows.filter((row) => num(row.dueAt) < startOfDay(now)).length,
          weak: weakRows.length,
          wrong: wrongRows.length,
          starred: starredRows.length,
          queue: queueRows.length,
          newAvailable: context.newWords.length,
          learned
        };

        let words: ReviewWordSummary[];
        if (safeMode === 'new') {
          words = context.newWords
            .slice(0, size)
            .map((word) => summarizeNewWord(wf, word, lang))
            .filter((word): word is ReviewWordSummary => word !== null);
        } else if (safeMode === 'queue') {
          words = queueRows
            .slice(0, size)
            .map((row) =>
              summarizeWord(wf, row.wordId, lang, context.progressMap.get(row.wordId), now)
            )
            .filter((word): word is ReviewWordSummary => word !== null);
        } else {
          const rows =
            safeMode === 'weak'
              ? weakRows
              : safeMode === 'wrong'
                ? wrongRows
                : safeMode === 'starred'
                  ? starredRows
                  : dueRows;
          words = rankRows(wf, rows)
            .slice(0, size)
            .map((row) => summarizeWord(wf, row.wordId, lang, context.progressMap.get(row.wordId), now))
            .filter((word): word is ReviewWordSummary => word !== null);
        }

        prefetchGlosses(
          words
            .map((word) => wf.Store.word(word.wordId))
            .filter((word): word is LegacyWord => word !== null)
        );
        return ok<ReviewListResult>(MODULE, { lang, mode: safeMode, stats, words, limit: size });
      });
    },

    async start(
      lang: string,
      options?: { mode?: ReviewMode; limit?: number }
    ): Promise<ApiResponse<ReviewStartResult>> {
      return guardAsync(MODULE, async () => {
        if (!isLang(lang)) throw codedError('REVIEW_INVALID_LANG', '只支持 ja / en');
        await ensureLocalDatabase();
        const wf = getLegacyWF();
        attachGlossHints(wf);
        const db = getTapinDatabase();
        const mode = normalizeMode(options?.mode);
        const active = await findActiveSession(db, lang);
        if (active) {
          return ok<ReviewStartResult>(MODULE, {
            session: await loadSessionView(wf, active),
            resumed: true
          });
        }

        const context = await loadQueueContext(wf, lang);
        const limit = startLimit(context.plan, mode, options?.limit);
        let picks: LegacyWord[];

        if (mode === 'new') {
          picks = context.newWords.slice(0, limit);
        } else if (mode === 'queue') {
          picks = (await listQueueRows(db, lang))
            .slice(0, limit)
            .map((row) => wf.Store.word(row.wordId))
            .filter((word): word is LegacyWord => word !== null);
        } else {
          const rows =
            mode === 'weak'
              ? await listWeakProgress(db, lang)
              : mode === 'wrong'
                ? await listWrongProgress(db, lang)
                : mode === 'starred'
                  ? await listStarredProgress(db, lang)
                  : await listDueProgress(db, lang, Date.now());
          picks = rankRows(wf, rows)
            .slice(0, limit)
            .map((row) => wf.Store.word(row.wordId))
            .filter((word): word is LegacyWord => word !== null);
        }

        prefetchGlosses(picks);
        if (!picks.length) {
          throw codedError(
            'REVIEW_EMPTY',
            mode === 'new'
              ? '当前词书没有可学习的新词'
              : mode === 'queue'
                ? '笔记复习队列为空，请先在笔记页加入单词'
                : '当前没有符合条件的复习单词'
          );
        }

        const sessionId = uid('s');
        const kind: 'new' | 'review' = mode === 'new' ? 'new' : 'review';
        const items: SessionItemRecord[] = [];
        const seenQuestions = new Set<string>();

        picks.forEach((word, index) => {
          /* 复习：同一个关键单词最多 3 种不同题型各学一次；新词学习保持单题。 */
          const questions =
            kind === 'review'
              ? buildReviewQuestions(
                  wf,
                  word,
                  context.allWords,
                  index,
                  sessionId,
                  context.progressMap.get(word.id)
                )
              : [buildQuestion(wf, word, context.allWords, index, sessionId, kind)].filter(
                  (question): question is DomainQuestion => question !== null
                );
          questions.forEach((question) => {
            /* 会话内去重：同一题型、题干与答案只保留首次出现。 */
            const signature = questionSignature(question);
            if (seenQuestions.has(signature)) return;
            seenQuestions.add(signature);
            items.push({
              wordId: word.id,
              kind,
              submitted: false,
              correct: null,
              skipped: false,
              hintUsed: false,
              submittedAt: null,
              timeMs: 0,
              choiceId: null,
              inputText: null,
              answerText: text(question.answerText),
              expGained: 0,
              question: question as unknown as Record<string, unknown>
            });
          });
        });

        if (!items.length) {
          throw codedError('REVIEW_NO_QUESTION', '所选单词无法从现有词条数据生成题目');
        }

        const now = Date.now();
        const session: SessionRecord = {
          id: sessionId,
          lang,
          kind,
          mode,
          dictId: context.plan.dictId,
          date: dayKey(now),
          startAt: now,
          finishedAt: null,
          settlementId: null,
          index: 0,
          correctCount: 0,
          wrongCount: 0,
          skipCount: 0,
          hintCount: 0,
          combo: 0,
          maxCombo: 0,
          items
        };

        await putSession(db, session);
        return ok<ReviewStartResult>(MODULE, {
          session: toSessionView(wf, session, null),
          resumed: false
        });
      });
    },

    async session(id: string): Promise<ApiResponse<ReviewSessionView>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const wf = getLegacyWF();
        const session = await getSession(getTapinDatabase(), id);
        if (!session) throw codedError('REVIEW_NO_SESSION', '会话不存在');
        return ok<ReviewSessionView>(MODULE, await loadSessionView(wf, session));
      });
    },

    async active(lang: string): Promise<ApiResponse<ReviewSessionView | null>> {
      return guardAsync(MODULE, async () => {
        if (!isLang(lang)) throw codedError('REVIEW_INVALID_LANG', '只支持 ja / en');
        await ensureLocalDatabase();
        const wf = getLegacyWF();
        const session = await findActiveSession(getTapinDatabase(), lang);
        return ok<ReviewSessionView | null>(MODULE, session ? await loadSessionView(wf, session) : null);
      });
    },

    async answer(
      sessionId: string,
      index: number,
      input: ReviewAnswerInput
    ): Promise<ApiResponse<ReviewAnswerResult>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const wf = getLegacyWF();
        const db = getTapinDatabase();
        const now = Date.now();
        let result: ReviewAnswerResult | null = null;

        await db.transaction(
          'rw',
          [
            db.sessions,
            db.progress,
            db.events,
            db.state,
            db.settlements,
            db.meta,
            db.syncOutbox,
            db.studyQueue
          ],
          async () => {
            const session = await getSession(db, sessionId);
            if (!session) throw codedError('REVIEW_NO_SESSION', '会话不存在');
            if (session.finishedAt) throw codedError('REVIEW_FINISHED', '会话已经结束');
            const item = session.items[Math.floor(index)];
            if (!item) throw codedError('REVIEW_NO_ITEM', '题目不存在');
            if (item.submitted) throw codedError('REVIEW_DUPLICATE', '本题已经作答');

            const question = item.question as unknown as DomainQuestion;
            const skipped = input.skipped === true;
            const hintUsed = input.hintUsed === true && !skipped;
            const timeMs = clampInt(input.timeMs, 0, 600_000, 0);
            const correct = skipped ? false : judgeAnswer(question, input);

            item.submitted = true;
            item.correct = skipped ? null : correct;
            item.skipped = skipped;
            item.hintUsed = hintUsed;
            item.submittedAt = now;
            item.timeMs = timeMs;
            item.choiceId = typeof input.optionId === 'string' ? input.optionId : null;
            item.inputText = typeof input.text === 'string' ? input.text : null;

            if (skipped) {
              session.skipCount += 1;
              session.combo = 0;
            } else if (correct) {
              session.correctCount += 1;
              session.combo += 1;
              session.maxCombo = Math.max(session.maxCombo, session.combo);
            } else {
              session.wrongCount += 1;
              session.combo = 0;
            }
            if (hintUsed) session.hintCount += 1;

            const existing = await getProgress(db, item.wordId);
            const progress: ProgressRecord = existing ?? { ...createProgress(item.wordId, session.lang) };
            const facts: AnswerFacts = {
              kind: item.kind,
              type: text(question.type) || 'unknown',
              correct,
              skipped,
              hintUsed,
              timeMs,
              now
            };
            const word = wf.Store.word(item.wordId);
            const delta = applyAnswer(
              progress as unknown as ProgressState,
              facts,
              word,
              (state) => scheduleSrs(state as unknown as SrsProgress, now)
            );
            await db.progress.put(progress);

            const event: AppendEventInput = {
              id: `ev-${session.id}-${Math.floor(index)}`,
              eventType: 'ANSWER_SUBMITTED',
              sessionId: session.id,
              wordId: item.wordId,
              lang: session.lang,
              kind: item.kind,
              type: facts.type,
              correct: skipped ? null : correct,
              skipped,
              hintUsed,
              timeMs,
              masteryBefore: delta.before,
              masteryAfter: delta.after,
              dueAt: delta.dueAt,
              at: now,
              source: 'app_review',
              idempotencyKey: `review:${session.id}:${Math.floor(index)}`
            };
            await appendEventSafe(db, event);

            item.expGained = delta.expGained;
            if (!skipped) {
              await addExp(session.lang, delta.expGained, 'study', session.id, now);
              await touchStreak(session.lang, now);
            }

            const next = session.items.findIndex((entry) => !entry.submitted);
            session.index = next < 0 ? session.items.length : next;
            session.combo = Math.max(0, session.combo);

            let settlement: SettlementRecord | null = null;
            if (session.items.every((entry) => entry.submitted)) {
              session.finishedAt = now;
              settlement = await settleSession(session, now);
              await commitSettlement(settlement, now);
            }

            await putSession(db, session);
            if (session.finishedAt !== null) await clearQueuedWords(db, session);
            result = {
              correct,
              skipped,
              correctAnswer: text(question.answerText),
              hintUsed,
              combo: session.combo,
              maxCombo: session.maxCombo,
              masteryBefore: delta.before,
              masteryAfter: delta.after,
              dueAt: delta.dueAt,
              intervalDays: num(progress.intervalDays),
              expGained: delta.expGained,
              index: Math.floor(index),
              finished: session.finishedAt !== null,
              analysis: buildWordSentenceAnalysis(wf, session.lang, word),
              settlement: settlement ? toSettlementView(settlement) : null,
              session: toSessionView(wf, session, settlement)
            };
          }
        );

        if (!result) throw codedError('REVIEW_ANSWER_FAILED', '作答未写入本地数据库');
        return ok<ReviewAnswerResult>(MODULE, result);
      });
    },

    async finish(sessionId: string): Promise<ApiResponse<ReviewSessionView>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const wf = getLegacyWF();
        const db = getTapinDatabase();
        const now = Date.now();
        let view: ReviewSessionView | null = null;

        await db.transaction(
          'rw',
          [db.sessions, db.settlements, db.state, db.events, db.studyQueue],
          async () => {
            const session = await getSession(db, sessionId);
            if (!session) throw codedError('REVIEW_NO_SESSION', '会话不存在');
            if (session.finishedAt) {
              view = await loadSessionView(wf, session);
              return;
            }

            const answered = session.items.filter((item) => item.submitted);
            if (!answered.length) throw codedError('REVIEW_EMPTY', '本次会话还没有已作答的题目');

            session.items = answered;
            session.index = answered.length;
            session.finishedAt = now;
            session.combo = 0;
            const settlement = await settleSession(session, now);
            await commitSettlement(settlement, now);
            await putSession(db, session);
            await clearQueuedWords(db, session);
            view = toSessionView(wf, session, settlement);
          }
        );

        if (!view) throw codedError('REVIEW_FINISH_FAILED', '结算未写入本地数据库');
        return ok<ReviewSessionView>(MODULE, view);
      });
    },

    async prepareExtra(settlementId: string): Promise<ApiResponse<ReviewExtraView>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const wf = getLegacyWF();
        attachGlossHints(wf);
        const db = getTapinDatabase();
        const settlement = await getSettlement(db, settlementId);
        if (!settlement) throw codedError('EXTRA_NO_SETTLEMENT', '结算不存在');
        const extra = extraState(settlement);
        if (extra.eligible !== true) {
          throw codedError('EXTRA_NOT_ELIGIBLE', '本次成绩未获得 EXTRA STAGE 资格');
        }
        const existing = toExtraView(wf, settlement);
        if (existing) return ok<ReviewExtraView>(MODULE, existing);
        if (extra.settled === true) {
          throw codedError('EXTRA_NOT_PREPARED', 'EXTRA STAGE 已完成，但题目数据缺失');
        }
        if (!isLang(settlement.lang)) {
          throw codedError('EXTRA_INVALID_LANG', '只支持 ja / en');
        }

        const session = await getSession(db, settlement.sessionId);
        if (!session) throw codedError('EXTRA_NO_SESSION', '原会话不存在，无法生成追加题');
        const plan = await resolvePlan(wf, settlement.lang);
        const baseDictId = hasWords(wf, session.dictId) ? session.dictId : plan.dictId;
        const pool = extraPool(wf, settlement.lang, baseDictId);
        const progressRows = await listProgress(db, settlement.lang);
        const hidden = new Set(progressRows.filter((row) => row.hidden).map((row) => row.wordId));
        const baseWord = session.items.length ? wf.Store.word(session.items[0].wordId) : null;
        const pick = pickExtraWord({
          words: pool.map((word) => ({
            id: word.id,
            level: text(word.level),
            hidden: hidden.has(word.id)
          })),
          usedWordIds: session.items.map((item) => item.wordId),
          levelOrder: EXTRA_LEVEL_ORDER[settlement.lang] ?? [],
          baseLevel: text(baseWord?.level)
        });
        if (!pick) throw codedError('EXTRA_NO_WORD', '没有可用的追加词');
        const word = wf.Store.word(pick.id);
        if (!word) throw codedError('EXTRA_WORD_MISSING', '追加词条不存在');

        const question = buildExtraQuestion(wf, word, pool, settlement.id);
        if (!question) throw codedError('EXTRA_NO_QUESTION', '无法为追加词生成题目');

        settlement.extra = {
          ...extra,
          wordId: word.id,
          difficulty: pick.difficulty || text(word.level),
          question,
          status: 'ready' satisfies ExtraStatus,
          preparedAt: Date.now()
        } as unknown as Record<string, unknown>;
        await putSettlement(db, settlement);

        const view = toExtraView(wf, settlement);
        if (!view) throw codedError('EXTRA_PREPARE_FAILED', '追加题未写入本地数据库');
        return ok<ReviewExtraView>(MODULE, view);
      });
    },

    async submitExtra(
      settlementId: string,
      input: ReviewExtraInput
    ): Promise<ApiResponse<ReviewExtraResult>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const now = Date.now();
        let result: ReviewExtraResult | null = null;

        await db.transaction('rw', [db.settlements, db.events, db.progress, db.state, db.meta, db.syncOutbox], async () => {
          const settlement = await getSettlement(db, settlementId);
          if (!settlement) throw codedError('EXTRA_NO_SETTLEMENT', '结算不存在');
          const extra = extraState(settlement);
          if (extra.settled === true) {
            throw codedError('EXTRA_ALREADY_SETTLED', '本次 EXTRA STAGE 已完成');
          }
          if (!extra.wordId || !extra.question) {
            throw codedError('EXTRA_NOT_PREPARED', '请先生成追加题');
          }

          const skipped = input.skipped === true;
          const correct = skipped ? null : judgeAnswer(extra.question, input);
          const final = finalScoreForExtra(num(settlement.formalScore), correct);
          const status: ExtraStatus = skipped ? 'skipped' : correct ? 'success' : 'failed';
          const answer = skipped
            ? null
            : typeof input.optionId === 'string'
              ? input.optionId
              : typeof input.text === 'string'
                ? input.text
                : null;

          settlement.finalScore = final.score;
          settlement.finalGrade = final.grade;
          settlement.extra = {
            ...extra,
            status,
            settled: true,
            settledAt: now,
            correct,
            answer,
            bonus: final.bonus
          } as unknown as Record<string, unknown>;
          await putSettlement(db, settlement);

          const wordId = text(extra.wordId);
          const current =
            (await getProgress(db, wordId)) ??
            (createProgress(wordId, settlement.lang as 'ja' | 'en') as ProgressRecord);
          const masteryBefore = num(current.mastery);
          let expGained = 0;
          if (correct) {
            expGained = await addExp(settlement.lang, 60, 'extra', settlement.id, now);
            await db.progress.put({
              ...current,
              mastery: Math.min(100, Math.round(masteryBefore + 3)),
              extraSeen: true
            });
          }

          const event: AppendEventInput = {
            id: `ev-extra-${settlement.id}`,
            eventType: 'EXTRA_ANSWER_SUBMITTED',
            sessionId: settlement.sessionId,
            wordId,
            lang: settlement.lang,
            kind: 'extra',
            type: 'extra',
            correct,
            skipped,
            hintUsed: false,
            timeMs: clampInt(input.timeMs, 0, 600_000, 0),
            masteryBefore,
            masteryAfter: correct ? Math.min(100, Math.round(masteryBefore + 3)) : masteryBefore,
            dueAt: num(current.dueAt),
            at: now,
            source: 'extra_challenge',
            typeLabel: 'EXTRA STAGE',
            answer,
            idempotencyKey: `extra:${settlement.id}`
          };
          await appendEventSafe(db, event);

          result = {
            correct,
            skipped,
            status,
            bonus: final.bonus,
            finalScore: final.score,
            finalGrade: final.grade,
            answerText: text(extra.question.answerText),
            expGained,
            wordId,
            settlement: toSettlementView(settlement)
          };
        });

        if (!result) throw codedError('EXTRA_SUBMIT_FAILED', '追加题结果未写入本地数据库');
        return ok<ReviewExtraResult>(MODULE, result);
      });
    },

    async history(lang: string, limit?: number): Promise<ApiResponse<ReviewSettlementView[]>> {
      return guardAsync(MODULE, async () => {
        if (!isLang(lang)) throw codedError('REVIEW_INVALID_LANG', '只支持 ja / en');
        await ensureLocalDatabase();
        const rows = await recentSettlements(getTapinDatabase(), lang, clampInt(limit, 1, 100, 10));
        return ok<ReviewSettlementView[]>(
          MODULE,
          rows.map((row) => toSettlementView(row))
        );
      });
    },

    async health(): Promise<ApiResponse<ServiceHealth>> {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const counts = await countAll(db);
        const checkedAt = new Date().toISOString();
        const questionsReady = typeof buildDomainQuestion === 'function';
        const rulesReady = THRESHOLDS.length === 13;
        return ok<ServiceHealth>(MODULE, {
          service: MODULE,
          state: db.isOpen() && questionsReady && rulesReady ? 'ok' : 'degraded',
          mode: 'local',
          detail: `域层题型引擎 ${questionsReady ? '就绪' : '缺失'}；已结算 ${counts.settlements} 次`,
          checkedAt,
          metrics: {
            backend: 'dexie',
            progress: counts.progress,
            sessions: counts.sessions,
            settlements: counts.settlements,
            events: counts.events,
            questionsReady,
            rulesReady
          }
        });
      });
    }
  };
}
