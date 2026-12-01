/* 段位映射测试：边界、进度与最高段位。 */

import { describe, expect, it } from 'vitest';
import { RANKS, rankFor } from './rank';

describe('rankFor', () => {
  it('从 0 经验开始为见习', () => {
    expect(rankFor(0)).toEqual({ name: '见习', color: 'dim', exp: 0, nextAt: 200, pct: 0 });
  });

  it('在段位边界切换到下一档', () => {
    expect(rankFor(199).name).toBe('见习');
    expect(rankFor(200).name).toBe('初心者');
    expect(rankFor(600).name).toBe('进阶');
    expect(rankFor(9000).name).toBe('师匠');
  });

  it('段位内进度按经验跨度线性归一', () => {
    expect(rankFor(400).pct).toBeCloseTo(0.5, 6);
    expect(rankFor(1000).pct).toBeCloseTo((1000 - 600) / 800, 6);
  });

  it('最高段位没有下一档，进度恒为 1', () => {
    const top = rankFor(12000);
    expect(top.nextAt).toBeNull();
    expect(top.pct).toBe(1);
  });

  it('异常经验按 0 处理', () => {
    expect(rankFor(-50).name).toBe('见习');
    expect(rankFor(Number.NaN).exp).toBe(0);
  });

  it('段位表保持七档且经验递增', () => {
    expect(RANKS).toHaveLength(7);
    for (let index = 1; index < RANKS.length; index += 1) {
      expect(RANKS[index].min).toBeGreaterThan(RANKS[index - 1].min);
    }
  });
});
