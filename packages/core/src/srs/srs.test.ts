/* SRS 调度阶梯与权重测试（阶段 3 契约）。 */

import { describe, expect, it } from 'vitest';
import { DAY_MS, dueCount, reviewWeight, schedule } from './index';

const NOW = 1_700_000_000_000;

describe('schedule', () => {
  it('掌握度阶梯 1 / 2 / 4 / 7 / 14 天', () => {
    const cases: Array<[number, number]> = [
      [0, 1],
      [24.9, 1],
      [25, 2],
      [44.9, 2],
      [45, 4],
      [64.9, 4],
      [65, 7],
      [81.9, 7],
      [82, 14],
      [100, 14]
    ];
    cases.forEach(([mastery, days]) => {
      const progress = { mastery };
      expect(schedule(progress, NOW)).toBe(NOW + days * DAY_MS);
      expect(progress).toMatchObject({ dueAt: NOW + days * DAY_MS, intervalDays: days });
    });
  });

  it('掌握度 <60 且有正式错误时缩短 1 天，最低 1 天', () => {
    expect((schedule({ mastery: 50, formalWrong: 1 }, NOW) - NOW) / DAY_MS).toBe(3);
    expect((schedule({ mastery: 10, formalWrong: 3 }, NOW) - NOW) / DAY_MS).toBe(1);
  });

  it('连续正确 ≥3 延长 2 天', () => {
    expect((schedule({ mastery: 90, streak: 3 }, NOW) - NOW) / DAY_MS).toBe(16);
    expect((schedule({ mastery: 20, streak: 3 }, NOW) - NOW) / DAY_MS).toBe(3);
  });

  it('leech 强制回到 1 天，不受掌握度与连续正确影响', () => {
    const progress = { mastery: 100, streak: 5, leech: true };
    expect(schedule(progress, NOW)).toBe(NOW + DAY_MS);
    expect(progress).toMatchObject({ dueAt: NOW + DAY_MS, intervalDays: 1 });
  });
});

describe('reviewWeight', () => {
  it('错误、收藏、逾期、生疏提高权重', () => {
    expect(reviewWeight({ mastery: 0, formalAttempts: 0 }, NOW)).toBe(97);
    expect(
      reviewWeight(
        {
          mastery: 40,
          formalAttempts: 5,
          formalWrong: 2,
          starred: true,
          dueAt: NOW - 10 * DAY_MS
        },
        NOW
      )
    ).toBe(153);
  });

  it('leech 词复习权重 +80，优先进入队列', () => {
    const base = { mastery: 80, formalAttempts: 5, dueAt: NOW + DAY_MS };
    expect(reviewWeight({ ...base, leech: true }, NOW) - reviewWeight(base, NOW)).toBe(80);
  });

  it('近期学习 / 推送降权，通知证据低权重参与', () => {
    expect(
      reviewWeight(
        {
          mastery: 50,
          formalAttempts: 5,
          dueAt: NOW + DAY_MS,
          lastStudiedAt: NOW - 0.1 * DAY_MS
        },
        NOW
      )
    ).toBe(-97.5);
    expect(
      reviewWeight(
        { mastery: 100, formalAttempts: 10, dueAt: NOW + DAY_MS, lastNotifAt: NOW - 0.5 * DAY_MS },
        NOW
      )
    ).toBe(-40);
    expect(
      reviewWeight(
        { mastery: 100, formalAttempts: 10, dueAt: NOW + DAY_MS, notifWrong: 5, notifCorrect: 3 },
        NOW
      )
    ).toBe(9);
  });
});

describe('dueCount', () => {
  it('排除 new / hidden / 其他语言，未设置 dueAt 视为到期', () => {
    const rows = [
      { lang: 'ja', state: 'learning', dueAt: NOW - 1 },
      { lang: 'ja', state: 'learning', dueAt: 0 },
      { lang: 'ja', state: 'new', dueAt: NOW - 1 },
      { lang: 'ja', state: 'learning', dueAt: NOW - 1, hidden: true },
      { lang: 'en', state: 'learning', dueAt: NOW - 1 },
      { lang: 'ja', state: 'learning', dueAt: NOW + DAY_MS }
    ];
    expect(dueCount('ja', rows, NOW)).toBe(2);
  });
});
