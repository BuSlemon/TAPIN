/* 评分与评级（阶段 3 从 js/grade.js 原样迁入，唯一权威实现）。
 * 正式成绩 = 加权正确率；提示使用会降低该题得分，跳过按 0 计。
 * 13 档阈值与提示系数为已确认产品规则，任何页面不得自行计算或修改。
 */

export type GradeTone = 'rainbow' | 'gold' | 'cyan' | 'violet' | 'blue' | 'dim';

export interface GradeBand {
  readonly grade: string;
  readonly min: number;
  readonly tone: GradeTone;
  readonly note: string;
}

export const THRESHOLDS: readonly GradeBand[] = Object.freeze([
  { grade: 'SSS+', min: 101, tone: 'rainbow', note: 'EXTRA STAGE 突破' },
  { grade: 'SSS', min: 100, tone: 'gold', note: '完美掌握' },
  { grade: 'SS', min: 99, tone: 'gold', note: '极其稳定' },
  { grade: 'S+', min: 98, tone: 'cyan', note: '高度稳定' },
  { grade: 'S', min: 97, tone: 'cyan', note: '稳定掌握' },
  { grade: 'S-', min: 95, tone: 'cyan', note: '接近稳定' },
  { grade: 'A+', min: 92, tone: 'violet', note: '掌握良好' },
  { grade: 'A', min: 88, tone: 'violet', note: '基本掌握' },
  { grade: 'A-', min: 84, tone: 'violet', note: '掌握一般' },
  { grade: 'B+', min: 78, tone: 'blue', note: '仍有薄弱' },
  { grade: 'B', min: 70, tone: 'blue', note: '需要复习' },
  { grade: 'C', min: 60, tone: 'dim', note: '基础不稳' },
  { grade: 'D', min: 0, tone: 'dim', note: '重新学习' }
] as GradeBand[]);

export const HINT_FACTOR = 0.6;

export interface ScoringItem {
  wordId?: string;
  submitted: boolean;
  skipped?: boolean;
  correct?: boolean | null;
  hintUsed?: boolean;
  question?: { type?: string; difficulty?: number } | null;
}

export interface ScoringSession {
  kind?: string;
  items: ScoringItem[];
  wrongCount?: number;
  skipCount?: number;
  hintCount?: number;
}

export interface GradeBreakdownItem {
  wordId: string | undefined;
  type: string;
  weight: number;
  factor: number;
  score: number;
}

export interface GradeResult {
  score: number;
  grade: string;
  earned: number;
  total: number;
  breakdown: GradeBreakdownItem[];
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function gradeFor(score: number): string {
  for (const band of THRESHOLDS) {
    if (score >= band.min) return band.grade;
  }
  return 'D';
}

export function bandFor(grade: string): GradeBand | null {
  const band = THRESHOLDS.find((item) => item.grade === grade);
  return band || null;
}

export function toneFor(grade: string): GradeTone {
  return bandFor(grade)?.tone || 'dim';
}

export function compute(session: ScoringSession): GradeResult {
  const items = session.items.filter((item) => item.submitted);
  if (!items.length) return { score: 0, grade: 'D', earned: 0, total: 0, breakdown: [] };

  let earned = 0;
  let total = 0;
  const breakdown: GradeBreakdownItem[] = [];
  items.forEach((item) => {
    const weight = (item.question && item.question.difficulty) || 1;
    let factor = 0;
    if (item.skipped) factor = 0;
    else if (item.correct) factor = item.hintUsed ? HINT_FACTOR : 1;
    const got = weight * factor;
    earned += got;
    total += weight;
    breakdown.push({
      wordId: item.wordId,
      type: item.question ? item.question.type || 'unknown' : 'unknown',
      weight,
      factor,
      score: round2(weight ? (got / weight) * 100 : 0)
    });
  });
  const score = total ? round2((earned / total) * 100) : 0;
  return { score, grade: gradeFor(score), earned: round2(earned), total: round2(total), breakdown };
}

export interface ExtraEligibilityOptions {
  extraStageEnabled?: boolean;
  /** 当日新词目标是否已达成；显式 false 时不开追加题，未传时保持旧契约行为。 */
  dailyGoalReached?: boolean;
}

/** EXTRA STAGE 资格：非复习会话、全题已提交、零错/零跳过/零提示、正式分 ≥ 100。 */
export function extraEligible(
  session: ScoringSession,
  result: GradeResult,
  options: ExtraEligibilityOptions = {}
): boolean {
  if (session.kind === 'review') return false;
  if (options.extraStageEnabled === false) return false;
  if (options.dailyGoalReached === false) return false;
  const allSubmitted = session.items.length > 0 && session.items.every((item) => item.submitted);
  const noWrong =
    (session.wrongCount || 0) === 0 && (session.skipCount || 0) === 0 && (session.hintCount || 0) === 0;
  return allSubmitted && noWrong && result.score >= 100;
}

/* ---------------- EXTRA STAGE 选词（D-01） ---------------- */

export interface ExtraPickWord {
  id: string;
  level?: string;
  hidden?: boolean;
}

export interface ExtraPickInput {
  words: ExtraPickWord[];
  usedWordIds: string[];
  levelOrder: string[];
  /** 本轮第一题所属等级；用于优先选择更高等级的追加词。 */
  baseLevel?: string | null;
}

export interface ExtraPickResult {
  id: string;
  difficulty: string;
  levelIndex: number;
}

/**
 * 从词池中为 EXTRA STAGE 选一个未出现、未隐藏的单词。
 * 规则（与旧 grade.js 一致并显式化）：
 * 1. 优先选择等级高于本轮起始词、且等级可识别的词；
 * 2. 没有候选时退回全部未出现、未隐藏的词；
 * 3. 候选按等级从高到低取第一个；同等级保持词池原顺序（确定性）。
 * 等级表为空时等同于旧运行时未注入 LEVEL_ORDER 的行为：取词池中第一个可用词。
 */
export function pickExtraWord(input: ExtraPickInput): ExtraPickResult | null {
  const order = Array.isArray(input.levelOrder) ? input.levelOrder : [];
  const levelOf = (word: ExtraPickWord): number => {
    if (!word.level) return -1;
    return order.indexOf(word.level);
  };
  const used = new Set(input.usedWordIds ?? []);
  const baseLevel = input.baseLevel ? levelOf({ id: '', level: input.baseLevel }) : -1;

  let candidates = (input.words ?? []).filter((word) => {
    if (!word || !word.id || word.hidden || used.has(word.id)) return false;
    const level = levelOf(word);
    return level > baseLevel && level >= 0;
  });
  if (!candidates.length) {
    candidates = (input.words ?? []).filter(
      (word) => word && word.id && !word.hidden && !used.has(word.id)
    );
  }
  if (!candidates.length) return null;

  let best = candidates[0];
  let bestLevel = levelOf(best);
  for (const word of candidates) {
    const level = levelOf(word);
    if (level > bestLevel) {
      best = word;
      bestLevel = level;
    }
  }
  return {
    id: best.id,
    difficulty: best.level ?? '',
    levelIndex: bestLevel
  };
}
