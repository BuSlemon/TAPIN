/* 调度编排（阶段 3 收敛 TD-10）。
 * 旧实现中 reviewWeight 在 js/srs.js、通知候选排序在 js/recommend.js；
 * 新应用统一由本模块基于 domain/srs 计算，不再出现第二份权重口径。
 */

import { reviewWeight, type SrsProgress } from '../srs';

export interface ScheduleWord {
  id: string;
  [key: string]: unknown;
}

export interface ScheduleProgress extends SrsProgress {
  wordId: string;
}

/** 复习队列排序：权重高者优先，权重相同时保持原有顺序。 */
export function rankForReview<T extends ScheduleProgress>(
  progresses: T[],
  now: number = Date.now(),
  weightOf?: (progress: T, now: number) => number
): T[] {
  const weight = weightOf || ((progress: T, at: number) => reviewWeight(progress, at));
  return progresses
    .map((progress, index) => ({ progress, index, weight: weight(progress, now) }))
    .sort((left, right) => right.weight - left.weight || left.index - right.index)
    .map((entry) => entry.progress);
}

export interface NotificationCandidatesInput {
  /** 已学进度（state 非 new）；hidden / 无词条记录会被过滤。 */
  learned: ScheduleProgress[];
  /** 未学新词（调用方按计划词库筛选）。 */
  newWords: ScheduleWord[];
  wordOf: (wordId: string) => ScheduleWord | null | undefined;
  now?: number;
  riskLimit?: number;
  newLimit?: number;
  totalLimit?: number;
}

/**
 * 通知栏候选顺序：高风险已学词 → 新词 → 其余已学词，去重后限量。
 * 与旧 recommend.notifCandidates 的 90 / 40 / 140 口径一致。
 */
export function buildNotificationCandidates(input: NotificationCandidatesInput): ScheduleWord[] {
  const now = input.now === undefined ? Date.now() : input.now;
  const riskLimit = input.riskLimit === undefined ? 90 : input.riskLimit;
  const newLimit = input.newLimit === undefined ? 40 : input.newLimit;
  const totalLimit = input.totalLimit === undefined ? 140 : input.totalLimit;

  const learned = input.learned.filter((progress) => {
    if (!progress || !progress.state || progress.state === 'new' || progress.hidden) return false;
    return !!input.wordOf(progress.wordId);
  });

  const output: ScheduleWord[] = [];
  const seen: Record<string, number> = {};
  const push = (word: ScheduleWord | null | undefined): void => {
    if (!word || seen[word.id]) return;
    seen[word.id] = 1;
    output.push(word);
  };

  rankForReview(learned, now)
    .slice(0, riskLimit)
    .forEach((progress) => push(input.wordOf(progress.wordId)));
  input.newWords.slice(0, newLimit).forEach(push);
  learned.forEach((progress) => {
    if (output.length < totalLimit) push(input.wordOf(progress.wordId));
  });
  return output;
}
