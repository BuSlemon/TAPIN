/* 统一事件层测试：信封字段、幂等键、与 Outbox 同事务写入。
 * 使用 fake-indexeddb 运行真实 Dexie 事务。
 */

import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { TapinDatabase } from './database';
import { appendEvent, DEVICE_ID_META_KEY, type AppendEventInput } from './events';

let seq = 0;
const opened: TapinDatabase[] = [];

function dbName(): string {
  return `tapin-test-events-${Date.now()}-${seq++}`;
}

async function openDb(): Promise<TapinDatabase> {
  const db = new TapinDatabase(dbName());
  opened.push(db);
  await db.open();
  return db;
}

function input(overrides: Partial<AppendEventInput> = {}): AppendEventInput {
  return {
    id: 'ev-1',
    eventType: 'ANSWER_SUBMITTED',
    sessionId: 's-1',
    wordId: 'w-1',
    lang: 'ja',
    kind: 'new',
    type: 'meaning',
    correct: true,
    skipped: false,
    hintUsed: false,
    timeMs: 900,
    masteryBefore: 0,
    masteryAfter: 10,
    dueAt: 1000,
    at: 123456,
    source: 'app_review',
    idempotencyKey: 'review:s-1:0',
    ...overrides
  };
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
});

describe('appendEvent 统一事件信封', () => {
  it('写入信封字段，并在同一事务写入 Outbox 与 deviceId', async () => {
    const db = await openDb();
    const event = await appendEvent(db, input());

    expect(event).toMatchObject({
      id: 'ev-1',
      eventType: 'ANSWER_SUBMITTED',
      schemaVersion: 1,
      userId: 'local-user',
      occurredAt: 123456,
      at: 123456,
      idempotencyKey: 'review:s-1:0'
    });
    expect(event.deviceId).toBeTruthy();

    const outbox = await db.syncOutbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      eventId: 'ev-1',
      idempotencyKey: 'review:s-1:0',
      type: 'ANSWER_SUBMITTED',
      attempts: 0
    });

    const meta = await db.meta.get(DEVICE_ID_META_KEY);
    expect(meta?.value).toBe(event.deviceId);
  });

  it('同一幂等键重复写入返回既有事件，不重复入队', async () => {
    const db = await openDb();
    const first = await appendEvent(db, input());
    const second = await appendEvent(db, input({ id: 'ev-other', at: 999 }));

    expect(second.id).toBe(first.id);
    expect(await db.events.count()).toBe(1);
    expect(await db.syncOutbox.count()).toBe(1);
  });

  it('不同幂等键分别追加并复用同一 deviceId', async () => {
    const db = await openDb();
    const first = await appendEvent(db, input());
    const second = await appendEvent(
      db,
      input({ id: 'ev-2', idempotencyKey: 'review:s-1:1', wordId: 'w-2' })
    );

    expect(second.id).toBe('ev-2');
    expect(second.deviceId).toBe(first.deviceId);
    expect(await db.events.count()).toBe(2);
    expect(await db.syncOutbox.count()).toBe(2);
  });

  it('缺少幂等键时拒绝写入', async () => {
    const db = await openDb();
    await expect(appendEvent(db, input({ idempotencyKey: '' }))).rejects.toThrow('idempotencyKey');
    expect(await db.events.count()).toBe(0);
  });

  it('可在业务事务内嵌套写入', async () => {
    const db = await openDb();
    await db.transaction(
      'rw',
      [db.progress, db.events, db.syncOutbox, db.meta],
      async () => {
        await db.progress.put({ wordId: 'w-1', lang: 'ja', state: 'new', mastery: 0 } as never);
        await appendEvent(db, input());
      }
    );

    expect(await db.progress.count()).toBe(1);
    expect(await db.events.count()).toBe(1);
    expect(await db.syncOutbox.count()).toBe(1);
  });
});
