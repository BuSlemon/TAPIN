/* 结算纯函数测试（阶段 3 从 js/store.js 提取）。 */

import { describe, expect, it } from 'vitest';
import { compute } from '../scoring';
import { buildSettlementCore, finalScoreForExtra, settlementBonus, summarizeSession } from './index';

const BASE = {
  kind: 'formal',
  startAt: 1000,
  finishedAt: 61_000,
  maxCombo: 2,
  correctCount: 2,
  wrongCount: 1,
  skipCount: 1,
  hintCount: 0
};

const ITEMS = [
  { submitted: true, correct: true },
  { submitted: true, correct: true },
  { submitted: true, correct: false },
  { submitted: true, skipped: true },
  { submitted: false }
];

describe('summarizeSession', () => {
  it('统计提交 / 答对 / 完成度 / 用时', () => {
    const summary = summarizeSession({ ...BASE, items: ITEMS });
    expect(summary).toMatchObject({
      total: 5,
      answered: 3,
      correct: 2,
      wrong: 1,
      skipped: 1,
      maxCombo: 2,
      completion: 0.8,
      elapsedMs: 60_000,
      fullCombo: false
    });
  });

  it('全对且零提示/跳过为 Full Combo', () => {
    const summary = summarizeSession({
      ...BASE,
      items: [
        { submitted: true, correct: true },
        { submitted: true, correct: true }
      ],
      correctCount: 2,
      wrongCount: 0,
      skipCount: 0
    });
    expect(summary.fullCombo).toBe(true);
    expect(summary.completion).toBe(1);
  });
});

describe('结算经验与 EXTRA', () => {
  it('经验 = 正式分 ×1.2 四舍五入 + Full Combo 50', () => {
    expect(settlementBonus(100, true)).toBe(170);
    expect(settlementBonus(97.5, true)).toBe(167);
    expect(settlementBonus(60, false)).toBe(72);
  });

  it('EXTRA 答对 +1 且上限 101，重新评级', () => {
    expect(finalScoreForExtra(100, true)).toEqual({ score: 101, grade: 'SSS+', bonus: 1 });
    expect(finalScoreForExtra(100, false)).toEqual({ score: 100, grade: 'SSS', bonus: 0 });
    expect(finalScoreForExtra(101, true)).toEqual({ score: 101, grade: 'SSS+', bonus: 1 });
  });
});

describe('buildSettlementCore', () => {
  it('汇总字段与评级一致，完成度保留两位', () => {
    const session = { ...BASE, items: ITEMS };
    const grade = compute({ items: ITEMS.map((item) => ({ ...item, question: { difficulty: 1 } })) });
    const core = buildSettlementCore(session, grade);
    expect(core).toMatchObject({
      formalCompletion: 80,
      formalScore: 50,
      formalGrade: 'D',
      correctCount: 2,
      totalCount: 5,
      wrongCount: 1,
      skipped: 1,
      fullCombo: false
    });
  });
});
