/* Dexie v4 → v5 升级测试：新增 AI 会话 / 卡片与 P2 预建表，旧学习数据零丢失。
 * 使用 fake-indexeddb 先写一个真实的 v4 库，再用 TapinDatabase 打开触发 upgrade。
 */

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { TapinDatabase } from './database';

let seq = 0;
const opened: TapinDatabase[] = [];
const seeds: Dexie[] = [];

function dbName(): string {
  return `tapin-test-v5-upgrade-${Date.now()}-${seq++}`;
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

async function seedV4(name: string): Promise<void> {
  const legacy = new Dexie(name);
  seeds.push(legacy);
  legacy.version(4).stores({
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
    sync_cursor: 'id',
    dictRemoteCache: '&key, lang, fetchedAt, expiresAt',
    dictCandidates: '&id, queryKey, provider, lang, fetchedAt, importedEntryId',
    dictProviderState: '&id, state, disabledUntil, updatedAt'
  });
  await legacy.open();

  await legacy.table('progress').put({
    wordId: 'w-old',
    lang: 'ja',
    state: 'review',
    mastery: 81,
    formalAttempts: 20,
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
    masteryAfter: 81,
    dueAt: 444,
    at: 555,
    source: 'app_review',
    idempotencyKey: 'review:s-old:0',
    eventType: 'ANSWER_SUBMITTED',
    deviceId: 'dev-1'
  });
  await legacy.table('dictProviderState').put({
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
  legacy.close();
}

describe('Dexie v4 → v5 数据升级', () => {
  it('升级后旧表数据完整保留，新表可读写且复合索引可用', async () => {
    const name = dbName();
    await seedV4(name);

    const db = new TapinDatabase(name);
    opened.push(db);
    await db.open();

    expect(db.verno).toBe(5);
    expect((await db.progress.get('w-old'))?.mastery).toBe(81);
    expect((await db.customWords.get('cw-1'))?.spelling).toBe('猫');
    expect((await db.state.get('settings'))?.value).toMatchObject({ theme: 'dark' });
    expect((await db.events.get('ev-old'))?.idempotencyKey).toBe('review:s-old:0');
    expect((await db.dictProviderState.get('wikipedia'))?.state).toBe('ok');

    await db.aiConversations.put({
      id: 'conv-1',
      title: 'にほんご',
      lang: 'ja',
      createdAt: 1,
      updatedAt: 2,
      messageCount: 2
    });
    await db.aiMessages.bulkPut([
      {
        id: 'msg-1',
        conversationId: 'conv-1',
        role: 'user',
        content: 'にほんご',
        status: 'done',
        requestId: 'req-1',
        createdAt: 10,
        updatedAt: 10,
        error: null,
        cards: []
      },
      {
        id: 'msg-2',
        conversationId: 'conv-1',
        role: 'assistant',
        content: '日本語',
        status: 'done',
        requestId: 'req-1',
        createdAt: 20,
        updatedAt: 20,
        error: null,
        cards: []
      }
    ]);
    await db.aiCards.put({
      id: 'card-1',
      conversationId: 'conv-1',
      messageId: 'msg-2',
      type: 'word',
      payload: { entryId: 'e-1', spelling: '日本語' },
      createdAt: 20
    });
    await db.notes.put({
      id: 'note-1',
      kind: 'word',
      lang: 'ja',
      source: 'ai',
      title: '日本語',
      body: 'にほんご',
      tags: ['ai', 'jp'],
      createdAt: 1,
      updatedAt: 2
    });
    await db.noteLinks.put({
      id: 'link-1',
      noteId: 'note-1',
      kind: 'word',
      refId: 'e-1',
      createdAt: 2
    });
    await db.studyQueue.put({ wordId: 'e-1', lang: 'ja', addedAt: 3, noteId: 'note-1' });

    expect((await db.aiConversations.get('conv-1'))?.title).toBe('にほんご');
    expect(await db.aiMessages.where('conversationId').equals('conv-1').count()).toBe(2);
    expect(
      (await db.aiMessages
        .where('[conversationId+createdAt]')
        .between(['conv-1', Dexie.minKey], ['conv-1', Dexie.maxKey])
        .toArray()).map((row) => row.id)
    ).toEqual(['msg-1', 'msg-2']);
    expect((await db.aiCards.get('card-1'))?.type).toBe('word');

    expect(await db.notes.where('tags').equals('ai').count()).toBe(1);
    expect(
      await db.noteLinks.where('[noteId+kind]').equals(['note-1', 'word']).count()
    ).toBe(1);
    expect(
      (await db.studyQueue
        .where('[lang+addedAt]')
        .between(['ja', Dexie.minKey], ['ja', Dexie.maxKey])
        .toArray()).map((row) => row.wordId)
    ).toEqual(['e-1']);
  });
});
