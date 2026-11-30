/* Dexie v2 → v3 升级测试：新增事件信封索引与同步表，旧数据零丢失。
 * 使用 fake-indexeddb 先写一个真实的 v2 库，再用 TapinDatabase 打开触发 upgrade。
 */

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { TapinDatabase } from './database';

let seq = 0;
const opened: TapinDatabase[] = [];
const seeds: Dexie[] = [];

function dbName(): string {
  return `tapin-test-v3-upgrade-${Date.now()}-${seq++}`;
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
  for (const db of seeds.splice(0)) {
    db.close();
    await db.delete();
  }
});

async function seedV2(name: string): Promise<void> {
  const legacy = new Dexie(name);
  seeds.push(legacy);
  legacy.version(1).stores({
    progress: 'wordId, lang, state, dueAt, [lang+state], [lang+dueAt]',
    sessions: 'id, lang, kind, finishedAt, [lang+finishedAt]',
    settlements: 'id, sessionId, lang, createdAt',
    events: 'id, sessionId, wordId, lang, at, source',
    customWords: 'id, lang',
    kbWords: 'id, lang',
    state: 'key',
    meta: 'key'
  });
  legacy.version(2).stores({
    kbMaterials: 'id, lang, sourceId',
    kbItems: 'id, lang, type, status, [lang+status]',
    kbQuestions: 'id, itemId, lang, type, reviewStatus, [lang+reviewStatus]',
    kbTasks: 'id, lang, status, dueAt',
    kbSynState: 'key'
  });
  await legacy.open();

  await legacy.table('progress').put({
    wordId: 'w-old',
    lang: 'ja',
    state: 'review',
    mastery: 61,
    formalAttempts: 9,
    dueAt: 111
  });
  await legacy.table('sessions').put({
    id: 's-old',
    lang: 'ja',
    kind: 'new',
    finishedAt: 222
  });
  await legacy.table('settlements').put({
    id: 'st-old',
    sessionId: 's-old',
    lang: 'ja',
    createdAt: 333
  });
  await legacy.table('events').put({
    id: 'ev-old',
    sessionId: 's-old',
    wordId: 'w-old',
    lang: 'ja',
    kind: 'new',
    type: 'meaning',
    correct: true,
    skipped: false,
    hintUsed: false,
    timeMs: 1200,
    masteryBefore: 0,
    masteryAfter: 10,
    dueAt: 444,
    at: 555,
    source: 'app_review'
  });
  await legacy.table('customWords').put({ id: 'cw-1', lang: 'ja', spelling: '猫' });
  await legacy.table('kbWords').put({ id: 'kb-1', lang: 'ja', spelling: '犬' });
  await legacy.table('state').put({ key: 'settings', value: { theme: 'dark' }, updatedAt: 1 });
  await legacy.table('meta').put({ key: 'legacyMigration', value: { done: true }, updatedAt: 2 });
  await legacy.table('kbItems').put({
    id: 'i-old',
    type: 'vocab',
    lang: 'ja',
    status: 'verified',
    payload: {}
  });
  legacy.close();
}

describe('Dexie v2 → v3 数据升级', () => {
  it('升级后旧表数据完整保留，新表可写且旧事件无需 idempotencyKey', async () => {
    const name = dbName();
    await seedV2(name);

    const db = new TapinDatabase(name);
    opened.push(db);
    await db.open();

    // v3 引入知识库与同步表；当前 schema 已升至 v5（新增 AI 会话/笔记/学习队列），升级应直达最新版本。
    expect(db.verno).toBe(5);
    expect((await db.progress.get('w-old'))?.mastery).toBe(61);
    expect((await db.sessions.get('s-old'))?.finishedAt).toBe(222);
    expect((await db.settlements.get('st-old'))?.createdAt).toBe(333);
    expect((await db.customWords.get('cw-1'))?.spelling).toBe('猫');
    expect((await db.kbWords.get('kb-1'))?.spelling).toBe('犬');
    expect((await db.state.get('settings'))?.value).toMatchObject({ theme: 'dark' });
    expect((await db.kbItems.get('i-old'))?.status).toBe('verified');

    const oldEvent = await db.events.get('ev-old');
    expect(oldEvent?.at).toBe(555);
    expect(oldEvent?.idempotencyKey).toBeUndefined();

    await db.syncOutbox.put({
      eventId: 'ev-new',
      idempotencyKey: 'review:s-new:0',
      type: 'ANSWER_SUBMITTED',
      createdAt: 1,
      attempts: 0
    });
    await db.syncCursor.put({ id: 'events', cursor: 'cursor-1', updatedAt: 1 });
    expect(await db.syncOutbox.count()).toBe(1);
    expect((await db.syncCursor.get('events'))?.cursor).toBe('cursor-1');
  });
});
