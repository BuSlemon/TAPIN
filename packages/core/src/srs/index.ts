/* 记忆调度（阶段 3 从 js/srs.js 原样迁入，唯一权威实现）。
 * 正式掌握度只由正式学习证据决定；通知栏证据仅作为低权重调度参考。
 */

export const DAY_MS = 86_400_000;

export interface SrsProgress {
  mastery?: number;
  dueAt?: number;
  intervalDays?: number;
  streak?: number;
  formalWrong?: number;
  formalAttempts?: number;
  notifWrong?: number;
  notifCorrect?: number;
  wrongTypes?: Record<string, number>;
  lastStudiedAt?: number;
  lastReviewedAt?: number;
  lastNotifAt?: number;
  starred?: boolean;
  hidden?: boolean;
  leech?: boolean;
  state?: string;
  lang?: string;
  [key: string]: unknown;
}

/** 复习排序权重：错误、少练、收藏、逾期、生疏、通知错误都会提高权重；刚学过/刚推送会降权。 */
export function reviewWeight(progress: SrsProgress, now: number = Date.now()): number {
  let score = 0;
  score += (progress.formalWrong || 0) * 18;
  if (progress.leech) score += 80;
  if ((progress.formalAttempts || 0) <= 2) score += 22;
  if (progress.starred) score += 45;
  if (progress.dueAt) {
    const overdueDays = (now - progress.dueAt) / DAY_MS;
    if (overdueDays > 0) score += Math.min(45, overdueDays * 12);
  } else {
    score += 30;
  }
  score += (100 - (progress.mastery || 0)) * 0.45;

  const wrongTypes = progress.wrongTypes || {};
  const wrongTotal = Object.keys(wrongTypes).reduce((sum, key) => sum + (wrongTypes[key] || 0), 0);
  score += Math.min(30, wrongTotal * 6);

  score += Math.min(15, (progress.notifWrong || 0) * 5);
  score -= Math.min(15, (progress.notifCorrect || 0) * 2);

  // 最近刚学过/刚推送过的词降权，避免连续几天重复
  const last = Math.max(progress.lastStudiedAt || 0, progress.lastReviewedAt || 0);
  if (last) {
    const days = (now - last) / DAY_MS;
    if (days < 0.15) score -= 120;
    else if (days < 1) score -= 60;
    else if (days < 2) score -= 25;
  }
  if (progress.lastNotifAt && (now - progress.lastNotifAt) / DAY_MS < 1) score -= 40;
  return score;
}

/**
 * 计算并写入 p.dueAt / p.intervalDays，返回 dueAt。
 * 阶梯：掌握度 <25 → 1 天，<45 → 2 天，<65 → 4 天，<82 → 7 天，其余 14 天；
 * 掌握度 <60 且有过正式错误时缩短 1 天；连续正确 ≥3 再延长 2 天。
 * leech（反复失败词）强制回到 1 天，不受掌握度与连续正确延长影响。
 */
export function schedule(progress: SrsProgress, now: number = Date.now()): number {
  if (progress.leech === true) {
    progress.dueAt = now + DAY_MS;
    progress.intervalDays = 1;
    return progress.dueAt;
  }

  const mastery = progress.mastery || 0;
  let interval: number;
  if (mastery < 25) interval = 1;
  else if (mastery < 45) interval = 2;
  else if (mastery < 65) interval = 4;
  else if (mastery < 82) interval = 7;
  else interval = 14;

  if ((progress.formalWrong || 0) > 0 && mastery < 60) interval = Math.max(1, interval - 1);
  if ((progress.streak || 0) >= 3) interval += 2;

  progress.dueAt = now + interval * DAY_MS;
  progress.intervalDays = interval;
  return progress.dueAt;
}

/** 到期数量：按语言过滤，排除 new 与 hidden。 */
export function dueCount(lang: string, progresses: SrsProgress[], now: number = Date.now()): number {
  return progresses.filter((progress) => {
    if (!progress) return false;
    return (
      progress.lang === lang &&
      progress.state !== 'new' &&
      !progress.hidden &&
      (!progress.dueAt || progress.dueAt <= now)
    );
  }).length;
}
