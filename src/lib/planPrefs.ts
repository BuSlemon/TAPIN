export type PlanOrder = 'sequential' | 'random';
export type Wordbook = 'all' | 'N5' | 'N4' | 'N3' | 'N2' | 'N1' | 'en' | 'custom';

export type PlanPrefs = { wordbook: Wordbook; order: PlanOrder };

const KEY = 'tapin.plan.prefs.v1';

export const DEFAULT_PREFS: PlanPrefs = { wordbook: 'all', order: 'sequential' };

export const WORDBOOK_LABELS: { value: Wordbook; label: string }[] = [
  { value: 'all', label: '综合词库' },
  { value: 'N5', label: 'JLPT N5' },
  { value: 'N4', label: 'JLPT N4' },
  { value: 'N3', label: 'JLPT N3' },
  { value: 'N2', label: 'JLPT N2' },
  { value: 'N1', label: 'JLPT N1' },
  { value: 'en', label: '英语词库' },
  { value: 'custom', label: '自定义词库' },
];

export function loadPlanPrefs(): PlanPrefs {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PlanPrefs>;
    return {
      wordbook: parsed.wordbook ?? 'all',
      order: parsed.order === 'random' ? 'random' : 'sequential',
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePlanPrefs(prefs: PlanPrefs): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* 本地存储不可用时忽略 */
  }
}
