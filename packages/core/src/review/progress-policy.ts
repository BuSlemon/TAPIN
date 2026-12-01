/* 正式答题的进度迁移规则（阶段 2 从旧 Store.recordAnswer 提取）。
 * 只处理掌握度/状态/时间戳；调度阶梯由 js/srs.js 注入，不在此复制。
 */

export interface ProgressState {
  wordId: string;
  lang: string;
  state: string;
  mastery: number;
  formalAttempts: number;
  formalCorrect: number;
  formalWrong: number;
  notifAttempts: number;
  notifCorrect: number;
  notifWrong: number;
  streak: number;
  /** 连续答错次数；答对或跳过会清零。 */
  wrongStreak?: number;
  /** 反复失败词标记：由连续失败或累计错误触发。 */
  leech?: boolean;
  leechAt?: number;
  lastStudiedAt: number;
  lastReviewedAt: number;
  firstLearnedAt: number;
  subjective: number;
  starred: boolean;
  hidden: boolean;
  hiddenAt: number;
  wrongTypes: Record<string, number>;
  dueAt: number;
  avgMs: number;
  [key: string]: unknown;
}

export interface AnswerFacts {
  kind: 'new' | 'review';
  type: string;
  correct: boolean;
  skipped: boolean;
  hintUsed: boolean;
  timeMs: number;
  now: number;
}

export interface ScheduleLike {
  (progress: ProgressState, word: unknown): number;
}

export interface ProgressDelta {
  before: number;
  after: number;
  dueAt: number;
  state: string;
  expGained: number;
}

export function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

/** leech 判定：连续答错 4 次，或累计正式错误 8 次。 */
export const LEECH_WRONG_STREAK = 4;
export const LEECH_WRONG_TOTAL = 8;
/** 连续答对 3 次后解除 leech 标记。 */
export const LEECH_RECOVER_STREAK = 3;
/** leech 触发时掌握度上限，使其回到薄弱序列。 */
export const LEECH_MASTERY_CAP = 45;

export function createProgress(wordId: string, lang: string): ProgressState {
  return {
    wordId,
    lang,
    state: 'new',
    mastery: 0,
    formalAttempts: 0,
    formalCorrect: 0,
    formalWrong: 0,
    notifAttempts: 0,
    notifCorrect: 0,
    notifWrong: 0,
    streak: 0,
    lastStudiedAt: 0,
    lastReviewedAt: 0,
    firstLearnedAt: 0,
    subjective: 0,
    starred: false,
    hidden: false,
    hiddenAt: 0,
    wrongTypes: {},
    dueAt: 0,
    avgMs: 0,
    wrongStreak: 0,
    leech: false,
    leechAt: 0
  };
}

export function expForAnswer(facts: AnswerFacts): number {
  if (facts.skipped) return 0;
  if (!facts.correct) return 3;
  const base = facts.kind === 'new' ? 12 : 8;
  return facts.hintUsed ? Math.max(3, Math.round(base * 0.6)) : base;
}

/** 就地更新进度并返回变化摘要；调用方负责持久化。 */
export function applyAnswer(
  progress: ProgressState,
  facts: AnswerFacts,
  word: unknown,
  schedule: ScheduleLike
): ProgressDelta {
  const before = progress.mastery;
  progress.formalAttempts += 1;
  progress.wrongTypes = progress.wrongTypes || {};

  if (!progress.hidden) {
    if (facts.skipped) {
      // 跳过不计对错，但保留接触记录
    } else if (facts.correct) {
      progress.formalCorrect += 1;
      progress.streak += 1;
      progress.wrongStreak = 0;
      progress.mastery = clamp(progress.mastery + (facts.hintUsed ? 4 : facts.kind === 'new' ? 18 : 10), 0, 100);
      if (progress.leech && progress.streak >= LEECH_RECOVER_STREAK) {
        progress.leech = false;
      }
    } else {
      progress.formalWrong += 1;
      progress.streak = 0;
      progress.wrongStreak = (progress.wrongStreak || 0) + 1;
      progress.mastery = clamp(progress.mastery - 8, 0, 100);
      progress.wrongTypes[facts.type] = (progress.wrongTypes[facts.type] || 0) + 1;
      if (
        progress.leech !== true &&
        (progress.wrongStreak >= LEECH_WRONG_STREAK || progress.formalWrong >= LEECH_WRONG_TOTAL)
      ) {
        progress.leech = true;
        progress.leechAt = facts.now;
        progress.mastery = Math.min(progress.mastery, LEECH_MASTERY_CAP);
        if (progress.state === 'mastered') progress.state = 'learning';
      }
    }
    progress.lastStudiedAt = facts.now;
    if (facts.kind === 'review') progress.lastReviewedAt = facts.now;
    if (!progress.firstLearnedAt && (progress.state !== 'new' || (facts.correct && !facts.skipped))) {
      progress.firstLearnedAt = facts.now;
    }
    if (progress.state === 'new' && (facts.correct || progress.formalAttempts >= 1) && !facts.skipped) {
      progress.state = 'learning';
    }
    if (progress.mastery >= 85 && progress.streak >= 2) progress.state = 'mastered';
    if (progress.avgMs) progress.avgMs = Math.round(progress.avgMs * 0.8 + facts.timeMs * 0.2);
    else progress.avgMs = facts.timeMs;
    progress.dueAt = schedule(progress, word);
  }

  return {
    before,
    after: progress.mastery,
    dueAt: progress.dueAt,
    state: progress.state,
    expGained: expForAnswer(facts)
  };
}
