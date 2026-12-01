/* state 表访问：低频复合状态的唯一读写入口。 */

import type { TapinDatabase } from './database';
import type { Lang } from './schema';

export const STATE_KEYS = {
  activeLang: 'activeLang',
  settings: 'settings',
  plans: 'plans',
  queues: 'queues',
  reviewCfg: 'reviewCfg',
  exp: 'exp',
  streak: 'streak',
  achievements: 'achievements',
  expLog: 'expLog',
  interest: 'interest',
  prefs: 'prefs',
  dailyMood: 'dailyMood',
  freeStats: 'freeStats',
  recLog: 'recLog',
  grammar: 'grammar',
  notifCurrent: 'notifCurrent',
  notifHistory: 'notifHistory',
  notifStats: 'notifStats',
  reminders: 'reminders',
  customDicts: 'customDicts',
  meta: 'meta',
  kb: 'kb',
  createdAt: 'createdAt',
  schemaVersion: 'schemaVersion'
} as const;

export async function getState<T>(db: TapinDatabase, key: string): Promise<T | null> {
  const row = await db.state.get(key);
  return row ? (row.value as T) : null;
}

export async function setState(db: TapinDatabase, key: string, value: unknown): Promise<void> {
  await db.state.put({ key, value, updatedAt: Date.now() });
}

export async function getActiveLang(db: TapinDatabase): Promise<Lang> {
  const value = await getState<string>(db, STATE_KEYS.activeLang);
  return value === 'en' ? 'en' : 'ja';
}

export async function setActiveLang(db: TapinDatabase, lang: Lang): Promise<void> {
  await setState(db, STATE_KEYS.activeLang, lang);
}

export interface PlanRecord {
  lang: string;
  dictId: string;
  dailyNew?: number;
  dailyReview?: number;
  order?: string;
  startDate?: string;
  endDate?: string;
  weekdays?: number[];
  updatedAt?: number;
  [key: string]: unknown;
}

export async function getPlan(db: TapinDatabase, lang: Lang): Promise<PlanRecord | null> {
  const plans = await getState<Record<string, PlanRecord>>(db, STATE_KEYS.plans);
  return plans?.[lang] ?? null;
}
