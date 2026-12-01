/* 迁移 / 备份 / 恢复测试。
 * 使用 fake-indexeddb 在 Node 中运行真实 Dexie 事务。
 */

import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { TapinDatabase } from './database';
import { clearAllTables } from './database';
import {
  countAll,
  exportBackup,
  migrateLegacySnapshot,
  restoreBackup
} from './migration';

const SOURCE_KEY = 'wordflow.db.v1';
const ZERO_COUNTS = {
  progress: 0,
  sessions: 0,
  settlements: 0,
  events: 0,
  customWords: 0,
  kbWords: 0,
  state: 0
};

let seq = 0;
const opened: TapinDatabase[] = [];

function createDb(): TapinDatabase {
  const db = new TapinDatabase(`tapin-test-migration-${Date.now()}-${seq++}`);
  opened.push(db);
  return db;
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await db.delete();
  }
});

function legacySnapshot(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schemaVersion: 2,
    activeLang: 'ja',
    createdAt: 1_700_000_000_000,
    progress: {
      'ja-1': {
        wordId: 'ja-1',
        lang: 'ja',
        state: 'learning',
        mastery: 42,
        formalAttempts: 3,
        formalCorrect: 2,
        formalWrong: 1,
        streak: 1,
        dueAt: 1_700_000_500_000,
        wrongTypes: { meaning: 1 }
      }
    },
    sessions: {
      's-1': {
        id: 's-1',
        lang: 'ja',
        kind: 'new',
        mode: 'daily',
        startAt: 1,
        finishedAt: 2,
        items: [
          {
            wordId: 'ja-1',
            kind: 'new',
            submitted: true,
            correct: true,
            question: { type: 'meaning' }
          }
        ]
      }
    },
    settlements: {
      'st-1': {
        id: 'st-1',
        sessionId: 's-1',
        lang: 'ja',
        formalScore: 100,
        formalGrade: 'SSS',
        finalScore: 100,
        finalGrade: 'SSS',
        correctCount: 1,
        totalCount: 1,
        createdAt: 3
      }
    },
    events: [
      {
        id: 'ev-1',
        sessionId: 's-1',
        wordId: 'ja-1',
        lang: 'ja',
        type: 'meaning',
        correct: true,
        at: 2,
        source: 'legacy'
      }
    ],
    customWords: [{ id: 'cw-1', lang: 'ja', spelling: 'テスト' }],
    kbWords: [{ id: 'kb-1', lang: 'ja', spelling: 'テスト' }],
    settings: { fontScale: 1 },
    plans: { ja: { dictId: 'jlpt-n5', dailyNew: 10 } },
    ...overrides
  });
}

describe('migrateLegacySnapshot', () => {
  it('首次迁移写入所有业务表', async () => {
    const db = createDb();
    const report = await migrateLegacySnapshot(db, {
      raw: legacySnapshot(),
      sourceKey: SOURCE_KEY,
      now: 1000
    });

    expect(report.status).toBe('migrated');
    expect(report.legacyAvailable).toBe(true);
    expect(report.sourceSchemaVersion).toBe(2);
    expect(report.counts).toEqual({
      progress: 1,
      sessions: 1,
      settlements: 1,
      events: 1,
      customWords: 1,
      kbWords: 1,
      state: 5
    });
    expect((await db.progress.get('ja-1'))?.mastery).toBe(42);
  });

  it('相同来源重复迁移不重复写入', async () => {
    const db = createDb();
    const raw = legacySnapshot();
    const first = await migrateLegacySnapshot(db, { raw, sourceKey: SOURCE_KEY, now: 1000 });
    const second = await migrateLegacySnapshot(db, { raw, sourceKey: SOURCE_KEY, now: 2000 });

    expect(second.status).toBe('already-migrated');
    expect(second.counts).toEqual(first.counts);
    expect(second.migratedAt).toBe(first.migratedAt);
  });

  it('来源变化时默认不覆盖已有数据', async () => {
    const db = createDb();
    await migrateLegacySnapshot(db, { raw: legacySnapshot(), sourceKey: SOURCE_KEY, now: 1000 });
    const changed = legacySnapshot({ settings: { fontScale: 2 } });

    const report = await migrateLegacySnapshot(db, {
      raw: changed,
      sourceKey: SOURCE_KEY,
      now: 2000
    });

    expect(report.status).toBe('source-changed');
    expect(report.previousChecksum).toBeDefined();
    expect((await db.state.get('settings'))?.value).toEqual({ fontScale: 1 });
    expect(await db.progress.count()).toBe(1);
  });

  it('force 才允许覆盖来源变化的数据', async () => {
    const db = createDb();
    await migrateLegacySnapshot(db, { raw: legacySnapshot(), sourceKey: SOURCE_KEY, now: 1000 });
    const changed = legacySnapshot({ settings: { fontScale: 2 } });

    const report = await migrateLegacySnapshot(db, {
      raw: changed,
      sourceKey: SOURCE_KEY,
      force: true,
      now: 3000
    });

    expect(report.status).toBe('migrated');
    expect((await db.state.get('settings'))?.value).toEqual({ fontScale: 2 });
  });

  it('旧数据 JSON 无效时抛出错误且不改动已有数据', async () => {
    const db = createDb();
    await migrateLegacySnapshot(db, { raw: legacySnapshot(), sourceKey: SOURCE_KEY, now: 1000 });
    const before = await countAll(db);

    await expect(
      migrateLegacySnapshot(db, { raw: '{oops', sourceKey: SOURCE_KEY, force: true, now: 2000 })
    ).rejects.toMatchObject({ code: 'INVALID_LEGACY_JSON' });
    expect(await countAll(db)).toEqual(before);
  });

  it('没有旧数据时按 fallback 初始化一次，之后视为已迁移', async () => {
    const db = createDb();
    const report = await migrateLegacySnapshot(db, {
      raw: null,
      sourceKey: SOURCE_KEY,
      fallback: { schemaVersion: 2, activeLang: 'en', settings: { theme: 'dark' } },
      now: 1000
    });

    expect(report.status).toBe('no-legacy-data');
    expect(report.legacyAvailable).toBe(false);
    expect(report.counts.progress).toBe(0);
    expect((await db.state.get('activeLang'))?.value).toBe('en');
    expect((await db.state.get('settings'))?.value).toEqual({ theme: 'dark' });

    const again = await migrateLegacySnapshot(db, { raw: null, sourceKey: SOURCE_KEY, now: 2000 });
    expect(again.status).toBe('already-migrated');
    expect(again.counts).toEqual(report.counts);
  });
});

describe('备份与恢复', () => {
  it('Dexie 备份可以完整恢复，并阻止再次自动迁移', async () => {
    const db = createDb();
    const raw = legacySnapshot();
    await migrateLegacySnapshot(db, { raw, sourceKey: SOURCE_KEY, now: 1000 });
    const backup = await exportBackup(db);
    const before = await countAll(db);

    await clearAllTables(db);
    expect(await countAll(db)).toEqual(ZERO_COUNTS);

    const report = await restoreBackup(db, backup.payload, 'overwrite', 2000);
    expect(report.sourceKind).toBe('dexie-backup');
    expect(report.mode).toBe('overwrite');
    expect(report.counts).toEqual(before);

    const after = await migrateLegacySnapshot(db, { raw, sourceKey: SOURCE_KEY, now: 3000 });
    expect(after.status).toBe('already-migrated');
    expect(after.counts).toEqual(before);
  });

  it('兼容旧版导出信封', async () => {
    const db = createDb();
    const report = await restoreBackup(db, legacySnapshot(), 'overwrite', 2000);

    expect(report.sourceKind).toBe('legacy-export');
    expect(report.counts).toEqual({
      progress: 1,
      sessions: 1,
      settlements: 1,
      events: 1,
      customWords: 1,
      kbWords: 1,
      state: 5
    });
  });

  it('无效备份抛出错误且不改动现有数据', async () => {
    const db = createDb();
    await migrateLegacySnapshot(db, { raw: legacySnapshot(), sourceKey: SOURCE_KEY, now: 1000 });
    const before = await countAll(db);

    await expect(restoreBackup(db, '{"schemaVersion":3}', 'overwrite', 2000)).rejects.toMatchObject({
      code: 'UNSUPPORTED_LEGACY_SCHEMA'
    });
    expect(await countAll(db)).toEqual(before);

    await expect(restoreBackup(db, 'not-json', 'overwrite', 3000)).rejects.toMatchObject({
      code: 'INVALID_BACKUP_JSON'
    });
    expect(await countAll(db)).toEqual(before);
  });

  it('合并模式保留较新学习记录、去重事件并保留较新设置', async () => {
    const db = createDb();
    await migrateLegacySnapshot(db, {
      raw: legacySnapshot(),
      sourceKey: SOURCE_KEY,
      now: 1000
    });
    const existing = await db.progress.get('ja-1');
    await db.progress.put({
      ...existing!,
      mastery: 80,
      lastStudiedAt: 5000,
      lastReviewedAt: 5000
    });
    await db.state.put({ key: 'settings', value: { fontScale: 1 }, updatedAt: 5000 });

    const base = JSON.parse(legacySnapshot()) as {
      progress: Record<string, Record<string, unknown>>;
      events: Array<Record<string, unknown>>;
      settings: Record<string, unknown>;
    };
    base.progress['ja-1'] = {
      ...base.progress['ja-1'],
      mastery: 10,
      lastStudiedAt: 1000,
      lastReviewedAt: 1000
    };
    base.progress['ja-2'] = {
      ...base.progress['ja-1'],
      wordId: 'ja-2',
      mastery: 30,
      lastStudiedAt: 100
    };
    base.events = [base.events[0], { ...base.events[0], id: 'ev-2' }];
    base.settings = { fontScale: 9 };

    const report = await restoreBackup(db, JSON.stringify(base), 'merge', 2000);

    expect(report.mode).toBe('merge');
    expect((await db.progress.get('ja-1'))?.mastery).toBe(80);
    expect((await db.progress.get('ja-2'))?.mastery).toBe(30);
    expect((await db.state.get('settings'))?.value).toEqual({ fontScale: 1 });
    expect(await db.events.count()).toBe(2);
    expect(report.counts).toMatchObject({
      progress: 2,
      sessions: 1,
      settlements: 1,
      events: 2,
      customWords: 1,
      kbWords: 1
    });
  });
});
