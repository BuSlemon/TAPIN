import { describe, expect, it } from 'vitest';
import {
  applyAnswer,
  applyIgnore,
  applyPauseToday,
  applyPush,
  applyResume,
  applySnooze,
  clampHour,
  clampIntervalMinutes,
  decide,
  effectiveIntervalMinutes,
  ignoreMessage,
  inWindow,
  nextWindowAt,
  pauseReason,
  resumeAtFor,
  type NotificationPolicy
} from './index';

const BASE: NotificationPolicy = {
  enabled: true,
  intervalMin: 60,
  startHour: 9,
  endHour: 22,
  dnd: false,
  pausedToday: false,
  pausedUntil: 0,
  consecutiveIgnore: 0,
  lastPushAt: 0,
  nextAt: 0
};

function at(hour: number, minute = 0, day = 21): number {
  return new Date(2026, 10, day, hour, minute, 0, 0).getTime();
}

describe('notification policy', () => {
  it('限制间隔与小时取值范围', () => {
    expect(clampIntervalMinutes(1)).toBe(5);
    expect(clampIntervalMinutes(999)).toBe(480);
    expect(clampIntervalMinutes('x')).toBe(60);
    expect(clampHour(-2, 9)).toBe(0);
    expect(clampHour(30, 9)).toBe(23);
    expect(clampHour(undefined, 9)).toBe(9);
  });

  it('支持同日与跨午夜时段', () => {
    expect(inWindow(BASE, at(8, 59))).toBe(false);
    expect(inWindow(BASE, at(9, 0))).toBe(true);
    expect(inWindow(BASE, at(21, 59))).toBe(true);
    expect(inWindow(BASE, at(22, 0))).toBe(false);

    const overnight = { ...BASE, startHour: 22, endHour: 6 };
    expect(inWindow(overnight, at(23, 0))).toBe(true);
    expect(inWindow(overnight, at(5, 59))).toBe(true);
    expect(inWindow(overnight, at(12, 0))).toBe(false);
  });

  it('连续忽略按 1x / 2x / 3x 降频', () => {
    expect(effectiveIntervalMinutes({ intervalMin: 30, consecutiveIgnore: 0 })).toBe(30);
    expect(effectiveIntervalMinutes({ intervalMin: 30, consecutiveIgnore: 2 })).toBe(60);
    expect(effectiveIntervalMinutes({ intervalMin: 30, consecutiveIgnore: 4 })).toBe(90);
    expect(effectiveIntervalMinutes({ intervalMin: 30, consecutiveIgnore: 99 })).toBe(90);
  });

  it('暂停原因按关闭、免打扰、今日暂停、稍后、时段依次判定', () => {
    expect(pauseReason({ ...BASE, enabled: false }, at(10))).toBe('off');
    expect(pauseReason({ ...BASE, dnd: true }, at(10))).toBe('dnd');
    expect(pauseReason({ ...BASE, pausedToday: true }, at(10))).toBe('today');
    expect(pauseReason({ ...BASE, pausedUntil: at(11), nextAt: at(11) }, at(10))).toBe('snooze');
    expect(pauseReason(BASE, at(8))).toBe('window');
    expect(pauseReason(BASE, at(10))).toBe('');
  });

  it('调度决策：初始化、等待、推送、暂停、已有待答题', () => {
    const fresh = decide(BASE, at(10), false);
    expect(fresh.action).toBe('initialize');
    expect(fresh.nextAt).toBe(at(10) + 60_000);

    const waiting = decide({ ...BASE, nextAt: at(10, 5) }, at(10), false);
    expect(waiting.action).toBe('wait');
    expect(waiting.nextAt).toBe(at(10, 5));

    const due = decide({ ...BASE, nextAt: at(10) }, at(10, 1), false);
    expect(due.action).toBe('push');
    expect(due.due).toBe(true);

    expect(decide({ ...BASE, dnd: true }, at(10), false).action).toBe('paused');
    expect(decide({ ...BASE, nextAt: at(10) }, at(10), true).action).toBe('pending');
  });

  it('推送后按当前降频档位安排下一次', () => {
    const pushed = applyPush({ ...BASE, intervalMin: 30, consecutiveIgnore: 2 }, at(10));
    expect(pushed.lastPushAt).toBe(at(10));
    expect(pushed.nextAt).toBe(at(10) + 60 * 60_000);
  });

  it('忽略累计达到阈值时降频与自动暂停', () => {
    let policy = { ...BASE };
    for (let index = 0; index < 2; index += 1) policy = applyIgnore(policy);
    expect(policy.consecutiveIgnore).toBe(2);
    expect(policy.pausedToday).toBe(false);
    expect(ignoreMessage(2)).toBeNull();

    policy = applyIgnore(policy);
    expect(ignoreMessage(3)).toContain('频率已自动降低');

    policy = applyIgnore(applyIgnore(policy));
    expect(policy.consecutiveIgnore).toBe(5);
    expect(policy.pausedToday).toBe(true);
    expect(ignoreMessage(5)).toContain('今日通知已自动暂停');
  });

  it('答对后清零忽略计数，稍后与恢复写入真实时间', () => {
    expect(applyAnswer({ ...BASE, consecutiveIgnore: 4 }).consecutiveIgnore).toBe(0);

    const snoozed = applySnooze({ ...BASE, consecutiveIgnore: 1 }, 10, at(10));
    expect(snoozed.consecutiveIgnore).toBe(2);
    expect(snoozed.pausedUntil).toBe(at(10, 10));
    expect(snoozed.nextAt).toBe(at(10, 10));
    expect(resumeAtFor(snoozed, at(10, 1))).toBe(at(10, 10));

    const paused = applyPauseToday(BASE);
    expect(paused.pausedToday).toBe(true);
    const resumed = applyResume(paused, at(10));
    expect(resumed.pausedToday).toBe(false);
    expect(resumed.pausedUntil).toBe(0);
    expect(resumed.consecutiveIgnore).toBe(0);
    expect(resumed.nextAt).toBe(at(10) + 60_000);
  });

  it('时段结束或未开始时给出下一次开始时间', () => {
    expect(nextWindowAt(BASE, at(8))).toBe(at(9));
    const nextDay = nextWindowAt(BASE, at(23));
    expect(new Date(nextDay).getDate()).toBe(22);
    expect(new Date(nextDay).getHours()).toBe(9);
    expect(resumeAtFor(BASE, at(23))).toBe(nextDay);
  });
});
