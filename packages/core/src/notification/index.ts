/* 通知栏快速学习调度规则（阶段 5 / O4）。
 * 纯函数：时段、间隔、免打扰、暂停、连续忽略降频与恢复。
 * 浏览器无法保证页面关闭后的分钟级定时；本模块只描述“应用存活时”的调度，
 * 不伪造后台任务，也不依赖任何平台 API。
 */

export type NotificationPauseReason = '' | 'off' | 'dnd' | 'today' | 'snooze' | 'window';

export interface NotificationPolicy {
  enabled: boolean;
  intervalMin: number;
  startHour: number;
  endHour: number;
  dnd: boolean;
  pausedToday: boolean;
  pausedUntil: number;
  consecutiveIgnore: number;
  lastPushAt: number;
  nextAt: number;
}

export interface ScheduleDecision {
  action: 'push' | 'wait' | 'initialize' | 'paused' | 'pending';
  pause: NotificationPauseReason;
  nextAt: number;
  due: boolean;
}

export const MIN_INTERVAL_MIN = 5;
export const MAX_INTERVAL_MIN = 480;
export const DEFAULT_INTERVAL_MIN = 60;
export const FIRST_PUSH_DELAY_MS = 60_000;
export const IGNORE_PAUSE_THRESHOLD = 5;
export const IGNORE_SLOW_THRESHOLD = 3;

function clampInt(value: unknown, low: number, high: number, fallback: number): number {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(low, Math.min(high, parsed));
}

export function clampIntervalMinutes(value: unknown): number {
  return clampInt(value, MIN_INTERVAL_MIN, MAX_INTERVAL_MIN, DEFAULT_INTERVAL_MIN);
}

export function clampHour(value: unknown, fallback: number): number {
  return clampInt(value, 0, 23, fallback);
}

/** 连续忽略越多，间隔按 1x / 2x / 3x 降频；上限 3x。 */
export function effectiveIntervalMinutes(policy: Pick<NotificationPolicy, 'intervalMin' | 'consecutiveIgnore'>): number {
  const base = clampIntervalMinutes(policy.intervalMin);
  const ignores = Math.max(0, Math.round(policy.consecutiveIgnore || 0));
  const factor = 1 + Math.min(2, Math.floor(ignores / 2));
  return base * factor;
}

export function inWindow(policy: Pick<NotificationPolicy, 'startHour' | 'endHour'>, at: number): boolean {
  const hour = new Date(at).getHours();
  const start = clampHour(policy.startHour, 9);
  const end = clampHour(policy.endHour, 22);
  if (start === end) return true;
  /* start > end 视为跨午夜时段（例如 22–6）。 */
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** 下一个可推送时刻：当前不在时段内时返回下一次开始时间。 */
export function nextWindowAt(policy: Pick<NotificationPolicy, 'startHour' | 'endHour'>, at: number): number {
  const start = clampHour(policy.startHour, 9);
  const end = clampHour(policy.endHour, 22);
  if (inWindow({ startHour: start, endHour: end }, at)) return at;
  const date = new Date(at);
  const hour = date.getHours();
  if (start < end) {
    if (hour >= end) date.setDate(date.getDate() + 1);
  } else if (hour < end) {
    date.setDate(date.getDate() + 1);
  }
  date.setHours(start, 0, 0, 0);
  return date.getTime();
}

export function pauseReason(policy: NotificationPolicy, at: number): NotificationPauseReason {
  if (!policy.enabled) return 'off';
  if (policy.dnd) return 'dnd';
  if (policy.pausedToday) return 'today';
  if (policy.pausedUntil && at < policy.pausedUntil) return 'snooze';
  if (!inWindow(policy, at)) return 'window';
  return '';
}

export function resumeAtFor(policy: NotificationPolicy, at: number): number {
  const reason = pauseReason(policy, at);
  if (reason === 'snooze') return policy.pausedUntil || 0;
  if (reason === 'window') return nextWindowAt(policy, at);
  return 0;
}

/** 调度决策：只读，不修改 policy。 */
export function decide(
  policy: NotificationPolicy,
  at: number,
  hasPending: boolean
): ScheduleDecision {
  const pause = pauseReason(policy, at);
  if (hasPending) return { action: 'pending', pause, nextAt: policy.nextAt || 0, due: false };
  if (pause) return { action: 'paused', pause, nextAt: policy.nextAt || 0, due: false };
  if (!policy.nextAt || policy.nextAt <= 0) {
    const delay = Math.min(FIRST_PUSH_DELAY_MS, effectiveIntervalMinutes(policy) * 60_000);
    return { action: 'initialize', pause: '', nextAt: at + delay, due: false };
  }
  if (at < policy.nextAt) return { action: 'wait', pause: '', nextAt: policy.nextAt, due: false };
  return { action: 'push', pause: '', nextAt: policy.nextAt, due: true };
}

export function applyPush(policy: NotificationPolicy, at: number): NotificationPolicy {
  return {
    ...policy,
    lastPushAt: at,
    nextAt: at + effectiveIntervalMinutes(policy) * 60_000
  };
}

/** 忽略一条待答通知；达到阈值自动降频/今日暂停。 */
export function applyIgnore(policy: NotificationPolicy): NotificationPolicy {
  const consecutiveIgnore = Math.max(0, Math.round(policy.consecutiveIgnore || 0)) + 1;
  return {
    ...policy,
    consecutiveIgnore,
    pausedToday: consecutiveIgnore >= IGNORE_PAUSE_THRESHOLD ? true : policy.pausedToday
  };
}

export function ignoreMessage(consecutiveIgnore: number): string | null {
  if (consecutiveIgnore >= IGNORE_PAUSE_THRESHOLD) {
    return '连续忽略 5 次，今日通知已自动暂停';
  }
  if (consecutiveIgnore >= IGNORE_SLOW_THRESHOLD) {
    return '你似乎不太方便，通知频率已自动降低';
  }
  return null;
}

export function applyAnswer(policy: NotificationPolicy): NotificationPolicy {
  return { ...policy, consecutiveIgnore: 0 };
}

export function applySnooze(policy: NotificationPolicy, minutes: number, at: number): NotificationPolicy {
  const delay = Math.max(1, Math.round(minutes || 10)) * 60_000;
  return {
    ...policy,
    consecutiveIgnore: Math.max(0, Math.round(policy.consecutiveIgnore || 0)) + 1,
    pausedUntil: at + delay,
    nextAt: at + delay
  };
}

export function applyPauseToday(policy: NotificationPolicy): NotificationPolicy {
  return { ...policy, pausedToday: true };
}

export function applyResume(policy: NotificationPolicy, at: number): NotificationPolicy {
  return {
    ...policy,
    pausedToday: false,
    pausedUntil: 0,
    consecutiveIgnore: 0,
    nextAt: at + FIRST_PUSH_DELAY_MS
  };
}
