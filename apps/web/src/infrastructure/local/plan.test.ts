/* 计划本地适配器测试：setDict 只切换词书，保留用户已有的目标、周期与暂停状态。 */

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LegacyDictMeta, LegacyWF } from '../legacy/types';
import { clearAllTables, getTapinDatabase } from './db/database';
import { ensureLocalDatabase, invalidateMigrationCache } from './db/ready';
import { getPlan, getState, setState, STATE_KEYS } from './db/state-repository';

const { DICTS } = vi.hoisted(() => ({
  DICTS: [
    { id: 'jlpt-n5', name: 'JLPT N5 核心', lang: 'ja', total: 120 },
    { id: 'jlpt-n4', name: 'JLPT N4 进阶', lang: 'ja', total: 80 },
    { id: 'jlpt-empty', name: '筹备中词书', lang: 'ja', total: 0 },
    { id: 'cefr-b1', name: 'CEFR B1 核心', lang: 'en', total: 200 },
    { id: 'cefr-a2', name: 'CEFR A2 核心', lang: 'en', total: 160 }
  ]
}));

/* 计划服务只依赖 library.dicts；用固定的词书目录替代旧运行时词表。 */
vi.mock('./library', () => ({
  createLocalLibraryService: () => ({
    dicts: async (lang: string) => ({
      success: true,
      data: DICTS.filter((dict) => dict.lang === lang).map((dict) => ({
        ...dict,
        kind: '分级',
        level: '',
        desc: '',
        source: 'TAPIN',
        license: '内部',
        learned: 0,
        mastered: 0,
        unlearned: dict.total,
        rate: 0,
        phase: 'new'
      }))
    })
  })
}));

import { createLocalPlanService } from './plan';

function makeWF(): LegacyWF {
  return {
    Store: {
      boot: () => undefined,
      db: () => ({ schemaVersion: 2, activeLang: 'ja' }),
      allWords: () => [],
      wordsOfDict: () => [],
      wordsOfLang: () => [],
      word: () => null,
      prog: () => ({}),
      progOrNull: () => null,
      dict: (id: string): LegacyDictMeta | null => {
        const meta = DICTS.find((dict) => dict.id === id);
        return meta ? { id: meta.id, name: meta.name, lang: meta.lang, kind: '分级' } : null;
      },
      plan: () => null,
      settings: () => ({}),
      patchSettings: () => ({}),
      stats: () => ({}),
      flush: () => undefined,
      exportData: () => ({}),
      importData: (raw: unknown) => raw,
      resetData: () => undefined
    },
    Dict: {
      init: () => ({ success: true }),
      search: () => ({ success: true, data: { results: [] } }),
      suggest: () => ({ success: true, data: { items: [] } }),
      entry: () => ({ success: true, data: null }),
      stats: () => ({ success: true }),
      health: () => ({ success: true })
    },
    Grade: {
      THRESHOLDS: [],
      HINT_FACTOR: 0,
      gradeFor: () => 'A',
      toneFor: () => 'good',
      compute: () => ({ score: 0, grade: 'A', earned: 0, total: 0, breakdown: [] }),
      extraEligible: () => false
    },
    SRS: {
      reviewWeight: () => 0,
      schedule: () => 0,
      dueCount: () => 0
    },
    DICTS: DICTS.map((dict) => ({
      id: dict.id,
      name: dict.name,
      lang: dict.lang,
      kind: '分级'
    }))
  } as unknown as LegacyWF;
}

async function seedPlan(lang: string, record: Record<string, unknown>) {
  const db = getTapinDatabase();
  const plans =
    (await getState<Record<string, Record<string, unknown>>>(db, STATE_KEYS.plans)) ?? {};
  plans[lang] = record;
  await setState(db, STATE_KEYS.plans, plans);
}

beforeEach(async () => {
  vi.stubGlobal('window', { WF: makeWF() });
  const db = getTapinDatabase();
  await db.open();
  await clearAllTables(db);
  invalidateMigrationCache();
  await ensureLocalDatabase();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('本地计划服务 setDict', () => {
  it('只合并词书与更新时间，保留每日目标、周期与暂停状态', async () => {
    await seedPlan('ja', {
      lang: 'ja',
      dictId: 'jlpt-n5',
      dailyNew: 25,
      dailyReview: 11,
      order: 'random',
      startDate: '2026-01-02',
      endDate: '2026-06-30',
      weekdays: [1, 3, 5],
      paused: true,
      updatedAt: 1
    });
    const service = createLocalPlanService();

    const response = await service.setDict('ja', 'jlpt-n4');
    expect(response.success).toBe(true);
    if (!response.success) return;
    expect(response.data.lang).toBe('ja');
    expect(response.data.plan).toMatchObject({
      dictId: 'jlpt-n4',
      dailyNew: 25,
      dailyReview: 11,
      order: 'random',
      startDate: '2026-01-02',
      endDate: '2026-06-30',
      weekdays: [1, 3, 5],
      paused: true
    });

    const saved = await getPlan(getTapinDatabase(), 'ja');
    expect(saved).toMatchObject({
      dictId: 'jlpt-n4',
      dailyNew: 25,
      dailyReview: 11,
      order: 'random',
      startDate: '2026-01-02',
      endDate: '2026-06-30',
      weekdays: [1, 3, 5],
      paused: true
    });
    expect(saved?.updatedAt).toBeGreaterThan(1);
  });

  it('非法语言、不存在的词书与空词书返回明确错误码', async () => {
    const service = createLocalPlanService();

    const badLang = await service.setDict('fr', 'jlpt-n5');
    expect(badLang.success).toBe(false);
    if (!badLang.success) expect(badLang.error.code).toBe('PLAN_LANG_INVALID');

    const missing = await service.setDict('ja', 'missing-dict');
    expect(missing.success).toBe(false);
    if (!missing.success) expect(missing.error.code).toBe('PLAN_DICT_NOT_FOUND');

    const empty = await service.setDict('ja', 'jlpt-empty');
    expect(empty.success).toBe(false);
    if (!empty.success) expect(empty.error.code).toBe('PLAN_DICT_EMPTY');

    expect(await getPlan(getTapinDatabase(), 'ja')).toBeNull();
  });

  it('跨语言只写入目标语言计划，不影响其它语言', async () => {
    await seedPlan('ja', {
      lang: 'ja',
      dictId: 'jlpt-n5',
      dailyNew: 12,
      dailyReview: 6,
      order: 'sequential',
      startDate: '2026-02-01',
      endDate: '2026-05-01',
      weekdays: [1, 2],
      paused: false,
      updatedAt: 5
    });
    await seedPlan('en', {
      lang: 'en',
      dictId: 'cefr-b1',
      dailyNew: 30,
      dailyReview: 15,
      order: 'random',
      startDate: '2026-03-01',
      endDate: '2026-09-01',
      weekdays: [0, 6],
      paused: true,
      updatedAt: 7
    });
    const service = createLocalPlanService();

    const response = await service.setDict('en', 'cefr-a2');
    expect(response.success).toBe(true);
    if (!response.success) return;
    expect(response.data.lang).toBe('en');
    expect(response.data.plan).toMatchObject({
      dictId: 'cefr-a2',
      dailyNew: 30,
      dailyReview: 15,
      order: 'random',
      startDate: '2026-03-01',
      endDate: '2026-09-01',
      weekdays: [0, 6],
      paused: true
    });

    expect(await getPlan(getTapinDatabase(), 'ja')).toMatchObject({
      dictId: 'jlpt-n5',
      dailyNew: 12,
      paused: false
    });
    expect(await getPlan(getTapinDatabase(), 'en')).toMatchObject({
      dictId: 'cefr-a2',
      dailyNew: 30,
      paused: true
    });
  });
});
