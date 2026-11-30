/**
 * TAPIN SRS · SM-2 变体
 * 评分 0–3：0 重来 / 1 困难 / 2 良好 / 3 简单
 * 复用数据库字段：stability = 当前间隔（天），difficulty = 难度系数（SM-2 EF）
 */

export type Grade = 0 | 1 | 2 | 3;

export type ReviewState = 'new' | 'learning' | 'review' | 'relearning' | 'suspended';

export type SrsInput = {
  state: ReviewState;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
};

export type SrsOutput = {
  state: ReviewState;
  stability: number;
  difficulty: number;
  due_at: string;
  reps: number;
  lapses: number;
};

export const GRADE_LABELS: Record<Grade, string> = {
  0: '重来',
  1: '困难',
  2: '良好',
  3: '简单',
};

export const GRADE_HINTS: Record<Grade, string> = {
  0: '完全忘记，10 分钟后重学',
  1: '想起来了，但很吃力',
  2: '正常回忆，按计划复习',
  3: '轻松答对，延长间隔',
};

const DAY_MS = 86_400_000;
const MAX_INTERVAL = 365;

export function schedule(input: SrsInput, grade: Grade, now = new Date()): SrsOutput {
  const ease = clamp(input.difficulty > 0 ? input.difficulty : 2.5, 1.3, 3.0);
  const reps = input.reps + 1;
  let lapses = input.lapses;
  let stability = input.stability > 0 ? input.stability : 0;
  let nextEase = ease;
  let state: ReviewState = 'review';
  let intervalDays: number;

  if (grade === 0) {
    state = 'relearning';
    lapses += 1;
    stability = 10 / 1440; // 10 分钟
    nextEase = clamp(ease - 0.2, 1.3, 3.0);
    intervalDays = stability;
  } else if (input.reps === 0 || input.state === 'new') {
    stability = grade === 1 ? 1 : grade === 2 ? 2 : 3;
    nextEase = grade === 1 ? clamp(ease - 0.15, 1.3, 3.0) : grade === 3 ? clamp(ease + 0.1, 1.3, 3.0) : ease;
    intervalDays = stability;
  } else if (input.state === 'relearning') {
    stability = grade === 1 ? 1 : grade === 2 ? 2 : 4;
    nextEase = grade === 1 ? clamp(ease - 0.15, 1.3, 3.0) : ease;
    intervalDays = stability;
  } else {
    const factor = grade === 1 ? 1.2 : grade === 2 ? ease : ease * 1.3;
    stability = clamp(Math.max(1, input.stability * factor), 1, MAX_INTERVAL);
    nextEase = grade === 1 ? clamp(ease - 0.15, 1.3, 3.0) : grade === 3 ? clamp(ease + 0.1, 1.3, 3.0) : ease;
    intervalDays = stability;
  }

  const due = new Date(now.getTime() + Math.max(intervalDays, 0.0069) * DAY_MS);
  return {
    state,
    stability: Number(stability.toFixed(4)),
    difficulty: Number(nextEase.toFixed(4)),
    due_at: due.toISOString(),
    reps,
    lapses,
  };
}

export function isDue(dueAt: string, now = new Date()): boolean {
  return new Date(dueAt).getTime() <= now.getTime();
}

export function intervalLabel(days: number): string {
  if (days < 1 / 24) return '10 分钟';
  if (days < 1) return `${Math.round(days * 24)} 小时`;
  if (days < 30) return `${Math.round(days)} 天`;
  if (days < 365) return `${Math.round(days / 30)} 个月`;
  return `${(days / 365).toFixed(1)} 年`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
