/* progress 表访问。 */

import type { TapinDatabase } from './database';
import type { ProgressRecord } from './schema';

export async function getProgress(
  db: TapinDatabase,
  wordId: string
): Promise<ProgressRecord | null> {
  return (await db.progress.get(wordId)) ?? null;
}

export async function listProgress(
  db: TapinDatabase,
  lang: string
): Promise<ProgressRecord[]> {
  return db.progress.where('lang').equals(lang).toArray();
}

export async function listDueProgress(
  db: TapinDatabase,
  lang: string,
  now = Date.now()
): Promise<ProgressRecord[]> {
  const rows = await db.progress.where('lang').equals(lang).toArray();
  return rows
    .filter((row) => row.state !== 'new' && !row.hidden && (!row.dueAt || row.dueAt <= now))
    .sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
}

export async function listWeakProgress(
  db: TapinDatabase,
  lang: string,
  threshold = 65
): Promise<ProgressRecord[]> {
  const rows = await listProgress(db, lang);
  return rows
    .filter(
      (row) => !row.hidden && row.formalAttempts > 0 && (row.leech === true || row.mastery < threshold)
    )
    .sort((a, b) => Number(b.leech === true) - Number(a.leech === true) || a.mastery - b.mastery);
}

export async function listWrongProgress(db: TapinDatabase, lang: string): Promise<ProgressRecord[]> {
  const rows = await listProgress(db, lang);
  return rows
    .filter((row) => !row.hidden && row.formalWrong > 0)
    .sort((a, b) => b.formalWrong - a.formalWrong || a.mastery - b.mastery);
}

export async function listStarredProgress(
  db: TapinDatabase,
  lang: string
): Promise<ProgressRecord[]> {
  const rows = await listProgress(db, lang);
  return rows
    .filter((row) => !row.hidden && row.starred)
    .sort((a, b) => (a.dueAt || 0) - (b.dueAt || 0));
}

export async function countLearned(db: TapinDatabase, lang: string): Promise<number> {
  return db.progress
    .where('lang')
    .equals(lang)
    .filter((row) => !row.hidden && row.state !== 'new')
    .count();
}
