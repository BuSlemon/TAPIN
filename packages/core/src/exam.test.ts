/* JLPT 专项领域规则测试：等级标签、练习判分与结果汇总。 */

import { describe, expect, it } from 'vitest';
import { EXAM_LEVELS, examLevelLabel, judgePracticeAnswer, summarizePractice } from './exam';

describe('JLPT 专项领域规则', () => {
  it('等级顺序固定为 N1 到 N5，全等级使用统一标签', () => {
    expect(EXAM_LEVELS).toEqual(['N1', 'N2', 'N3', 'N4', 'N5']);
    expect(examLevelLabel()).toBe('全等级');
    expect(examLevelLabel('ALL')).toBe('全等级');
    expect(examLevelLabel('N3')).toBe('N3');
  });

  it('判分只认选项 id，空选择与错选均为错误', () => {
    expect(judgePracticeAnswer({ answerId: 'opt-2' }, 'opt-2')).toBe(true);
    expect(judgePracticeAnswer({ answerId: 'opt-2' }, 'opt-1')).toBe(false);
    expect(judgePracticeAnswer({ answerId: 'opt-2' }, '')).toBe(false);
  });

  it('结果汇总区分正确、错误与百分比，空结果不产生 NaN', () => {
    expect(summarizePractice([true, false, true, true])).toEqual({
      total: 4,
      correct: 3,
      wrong: 1,
      accuracy: 75
    });
    expect(summarizePractice([])).toEqual({ total: 0, correct: 0, wrong: 0, accuracy: 0 });
  });
});
