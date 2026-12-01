/* 掌握度 / 状态 / 经验规则测试（从旧 Store.recordAnswer 提取后的唯一实现）。 */

import { describe, expect, it } from 'vitest';
import {
  applyAnswer,
  createProgress,
  expForAnswer,
  type AnswerFacts,
  type ProgressState
} from './progress-policy';

const NOW = 1_700_000_000_000;
const NEXT_DUE = NOW + 86_400_000;

function facts(overrides: Partial<AnswerFacts> = {}): AnswerFacts {
  return {
    kind: 'new',
    type: 'meaning',
    correct: true,
    skipped: false,
    hintUsed: false,
    timeMs: 1200,
    now: NOW,
    ...overrides
  };
}

function scheduleSpy(value = NEXT_DUE) {
  const calls: Array<{ progress: ProgressState; word: unknown }> = [];
  const schedule = (progress: ProgressState, word: unknown) => {
    calls.push({ progress, word });
    return value;
  };
  return { schedule, calls };
}

describe('expForAnswer', () => {
  it('新词 / 复习 / 提示 / 错误 / 跳过', () => {
    expect(expForAnswer(facts({ kind: 'new' }))).toBe(12);
    expect(expForAnswer(facts({ kind: 'review' }))).toBe(8);
    expect(expForAnswer(facts({ kind: 'new', hintUsed: true }))).toBe(7);
    expect(expForAnswer(facts({ kind: 'review', hintUsed: true }))).toBe(5);
    expect(expForAnswer(facts({ correct: false }))).toBe(3);
    expect(expForAnswer(facts({ skipped: true, correct: false }))).toBe(0);
  });
});

describe('applyAnswer', () => {
  it('新词答对：掌握度 +18、进入 learning、记录调度', () => {
    const progress = createProgress('w1', 'ja');
    const { schedule, calls } = scheduleSpy();
    const word = { id: 'w1' };

    const delta = applyAnswer(progress, facts(), word, schedule);

    expect(delta).toEqual({
      before: 0,
      after: 18,
      dueAt: NEXT_DUE,
      state: 'learning',
      expGained: 12
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].word).toBe(word);
    expect(progress).toMatchObject({
      formalAttempts: 1,
      formalCorrect: 1,
      formalWrong: 0,
      streak: 1,
      lastStudiedAt: NOW,
      lastReviewedAt: 0,
      firstLearnedAt: NOW,
      state: 'learning',
      dueAt: NEXT_DUE,
      avgMs: 1200
    });
  });

  it('复习答对：掌握度 +10，更新 lastReviewedAt', () => {
    const progress = createProgress('w1', 'ja');
    progress.state = 'learning';
    progress.mastery = 50;
    progress.firstLearnedAt = NOW - 1000;
    const { schedule } = scheduleSpy();

    const delta = applyAnswer(progress, facts({ kind: 'review' }), null, schedule);

    expect(delta.after).toBe(60);
    expect(delta.expGained).toBe(8);
    expect(progress.lastReviewedAt).toBe(NOW);
    expect(progress.firstLearnedAt).toBe(NOW - 1000);
  });

  it('使用提示答对：掌握度 +4，经验按 60% 计算', () => {
    const progress = createProgress('w1', 'ja');
    progress.state = 'learning';
    progress.mastery = 20;
    const { schedule } = scheduleSpy();

    const delta = applyAnswer(progress, facts({ hintUsed: true }), null, schedule);

    expect(delta.after).toBe(24);
    expect(delta.expGained).toBe(7);
    expect(progress.formalCorrect).toBe(1);
  });

  it('答错：掌握度 -8、连击清零、记录错题类型', () => {
    const progress = createProgress('w1', 'ja');
    progress.state = 'learning';
    progress.mastery = 40;
    progress.streak = 3;
    const { schedule } = scheduleSpy();

    const delta = applyAnswer(
      progress,
      facts({ correct: false, type: 'cloze' }),
      null,
      schedule
    );

    expect(delta.after).toBe(32);
    expect(delta.expGained).toBe(3);
    expect(progress.streak).toBe(0);
    expect(progress.formalWrong).toBe(1);
    expect(progress.wrongTypes).toEqual({ cloze: 1 });
  });

  it('跳过：不计对错、不加掌握度，但仍保留接触记录并调度', () => {
    const progress = createProgress('w1', 'ja');
    progress.state = 'learning';
    progress.mastery = 30;
    progress.streak = 2;
    const { schedule, calls } = scheduleSpy();

    const delta = applyAnswer(
      progress,
      facts({ skipped: true, correct: false }),
      null,
      schedule
    );

    expect(delta.after).toBe(30);
    expect(delta.expGained).toBe(0);
    expect(progress.mastery).toBe(30);
    expect(progress.streak).toBe(2);
    expect(progress.formalCorrect).toBe(0);
    expect(progress.formalWrong).toBe(0);
    expect(progress.formalAttempts).toBe(1);
    expect(progress.lastStudiedAt).toBe(NOW);
    expect(progress.dueAt).toBe(NEXT_DUE);
    expect(calls).toHaveLength(1);
  });

  it('新词跳过不会进入 learning', () => {
    const progress = createProgress('w1', 'ja');
    const { schedule } = scheduleSpy();

    applyAnswer(progress, facts({ skipped: true, correct: false }), null, schedule);

    expect(progress.state).toBe('new');
    expect(progress.firstLearnedAt).toBe(0);
  });

  it('掌握度上限 100、下限 0', () => {
    const high = createProgress('w1', 'ja');
    high.state = 'learning';
    high.mastery = 95;
    const { schedule } = scheduleSpy();
    applyAnswer(high, facts({ kind: 'review' }), null, schedule);
    expect(high.mastery).toBe(100);

    const low = createProgress('w2', 'ja');
    low.state = 'learning';
    low.mastery = 3;
    applyAnswer(low, facts({ correct: false }), null, schedule);
    expect(low.mastery).toBe(0);
  });

  it('掌握度 ≥85 且连续答对 ≥2 时进入 mastered', () => {
    const progress = createProgress('w1', 'ja');
    progress.state = 'learning';
    progress.mastery = 80;
    progress.streak = 1;
    const { schedule } = scheduleSpy();

    const delta = applyAnswer(progress, facts({ kind: 'review' }), null, schedule);

    expect(delta.state).toBe('mastered');
    expect(progress.mastery).toBe(90);
    expect(progress.streak).toBe(2);
  });

  it('hidden 词条不再更新任何字段，也不触发调度', () => {
    const progress = createProgress('w1', 'ja');
    progress.hidden = true;
    progress.mastery = 30;
    progress.dueAt = 123;
    const { schedule, calls } = scheduleSpy();

    const delta = applyAnswer(progress, facts(), null, schedule);

    expect(calls).toHaveLength(0);
    expect(delta.after).toBe(30);
    expect(progress.mastery).toBe(30);
    expect(progress.dueAt).toBe(123);
    expect(progress.formalAttempts).toBe(1);
  });

  it('平均用时按 0.8 / 0.2 指数平滑', () => {
    const progress = createProgress('w1', 'ja');
    progress.avgMs = 1000;
    const { schedule } = scheduleSpy();

    applyAnswer(progress, facts({ timeMs: 2000 }), null, schedule);

    expect(progress.avgMs).toBe(1200);
  });

  it('连续答错 4 次触发 leech：降低掌握度、回到 learning、记录标记时间', () => {
    const progress = createProgress('w1', 'ja');
    progress.state = 'mastered';
    progress.mastery = 90;
    progress.streak = 2;
    const { schedule } = scheduleSpy();

    for (let i = 0; i < 4; i += 1) {
      applyAnswer(progress, facts({ kind: 'review', correct: false }), null, schedule);
    }

    expect(progress.leech).toBe(true);
    expect(progress.leechAt).toBe(NOW);
    expect(progress.wrongStreak).toBe(4);
    expect(progress.mastery).toBeLessThanOrEqual(45);
    expect(progress.state).toBe('learning');
  });

  it('累计正式错误 8 次同样触发 leech', () => {
    const progress = createProgress('w1', 'ja');
    progress.state = 'learning';
    progress.mastery = 60;
    progress.formalWrong = 7;
    const { schedule } = scheduleSpy();

    applyAnswer(progress, facts({ kind: 'review', correct: false }), null, schedule);

    expect(progress.formalWrong).toBe(8);
    expect(progress.leech).toBe(true);
  });

  it('leech 后连续答对 3 次解除标记', () => {
    const progress = createProgress('w1', 'ja');
    progress.state = 'learning';
    progress.mastery = 40;
    progress.leech = true;
    progress.wrongStreak = 1;
    const { schedule } = scheduleSpy();

    applyAnswer(progress, facts({ kind: 'review' }), null, schedule);
    applyAnswer(progress, facts({ kind: 'review' }), null, schedule);
    expect(progress.leech).toBe(true);

    applyAnswer(progress, facts({ kind: 'review' }), null, schedule);
    expect(progress.leech).toBe(false);
    expect(progress.streak).toBe(3);
  });
});
