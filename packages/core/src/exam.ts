/* JLPT 专项的纯函数规则：练习判分与结果汇总。 */

export const EXAM_LEVELS = ['N1', 'N2', 'N3', 'N4', 'N5'] as const;

export function examLevelLabel(level?: string): string {
  if (!level || level === 'ALL') return '全等级';
  return level;
}

export function judgePracticeAnswer(
  question: { answerId: string },
  choiceId: string
): boolean {
  if (!choiceId) return false;
  return question.answerId === choiceId;
}

export function summarizePractice(results: boolean[]): {
  total: number;
  correct: number;
  wrong: number;
  accuracy: number;
} {
  const total = results.length;
  const correct = results.filter(Boolean).length;
  return {
    total,
    correct,
    wrong: total - correct,
    accuracy: total === 0 ? 0 : Math.round((correct / total) * 100)
  };
}
