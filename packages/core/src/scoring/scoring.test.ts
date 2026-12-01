/* 评级与加权正确率测试（阶段 3 契约）。 */

import { describe, expect, it } from 'vitest';
import {
  HINT_FACTOR,
  THRESHOLDS,
  bandFor,
  compute,
  extraEligible,
  gradeFor,
  toneFor
} from './index';

describe('评级阈值', () => {
  it('保持 13 档且区间连续', () => {
    expect(THRESHOLDS).toHaveLength(13);
    expect(THRESHOLDS.map((item) => item.grade)).toEqual([
      'SSS+',
      'SSS',
      'SS',
      'S+',
      'S',
      'S-',
      'A+',
      'A',
      'A-',
      'B+',
      'B',
      'C',
      'D'
    ]);
    expect(THRESHOLDS[0].min).toBe(101);
    expect(THRESHOLDS[THRESHOLDS.length - 1].min).toBe(0);
  });

  it('边界分数取较高档位', () => {
    expect(gradeFor(101)).toBe('SSS+');
    expect(gradeFor(100.99)).toBe('SSS');
    expect(gradeFor(97)).toBe('S');
    expect(gradeFor(94.99)).toBe('A+');
    expect(gradeFor(59.99)).toBe('D');
    expect(toneFor('SSS+')).toBe('rainbow');
    expect(toneFor('不存在')).toBe('dim');
    expect(bandFor('S')?.note).toBe('稳定掌握');
  });
});

describe('compute', () => {
  it('提示答对按 0.6 系数计分', () => {
    const result = compute({
      items: [
        {
          submitted: true,
          correct: true,
          hintUsed: true,
          question: { type: 'meaning', difficulty: 1 }
        }
      ]
    });
    expect(result.score).toBe(60);
    expect(result.grade).toBe('C');
    expect(result.earned).toBe(0.6);
    expect(result.breakdown[0]).toMatchObject({ factor: HINT_FACTOR, weight: 1, score: 60 });
  });

  it('跳过与未作答不计分', () => {
    const result = compute({
      items: [
        { submitted: true, skipped: true, question: { type: 'cloze', difficulty: 1 } },
        { submitted: false, correct: true, question: { type: 'meaning', difficulty: 1 } }
      ]
    });
    expect(result.score).toBe(0);
    expect(result.breakdown).toHaveLength(1);
  });

  it('空会话返回 D 0', () => {
    expect(compute({ items: [] })).toEqual({
      score: 0,
      grade: 'D',
      earned: 0,
      total: 0,
      breakdown: []
    });
  });
});

describe('extraEligible', () => {
  const perfect = {
    kind: 'formal',
    wrongCount: 0,
    skipCount: 0,
    hintCount: 0,
    items: [{ submitted: true, correct: true }]
  };

  it('满分正式会话可进入 EXTRA', () => {
    expect(extraEligible(perfect, { score: 100, grade: 'SSS', earned: 1, total: 1, breakdown: [] })).toBe(true);
  });

  it('复习 / 关闭开关 / 有提示均不可进入', () => {
    const grade = { score: 100, grade: 'SSS', earned: 1, total: 1, breakdown: [] };
    expect(extraEligible({ ...perfect, kind: 'review' }, grade)).toBe(false);
    expect(extraEligible(perfect, grade, { extraStageEnabled: false })).toBe(false);
    expect(extraEligible({ ...perfect, hintCount: 1 }, grade)).toBe(false);
  });
});
