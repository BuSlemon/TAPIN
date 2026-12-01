/* Dexie v1 → v2 升级测试：state.kb 整包拆分为规范化知识库表。
 * 使用 fake-indexeddb 先写一个真实的 v1 库，再用 TapinDatabase 打开触发 upgrade。
 */

import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { TapinDatabase } from './database';
import { KB_SPLIT_META_KEY, splitKbState } from './kb-split';

let seq = 0;
const opened: TapinDatabase[] = [];
const seeds: Dexie[] = [];

function dbName(): string {
  return `tapin-test-kb-upgrade-${Date.now()}-${seq++}`;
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

async function seedV1(name: string): Promise<void> {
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
  await legacy.open();
  await legacy.table('state').put({
    key: 'kb',
    updatedAt: 10,
    value: {
      materials: [
        {
          id: 'm1',
          sourceId: 's1',
          lang: 'ja',
          kind: 'article',
          title: '素材一',
          url: '',
          acquiredAt: 1,
          text: '猫が好きです。'
        }
      ],
      items: [
        {
          id: 'i1',
          type: 'vocab',
          lang: 'ja',
          status: 'verified',
          payload: { spelling: '猫', def: '猫' },
          provenance: [],
          materialIds: ['m1'],
          createdAt: 1,
          updatedAt: 2
        }
      ],
      questions: [
        {
          id: 'q1',
          itemId: 'i1',
          type: 'kb-meaning',
          lang: 'ja',
          stem: '「猫」的释义？',
          options: ['猫', '狗', '鸟'],
          answer: '猫',
          reviewStatus: 'verified',
          createdAt: 3
        },
        {
          id: 'q2',
          itemId: 'i1',
          type: 'kb-meaning',
          lang: 'ja',
          stem: '非法题目',
          options: ['猫', '狗'],
          answer: '猫',
          reviewStatus: 'verified',
          createdAt: 4
        }
      ],
      tasks: [{ id: 't1', lang: 'ja', status: 'queued', title: '整理素材' }],
      synFav: ['i1'],
      synStats: { total: { attempts: 2, correct: 1 } },
      quizStats: {},
      schedule: { at: 100 },
      sources: {}
    }
  });
  legacy.close();
}

describe('Dexie v1 → v2 知识库拆分', () => {
  it('打开旧库时把 state.kb 拆入新表并丢弃非法题目', async () => {
    const name = dbName();
    await seedV1(name);

    const db = new TapinDatabase(name);
    opened.push(db);
    await db.open();

    expect(await db.kbMaterials.count()).toBe(1);
    expect(await db.kbItems.count()).toBe(1);
    expect(await db.kbQuestions.count()).toBe(1);
    expect(await db.kbTasks.count()).toBe(1);
    expect((await db.kbItems.get('i1'))?.status).toBe('verified');

    const synKeys = (await db.kbSynState.toArray()).map((row) => row.key).sort();
    expect(synKeys).toEqual(['quizStats', 'schedule', 'sources', 'synFav', 'synStats']);

    const meta = await db.meta.get(KB_SPLIT_META_KEY);
    expect(meta?.value).toMatchObject({
      materials: 1,
      items: 1,
      questions: 1,
      tasks: 1,
      droppedQuestions: 1
    });

    // state.kb 保留为权威备份，升级不删除原始数据。
    expect(await db.state.get('kb')).toBeDefined();
  });

  it('state.kb 不存在时重新拆分清空残留表', async () => {
    const db = new TapinDatabase(dbName());
    opened.push(db);
    await db.open();
    await db.kbItems.put({ id: 'stale', type: 'vocab', lang: 'ja', status: 'verified', payload: {} });

    const report = await splitKbState(db, 20);

    expect(report.items).toBe(0);
    expect(await db.kbItems.count()).toBe(0);
    expect((await db.meta.get(KB_SPLIT_META_KEY))?.value).toMatchObject({ items: 0, questions: 0 });
  });
});
