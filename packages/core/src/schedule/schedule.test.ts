/* 调度编排测试：复习排序与通知候选（TD-10 单一权重口径）。 */

import { describe, expect, it } from 'vitest';
import { DAY_MS } from '../srs';
import { buildNotificationCandidates, rankForReview } from './index';

const NOW = 0;

describe('rankForReview', () => {
  it('按权重降序，权重相同保持原顺序', () => {
    const rows = [
      { wordId: 'a', mastery: 100, formalAttempts: 10, dueAt: DAY_MS },
      { wordId: 'b', mastery: 0, formalAttempts: 0, dueAt: 0 },
      { wordId: 'c', mastery: 0, formalAttempts: 0, dueAt: 0 }
    ];
    expect(rankForReview(rows, NOW).map((row) => row.wordId)).toEqual(['b', 'c', 'a']);
  });

  it('支持自定义权重（如词条缺失记 0）', () => {
    const rows = [
      { wordId: 'missing', mastery: 0 },
      { wordId: 'ok', mastery: 0 }
    ];
    const ranked = rankForReview(rows, NOW, (row) => (row.wordId === 'missing' ? 0 : 100));
    expect(ranked.map((row) => row.wordId)).toEqual(['ok', 'missing']);
  });
});

describe('buildNotificationCandidates', () => {
  const words: Record<string, { id: string }> = {
    a: { id: 'a' },
    b: { id: 'b' },
    c: { id: 'c' },
    d: { id: 'd' },
    n1: { id: 'n1' },
    n2: { id: 'n2' }
  };
  const wordOf = (id: string) => words[id] || null;

  it('高风险已学 → 新词 → 其余已学，去重并限量', () => {
    const learned = [
      { wordId: 'a', state: 'mastered', mastery: 100, formalAttempts: 10, dueAt: DAY_MS },
      { wordId: 'b', state: 'learning', mastery: 0, formalAttempts: 0, dueAt: 0 },
      { wordId: 'hidden', state: 'learning', mastery: 0, hidden: true },
      { wordId: 'unknown', state: 'learning' }
    ];
    const candidates = buildNotificationCandidates({
      learned,
      newWords: [words.n1, words.n2],
      wordOf,
      now: NOW
    });
    expect(candidates.map((word) => word.id)).toEqual(['b', 'a', 'n1', 'n2']);
  });

  it('遵守风险 / 新词 / 总量上限', () => {
    const learned = [
      { wordId: 'a', state: 'learning', mastery: 0, dueAt: 0 },
      { wordId: 'b', state: 'learning', mastery: 0, dueAt: 0 },
      { wordId: 'c', state: 'learning', mastery: 0, dueAt: 0 },
      { wordId: 'd', state: 'learning', mastery: 0, dueAt: 0 }
    ];
    const candidates = buildNotificationCandidates({
      learned,
      newWords: [words.n1, words.n2],
      wordOf,
      now: NOW,
      riskLimit: 1,
      newLimit: 1,
      totalLimit: 3
    });
    expect(candidates.map((word) => word.id)).toEqual(['a', 'n1', 'b']);
  });
});
