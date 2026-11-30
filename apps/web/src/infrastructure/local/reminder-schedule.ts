/* 日程提醒的时间计算（纯函数）。
 * 统一处理 daily / weekly / once、提前提醒与去重窗口；
 * Web 前台调度与原生下发都以此结果为准，避免两端各自推导时间。
 */

import type { ReminderRule } from '../../application/contracts/reminder';

/** 错过超过该窗口的提醒不再补弹，只推进生命周期，避免打开应用时连续轰炸。 */
export const REMINDER_GRACE_MS = 6 * 60 * 60 * 1000;

type TimeRule = Pick<ReminderRule, 'repeat' | 'hour' | 'minute' | 'weekdays' | 'date' | 'advanceMin'>;

function atClock(day: Date, hour: number, minute: number): number {
  const next = new Date(day);
  next.setHours(hour, minute, 0, 0);
  return next.getTime();
}

function validClock(hour: number, minute: number): { hour: number; minute: number } {
  const h = Math.max(0, Math.min(23, Math.floor(hour)));
  const m = Math.max(0, Math.min(59, Math.floor(minute)));
  return { hour: h, minute: m };
}

/** 严格晚于 from 的下一次「计划时刻」；无法计算（once 已过期）返回 0。 */
export function nextTriggerAt(rule: TimeRule, from: number): number {
  const { hour, minute } = validClock(rule.hour, rule.minute);
  const advance = Math.max(0, rule.advanceMin || 0) * 60_000;
  const threshold = from + advance;

  if (rule.repeat === 'once') {
    if (!rule.date) return 0;
    const [y, mo, d] = rule.date.split('-').map(Number);
    if (!y || !mo || !d) return 0;
    const base = new Date(y, mo - 1, d, hour, minute, 0, 0).getTime();
    return base > threshold ? base - advance : 0;
  }

  const cursor = new Date(threshold);
  cursor.setHours(0, 0, 0, 0);
  const days = rule.repeat === 'weekly' ? 8 : 2;
  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(cursor);
    day.setDate(cursor.getDate() + offset);
    if (rule.repeat === 'weekly' && !rule.weekdays.includes(day.getDay())) continue;
    const base = atClock(day, hour, minute);
    if (base > threshold) return base - advance;
  }
  return 0;
}

/** 截至 now 最近一次已到点的计划时刻；没有则返回 0。 */
export function latestTriggerAt(rule: TimeRule, now: number): number {
  const advance = Math.max(0, rule.advanceMin || 0) * 60_000;
  const base = now + advance;
  if (rule.repeat === 'once') {
    if (!rule.date) return 0;
    const [y, mo, d] = rule.date.split('-').map(Number);
    if (!y || !mo || !d) return 0;
    const at = new Date(y, mo - 1, d, rule.hour, rule.minute, 0, 0).getTime() - advance;
    return at <= now ? at : 0;
  }
  const cursor = new Date(base);
  const days = rule.repeat === 'weekly' ? 8 : 2;
  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(cursor);
    day.setDate(cursor.getDate() - offset);
    if (rule.repeat === 'weekly' && !rule.weekdays.includes(day.getDay())) continue;
    const at = atClock(day, rule.hour, rule.minute) - advance;
    if (at <= now) return at;
  }
  return 0;
}

/**
 * 判断 now 时刻是否有需要投递的提醒。
 * 返回本次应记录的触发时刻；已触发过、未启用或已超出补弹窗口时返回 0。
 */
export function dueTriggerAt(rule: ReminderRule, now: number): number {
  if (!rule.enabled || rule.status !== 'scheduled') return 0;
  if (rule.repeat === 'once' && rule.lastTriggeredAt > 0) return 0;
  const latest = latestTriggerAt(rule, now);
  if (!latest) return 0;
  if (rule.lastTriggeredAt >= latest) return 0;
  if (now - latest > REMINDER_GRACE_MS) return 0;
  return latest;
}

/** 日程 id → 稳定的原生通知 / 闹钟 id（32 位正整数）。 */
export function notificationIdOf(scheduleId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < scheduleId.length; i += 1) {
    hash ^= scheduleId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash % 2_000_000_000) + 1;
}
