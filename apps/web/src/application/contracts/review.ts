/* 学习 / 复习闭环契约。
 * 当前由本地 Dexie 适配器实现；题型来自真实词条，评级与调度复用旧引擎。
 */

import type { ApiResponse } from '../../shared/api';
import type { AiTrainingGrammarCard, AiTrainingSegmentView } from './ai-training';
import type { ServiceHealth } from './health';

export type ReviewMode = 'due' | 'new' | 'weak' | 'wrong' | 'starred' | 'queue';

export interface ReviewStats {
  due: number;
  overdue: number;
  weak: number;
  wrong: number;
  starred: number;
  queue: number;
  newAvailable: number;
  learned: number;
}

export interface ReviewWordSummary {
  wordId: string;
  spelling: string;
  kana: string;
  romaji: string;
  lang: string;
  level: string;
  pos: string;
  primaryZh: string;
  state: string;
  mastery: number;
  streak: number;
  dueAt: number;
  overdueDays: number;
  formalWrong: number;
  starred: boolean;
  /** 当前复习间隔（天）；尚未安排为 0。 */
  intervalDays: number;
  /** 反复失败词标记；进入薄弱队列并强制 1 天间隔。 */
  leech: boolean;
}

export interface ReviewListResult {
  lang: string;
  mode: ReviewMode;
  stats: ReviewStats;
  words: ReviewWordSummary[];
  limit: number;
}

export interface ReviewQuestionView {
  id: string;
  type: string;
  typeLabel: string;
  mode: 'choice' | 'input';
  promptKind: string;
  prompt: string;
  /** 语境题题干与反馈例句中需要高亮的实际词形；非语境题为空。 */
  highlight?: string;
  promptSub: string;
  question: string;
  options: Array<{ id: string; text: string }>;
  audio: boolean;
  audioText: string | null;
  hint: string | null;
  exampleText: string;
}

export interface ReviewSessionItemView {
  wordId: string;
  spelling: string;
  kana: string;
  romaji: string;
  pitch?: number | null;
  level: string;
  pos: string;
  primaryZh: string;
  kind: 'new' | 'review';
  submitted: boolean;
  correct: boolean | null;
  skipped: boolean;
  hintUsed: boolean;
  answerText: string;
  question: ReviewQuestionView;
}

export type ExtraStatus =
  | 'locked'
  | 'available'
  | 'ready'
  | 'success'
  | 'failed'
  | 'skipped';

export interface ReviewSettlementView {
  id: string;
  sessionId: string;
  score: number;
  grade: string;
  tone: string;
  note: string;
  correctCount: number;
  totalCount: number;
  wrongCount: number;
  skipped: number;
  hintCount: number;
  maxCombo: number;
  accuracy: number;
  fullCombo: boolean;
  expGained: number;
  createdAt: number;
  extraEligible: boolean;
  extraStatus: ExtraStatus;
  extraBonus: number;
  extraWordId: string;
}

export interface ReviewExtraView {
  settlementId: string;
  sessionId: string;
  status: ExtraStatus;
  settled: boolean;
  wordId: string;
  spelling: string;
  kana: string;
  romaji: string;
  level: string;
  difficulty: string;
  pos: string;
  primaryZh: string;
  question: ReviewQuestionView;
  answerText: string;
  finalScore: number;
  finalGrade: string;
}

export interface ReviewExtraInput {
  optionId?: string;
  text?: string;
  skipped?: boolean;
  timeMs?: number;
}

export interface ReviewExtraResult {
  correct: boolean | null;
  skipped: boolean;
  status: ExtraStatus;
  bonus: number;
  finalScore: number;
  finalGrade: string;
  answerText: string;
  expGained: number;
  wordId: string;
  settlement: ReviewSettlementView;
}

export interface ReviewSessionView {
  id: string;
  lang: string;
  kind: 'new' | 'review';
  mode: ReviewMode;
  dictId: string;
  startAt: number;
  finishedAt: number | null;
  index: number;
  total: number;
  correctCount: number;
  wrongCount: number;
  skipCount: number;
  hintCount: number;
  combo: number;
  maxCombo: number;
  items: ReviewSessionItemView[];
  settlement: ReviewSettlementView | null;
}

export interface ReviewStartResult {
  session: ReviewSessionView;
  resumed: boolean;
}

export interface ReviewAnswerInput {
  optionId?: string;
  text?: string;
  hintUsed?: boolean;
  skipped?: boolean;
  timeMs?: number;
}

/** 答题后单页解析：与 AI 情景训练共用同一套逐词 / 语法数据结构。 */
export interface ReviewSentenceAnalysis {
  lang: string;
  sentence: string;
  translation: string;
  segments: AiTrainingSegmentView[];
  grammar: AiTrainingGrammarCard[];
  basics: AiTrainingGrammarCard[];
}

export interface ReviewAnswerResult {
  correct: boolean;
  skipped: boolean;
  correctAnswer: string;
  hintUsed: boolean;
  combo: number;
  maxCombo: number;
  masteryBefore: number;
  masteryAfter: number;
  dueAt: number;
  intervalDays: number;
  expGained: number;
  index: number;
  finished: boolean;
  analysis: ReviewSentenceAnalysis | null;
  settlement: ReviewSettlementView | null;
  session: ReviewSessionView;
}

export interface ReviewService {
  readonly name: 'review';
  list(lang: string, mode?: ReviewMode, limit?: number): Promise<ApiResponse<ReviewListResult>>;
  start(lang: string, options?: { mode?: ReviewMode; limit?: number }): Promise<ApiResponse<ReviewStartResult>>;
  session(id: string): Promise<ApiResponse<ReviewSessionView>>;
  active(lang: string): Promise<ApiResponse<ReviewSessionView | null>>;
  answer(
    sessionId: string,
    index: number,
    input: ReviewAnswerInput
  ): Promise<ApiResponse<ReviewAnswerResult>>;
  finish(sessionId: string): Promise<ApiResponse<ReviewSessionView>>;
  prepareExtra(settlementId: string): Promise<ApiResponse<ReviewExtraView>>;
  submitExtra(
    settlementId: string,
    input: ReviewExtraInput
  ): Promise<ApiResponse<ReviewExtraResult>>;
  history(lang: string, limit?: number): Promise<ApiResponse<ReviewSettlementView[]>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
