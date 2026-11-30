/* 会话结算（阶段 3 从 js/store.js 的 sessionSummary / settleFormal / submitExtra 提取）。
 * 纯函数：不读写存储、不依赖 UI；持久化由 infrastructure 负责。
 */

import { gradeFor, type GradeResult } from '../scoring';

export interface SettleItem {
  submitted: boolean;
  skipped?: boolean;
  correct?: boolean | null;
  hintUsed?: boolean;
}

export interface SettleSession {
  kind?: string;
  items: SettleItem[];
  correctCount: number;
  wrongCount: number;
  skipCount: number;
  hintCount: number;
  maxCombo?: number;
  startAt: number;
  finishedAt?: number | null;
}

export interface SessionSummary {
  total: number;
  answered: number;
  correct: number;
  wrong: number;
  skipped: number;
  maxCombo: number;
  hintCount: number;
  elapsedMs: number;
  completion: number;
  fullCombo: boolean;
}

export function summarizeSession(session: SettleSession, now: number = Date.now()): SessionSummary {
  const total = session.items.length;
  const answered = session.items.filter((item) => item.submitted && !item.skipped).length;
  return {
    total,
    answered,
    correct: session.correctCount,
    wrong: session.wrongCount,
    skipped: session.skipCount,
    maxCombo: session.maxCombo || 0,
    hintCount: session.hintCount,
    elapsedMs: Math.max(0, (session.finishedAt || now) - session.startAt),
    completion: total ? session.items.filter((item) => item.submitted).length / total : 0,
    fullCombo:
      total > 0 &&
      session.correctCount === total &&
      session.wrongCount === 0 &&
      session.skipCount === 0 &&
      session.hintCount === 0
  };
}

/** 结算发放经验：正式分 ×1.2（四舍五入）+ Full Combo 50。 */
export function settlementBonus(formalScore: number, fullCombo: boolean): number {
  return Math.round(formalScore * 1.2) + (fullCombo ? 50 : 0);
}

export interface FinalScoreResult {
  score: number;
  grade: string;
  bonus: number;
}

/** EXTRA STAGE 结算：答对 +1 分，上限 101；与正式分合并后重新评级。 */
export function finalScoreForExtra(formalScore: number, correct: boolean | null): FinalScoreResult {
  const bonus = correct ? 1 : 0;
  const score = Math.min(101, formalScore + bonus);
  return { score, grade: gradeFor(score), bonus };
}

export interface SettlementCore {
  formalCompletion: number;
  formalScore: number;
  formalGrade: string;
  correctCount: number;
  totalCount: number;
  wrongCount: number;
  skipped: number;
  hintCount: number;
  maxCombo: number;
  elapsedMs: number;
  fullCombo: boolean;
}

/** 组合会话汇总与评级结果，生成写入存储前的结算核心字段。 */
export function buildSettlementCore(session: SettleSession, grade: GradeResult, now?: number): SettlementCore {
  const summary = summarizeSession(session, now);
  return {
    formalCompletion: Math.round(summary.completion * 10000) / 100,
    formalScore: grade.score,
    formalGrade: grade.grade,
    correctCount: summary.correct,
    totalCount: summary.total,
    wrongCount: summary.wrong,
    skipped: summary.skipped,
    hintCount: summary.hintCount,
    maxCombo: summary.maxCombo,
    elapsedMs: summary.elapsedMs,
    fullCombo: summary.fullCombo
  };
}
