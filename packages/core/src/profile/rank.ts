/* 段位（经验等级）：从 js/store.js 的 RANKS 原样迁入，作为唯一权威实现。
 * 页面只展示 rankFor 的结果，不得自行维护段位表或重复计算进度。
 */

export type RankColor = 'dim' | 'cyan' | 'violet' | 'pink';

export interface RankBand {
  readonly min: number;
  readonly name: string;
  readonly color: RankColor;
}

export const RANKS: readonly RankBand[] = Object.freeze([
  { min: 0, name: '见习', color: 'dim' },
  { min: 200, name: '初心者', color: 'cyan' },
  { min: 600, name: '进阶', color: 'violet' },
  { min: 1400, name: '熟练', color: 'pink' },
  { min: 2800, name: '能手', color: 'violet' },
  { min: 5200, name: '达人', color: 'pink' },
  { min: 9000, name: '师匠', color: 'cyan' }
] as RankBand[]);

export interface RankState {
  name: string;
  color: RankColor;
  exp: number;
  nextAt: number | null;
  /** 当前段位内的进度，0–1；最高段位固定为 1。 */
  pct: number;
}

/** 经验值 → 段位；负数按 0 处理。 */
export function rankFor(exp: number): RankState {
  const safe = Number.isFinite(exp) ? Math.max(0, Math.round(exp)) : 0;
  let band: RankBand = RANKS[0];
  let next: RankBand | null = null;
  for (let index = 0; index < RANKS.length; index += 1) {
    if (safe >= RANKS[index].min) {
      band = RANKS[index];
      next = RANKS[index + 1] ?? null;
    }
  }
  const span = next ? next.min - band.min : 1;
  const into = next ? safe - band.min : 1;
  return {
    name: band.name,
    color: band.color,
    exp: safe,
    nextAt: next ? next.min : null,
    pct: next ? Math.min(1, Math.max(0, into / span)) : 1
  };
}
