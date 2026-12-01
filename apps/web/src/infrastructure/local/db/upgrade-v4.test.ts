/* Dexie v3 → v4 升级测试：新增辞书联网缓存表，旧学习数据零丢失。
 * 使用 fake-indexeddb 先写一个真实的 v3 库，再用 TapinDatabase 打开触发 upgrade。
 */

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { TapinDatabase } from './database';

let seq = 0;
const opened: TapinDatabase[] = [];
const seeds: Dexie[] = [];

function dbName(): string {
  return `tapin-test-v4-upgrade-${Date.now()}-${seq++}`;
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

async function seedV3(name: string): Promise<void> {
  const legacy = new Dexie(name);
  seeds.push(legacy);
  legacy.version(3).stores({
    progress: 'wordId, lang, state, dueAt, [lang+state], [lang+dueAt]',
    sessions: 'id, lang, kind, finishedAt, [lang+finishedAt]',
    settlements: 'id, sessionId, lang, createdAt',
    events: 'id, sessionId, wordId, lang, at, source, &idempotencyKey, eventType, deviceId',
    customWords: 'id, lang',
    kbWords: 'id, lang',
    state: 'key',
    meta: 'key',
    kbMaterials: 'id, lang, sourceId',
    kbItems: 'id, lang, type, status, [lang+status]',
    kbQuestions: 'id, itemId, lang, type, reviewStatus, [lang+reviewStatus]',
    kbTasks: 'id, lang, status, dueAt',
    kbSynState: 'key',
    sync_outbox: 'eventId, idempotencyKey, type, createdAt, sentAt',
    sync_cursor: 'id'
  });
  await legacy.open();

  await legacy.table('progress').put({
    wordId: 'w-old',
    lang: 'ja',
    state: 'review',
    mastery: 72,
    formalAttempts: 12,
    dueAt: 111
  });
  await legacy.table('customWords').put({ id: 'cw-1', lang: 'ja', spelling: '猫' });
  await legacy.table('state').put({ key: 'settings', value: { theme: 'dark' }, updatedAt: 1 });
  await legacy.table('events').put({
    id: 'ev-old',
    sessionId: 's-old',
    wordId: 'w-old',
    lang: 'ja',
    kind: 'review',
    type: 'meaning',
    correct: true,
    skipped: false,
    hintUsed: false,
    timeMs: 900,
    masteryBefore: 60,
    masteryAfter: 72,
    dueAt: 444,
    at: 555,
    source: 'app_review',
    idempotencyKey: 'review:s-old:0',
    eventType: 'ANSWER_SUBMITTED',
    deviceId: 'dev-1'
  });
  await legacy.table('sync_outbox').put({
    eventId: 'ev-old',
    idempotencyKey: 'review:s-old:0',
    type: 'ANSWER_SUBMITTED',
    createdAt: 555,
    attempts: 0
  });
  legacy.close();
}

describe('Dexie v3 → v4 数据升级', () => {
  it('升级后旧表数据完整保留，新表可写且唯一键生效', async () => {
    const name = dbName();
    await seedV3(name);

    const db = new TapinDatabase(name);
    opened.push(db);
    await db.open();

    expect(db.verno).toBe(5);
    expect((await db.progress.get('w-old'))?.mastery).toBe(72);
    expect((await db.customWords.get('cw-1'))?.spelling).toBe('猫');
    expect((await db.state.get('settings'))?.value).toMatchObject({ theme: 'dark' });
    expect((await db.events.get('ev-old'))?.idempotencyKey).toBe('review:s-old:0');
    expect(await db.syncOutbox.count()).toBe(1);

    await db.dictRemoteCache.put({
      key: 'ja|草',
      query: '草',
      lang: 'ja',
      candidates: [],
      providers: [],
      fetchedAt: 1,
      expiresAt: 2
    });
    await db.dictCandidates.put({
      id: 'cand-1',
      queryKey: 'ja|草',
      provider: 'Wikipedia（ja）',
      title: '草',
      subtitle: 'くさ',
      summary: '',
      url: 'https://ja.wikipedia.org/wiki/草',
      kind: 'pop-culture',
      lang: 'ja',
      matchedBy: 'title',
      crossChecked: false,
      sources: [],
      fetchedAt: 1,
      expiresAt: 2
    });
    await db.dictProviderState.put({
      id: 'wikipedia',
      label: 'Wikipedia',
      state: 'ok',
      failCount: 0,
      successCount: 1,
      lastError: '',
      lastOkAt: 1,
      disabledUntil: 0,
      avgMs: 320,
      updatedAt: 1
    });

    expect((await db.dictRemoteCache.get('ja|草'))?.query).toBe('草');
    expect((await db.dictCandidates.where('queryKey').equals('ja|草').toArray())).toHaveLength(1);
    expect((await db.dictProviderState.get('wikipedia'))?.state).toBe('ok');

    // 缓存键唯一：同一查询再次写入应覆盖而不是新增。
    await db.dictRemoteCache.put({
      key: 'ja|草',
      query: '草',
      lang: 'ja',
      candidates: [],
      providers: [],
      fetchedAt: 3,
      expiresAt: 4
    });
    expect(await db.dictRemoteCache.count()).toBe(1);
    expect((await db.dictRemoteCache.get('ja|草'))?.fetchedAt).toBe(3);
  });
});
