/* sessions / settlements / events 表访问。 */

import type { TapinDatabase } from './database';
import type { EventRecord, SessionRecord, SettlementRecord } from './schema';

export async function getSession(
  db: TapinDatabase,
  id: string
): Promise<SessionRecord | null> {
  return (await db.sessions.get(id)) ?? null;
}

export async function putSession(db: TapinDatabase, session: SessionRecord): Promise<void> {
  await db.sessions.put(session);
}

export async function findActiveSession(
  db: TapinDatabase,
  lang: string
): Promise<SessionRecord | null> {
  const rows = await db.sessions
    .where('lang')
    .equals(lang)
    .filter((session) => session.finishedAt === null)
    .toArray();
  return rows.sort((a, b) => b.startAt - a.startAt)[0] ?? null;
}

export async function getSettlement(
  db: TapinDatabase,
  id: string
): Promise<SettlementRecord | null> {
  return (await db.settlements.get(id)) ?? null;
}

export async function putSettlement(
  db: TapinDatabase,
  settlement: SettlementRecord
): Promise<void> {
  await db.settlements.put(settlement);
}

export async function recentSettlements(
  db: TapinDatabase,
  lang: string,
  limit = 12
): Promise<SettlementRecord[]> {
  const rows = await db.settlements.where('lang').equals(lang).toArray();
  return rows.sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
}

export async function appendEvent(db: TapinDatabase, event: EventRecord): Promise<void> {
  await db.events.put(event);
}

export async function recentEvents(
  db: TapinDatabase,
  wordId: string,
  limit = 20
): Promise<EventRecord[]> {
  const rows = await db.events.where('wordId').equals(wordId).toArray();
  return rows.sort((a, b) => b.at - a.at).slice(0, limit);
}
