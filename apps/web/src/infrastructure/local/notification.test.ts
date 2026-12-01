/* 通知栏快速学习本地适配器集成测试（阶段 5 / O4）。
 * 使用 fake-indexeddb 运行真实 Dexie；调度规则走 domain/notification，题目走 domain/questions。
 */

import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiResponse } from '../../shared/api';
import type { PlatformService } from '../../application/contracts/platform';
import type { ProgressRecord } from './db/schema';
import type { LegacyWF, LegacyWord } from '../legacy/types';
import { ok } from '../../shared/api';
import { createProgress } from '@tapin/core/review/progress-policy';
import { clearAllTables, getTapinDatabase } from './db/database';
import { ensureLocalDatabase, invalidateMigrationCache } from './db/ready';
import { getState, setState, STATE_KEYS } from './db/state-repository';
import { createLocalStorageService } from './storage';
import { createLocalNotificationService } from './notification';

const WORDS: LegacyWord[] = [
  { id: 'ja-1', lang: 'ja', spelling: '水', kana: 'みず', level: 'N5', pos: '名詞', senses: [{ defZh: '水' }] },
  { id: 'ja-2', lang: 'ja', spelling: '火', kana: 'ひ', level: 'N5', pos: '名詞', senses: [{ defZh: '火' }] },
  { id: 'ja-3', lang: 'ja', spelling: '山', kana: 'やま', level: 'N5', pos: '名詞', senses: [{ defZh: '山' }] },
  { id: 'ja-4', lang: 'ja', spelling: '川', kana: 'かわ', level: 'N5', pos: '名詞', senses: [{ defZh: '河' }] },
  { id: 'ja-5', lang: 'ja', spelling: '空', kana: 'そら', level: 'N5', pos: '名詞', senses: [{ defZh: '天空' }] },
  { id: 'ja-6', lang: 'ja', spelling: '海', kana: 'うみ', level: 'N5', pos: '名詞', senses: [{ defZh: '海' }] }
];

function makeWF(): LegacyWF {
  const byId = new Map(WORDS.map((word) => [word.id, word]));
  return {
    Store: {
      boot: () => undefined,
      db: () => ({ schemaVersion: 2, activeLang: 'ja' }),
      allWords: () => WORDS,
      wordsOfDict: (dictId: string) => (dictId === 'jlpt-n5' ? WORDS : []),
      wordsOfLang: (lang: string) => WORDS.filter((word) => word.lang === lang),
      word: (id: string) => byId.get(id) ?? null,
      dict: () => null,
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
      gradeFor: () => '',
      toneFor: () => '',
      compute: () => ({ score: 0, grade: '', earned: 0, total: 0, breakdown: [] }),
      extraEligible: () => false
    },
    SRS: {
      reviewWeight: () => 1,
      schedule: () => 1,
      dueCount: () => 0
    },
    DICTS: [{ id: 'jlpt-n5', lang: 'ja' }]
  } as unknown as LegacyWF;
}

function makePlatform(): PlatformService {
  return {
    name: 'platform',
    capability: vi.fn(async () =>
      ok('platform', {
        supported: true,
        permission: 'granted' as const,
        serviceWorker: true,
        background: false,
        reason: '测试环境'
      })
    ),
    requestPermission: vi.fn(async () =>
      ok('platform', {
        supported: true,
        permission: 'granted' as const,
        serviceWorker: true,
        background: false,
        reason: '测试环境'
      })
    ),
    notify: vi.fn(async () => ok('platform', { shown: true, via: 'service-worker' as const })),
    syncSchedules: vi.fn(async (_items: unknown[]) =>
      ok('platform', { platform: 'web' as const, synced: 0, exactAlarm: false, note: '' })
    ),
    health: vi.fn()
  };
}

function dataOf<T>(response: ApiResponse<T>): T {
  if (!response.success) throw new Error(`${response.error.code}: ${response.error.message}`);
  return response.data;
}

interface RawTask {
  id: string;
  wordId: string;
  status: string;
  question: { answerId: string; options: Array<{ id: string; text: string }> };
  answerOptionId?: string;
  correct?: boolean | null;
}

async function rawTask(): Promise<RawTask> {
  const raw = await getState<RawTask>(getTapinDatabase(), STATE_KEYS.notifCurrent);
  if (!raw) throw new Error('期望存在当前通知');
  return raw;
}

beforeEach(async () => {
  vi.stubGlobal('window', { WF: makeWF() });
  const db = getTapinDatabase();
  await db.open();
  await clearAllTables(db);
  invalidateMigrationCache();
  /* 先完成首次迁移/播种，再覆盖通知设置，避免迁移把测试设置清掉。 */
  await ensureLocalDatabase();
  /* 测试固定使用“全天时段”，避免运行时钟落在默认 9–22 之外导致调度被窗口暂停。 */
  await setState(db, STATE_KEYS.settings, {
    notif: {
      enabled: true,
      intervalMin: 60,
      startHour: 0,
      endHour: 0,
      dnd: false,
      pausedToday: false,
      pausedUntil: 0,
      consecutiveIgnore: 0,
      lastPushAt: 0,
      nextAt: 0
    }
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeService(platform = makePlatform()) {
  const storage = createLocalStorageService();
  return { service: createLocalNotificationService({ storage, platform }), platform };
}

describe('local notification service', () => {
  it('手动推送生成真实四选一题，不提前泄露答案', async () => {
    const { service } = makeService();
    const pushed = dataOf(await service.push('manual'));

    expect(pushed.pushed).toBe(true);
    expect(pushed.current).not.toBeNull();
    const task = pushed.current!;
    expect(task.status).toBe('pending');
    expect(task.question.options).toHaveLength(4);
    expect(task.word.spelling.length).toBeGreaterThan(0);
    expect(task.word.definition.length).toBeGreaterThan(0);
    expect(task.answerText).toBe('');
    expect(task.correctOptionId).toBe('');
    expect(task.correct).toBeNull();

    const status = dataOf(await service.status());
    expect(status.pending).toBe(true);
    expect(status.unread).toBe(1);
    expect(status.today.pushed).toBe(1);
    expect(status.today.answered).toBe(0);
  });

  it('作答写入真实统计、历史与 notification 事件，但不改变正式掌握度', async () => {
    const db = getTapinDatabase();
    const { service } = makeService();
    const pushed = dataOf(await service.push('manual'));
    const raw = await rawTask();

    /* 为当前命中的词预置正式进度，验证通知作答只写低权重计数。 */
    const progress = createProgress(raw.wordId, 'ja') as unknown as ProgressRecord;
    progress.state = 'learning';
    progress.mastery = 72;
    progress.dueAt = Date.now() + 86_400_000;
    progress.formalAttempts = 3;
    await db.progress.put(progress);

    const answered = dataOf(await service.answer(raw.question.answerId));
    expect(answered.correct).toBe(true);
    expect(answered.correctOptionId).toBe(raw.question.answerId);
    expect(answered.answerText.length).toBeGreaterThan(0);
    expect(answered.expGained).toBe(2);
    expect(answered.status.today.answered).toBe(1);
    expect(answered.status.today.correct).toBe(1);
    expect(answered.status.current?.status).toBe('answered');
    expect(pushed.current?.wordId).toBe(raw.wordId);

    const stored = await db.progress.get(raw.wordId);
    expect(stored?.formalAttempts).toBe(3);
    expect(stored?.mastery).toBe(72);
    expect(stored?.state).toBe('learning');
    expect(stored?.notifAttempts).toBe(1);
    expect(stored?.notifCorrect).toBe(1);

    const events = await db.events.where('source').equals('notification').toArray();
    expect(events).toHaveLength(1);
    expect(events[0].correct).toBe(true);
    expect(events[0].wordId).toBe(raw.wordId);

    const history = dataOf(await service.history(10));
    expect(history[0].answered).toBe(true);
    expect(history[0].correct).toBe(true);

    const duplicate = await service.answer(raw.question.answerId);
    expect(duplicate.success).toBe(false);
  });

  it('忽略累计触发降频与今日暂停，恢复后重新排期', async () => {
    const { service } = makeService();
    await service.push('manual');

    const first = dataOf(await service.ignore());
    expect(first.expired).toBe(true);
    expect(first.ignored).toBe(1);
    expect(first.message).toBeNull();

    await service.push('manual');
    dataOf(await service.ignore());
    await service.push('manual');
    const third = dataOf(await service.ignore());
    expect(third.ignored).toBe(3);
    expect(third.message).toContain('频率已自动降低');

    await service.push('manual');
    dataOf(await service.ignore());
    await service.push('manual');
    const fifth = dataOf(await service.ignore());
    expect(fifth.ignored).toBe(5);
    expect(fifth.message).toContain('今日通知已自动暂停');
    expect(fifth.status.pause).toBe('today');

    const resumed = dataOf(await service.resume());
    expect(resumed.pause).toBe('');
    expect(resumed.settings.pausedToday).toBe(false);
    expect(resumed.settings.consecutiveIgnore).toBe(0);
    expect(resumed.nextAt).toBeGreaterThan(Date.now());
  });

  it('首次 tick 只初始化下一次时间，不立即推送；到期后才推送', async () => {
    const db = getTapinDatabase();
    await ensureLocalDatabase();
    const { service } = makeService();

    const initialized = dataOf(await service.tick());
    expect(initialized.pushed).toBe(false);
    expect(initialized.reason).toBe('initialize');
    const settings = (await db.state.get(STATE_KEYS.settings))?.value as {
      notif: { nextAt: number };
    };
    expect(settings.notif.nextAt).toBeGreaterThan(Date.now());

    const stored = (await db.state.get(STATE_KEYS.settings))!.value as {
      notif: Record<string, unknown>;
    };
    stored.notif.nextAt = Date.now() - 1;
    await db.state.put({ key: STATE_KEYS.settings, value: stored, updatedAt: Date.now() });

    const due = dataOf(await service.tick());
    expect(due.pushed).toBe(true);
    expect(due.current?.status).toBe('pending');
  });

  it('暂停今日、稍后提醒与设置写入都落到真实设置', async () => {
    const { service } = makeService();
    await service.push('manual');

    const snoozed = dataOf(await service.snooze(10));
    expect(snoozed.current?.status).toBe('snoozed');
    expect(snoozed.pause).toBe('snooze');
    expect(snoozed.resumeAt).toBeGreaterThan(Date.now());

    const paused = dataOf(await service.pauseToday());
    expect(paused.pause).toBe('today');
    expect(paused.settings.pausedToday).toBe(true);

    const patched = dataOf(await service.patchSettings({ intervalMin: 1, startHour: 8, endHour: 23 }));
    expect(patched.settings.intervalMin).toBe(5);
    expect(patched.settings.startHour).toBe(8);
    expect(patched.settings.endHour).toBe(23);

    const disabled = dataOf(await service.patchSettings({ enabled: false }));
    expect(disabled.settings.enabled).toBe(false);
    expect(disabled.pause).toBe('off');
  });

  it('权限请求转发给平台服务并返回最新能力', async () => {
    const { service, platform } = makeService();
    const status = dataOf(await service.requestPermission());
    expect(platform.requestPermission).toHaveBeenCalledTimes(1);
    expect(status.capability.permission).toBe('granted');
    expect(status.capability.background).toBe(false);
  });
});

describe('原生通知回复合并', () => {
  const reply = () => {
    const at = Date.now();
    return {
      taskId: 'ntf-test-1',
      wordId: 'ja-1',
      lang: 'ja',
      questionType: 'meaning',
      optionId: 'A',
      correctAnswerId: 'A',
      correct: true,
      shownAt: at - 5000,
      answeredAt: at
    };
  };

  it('同一回复合并两次只记一次统计与事件', async () => {
    const { service } = makeService();
    const first = dataOf(await service.applyNativeReply!(reply()));
    expect(first.applied).toBe(true);
    expect(dataOf(await service.status()).today.answered).toBe(1);

    const second = dataOf(await service.applyNativeReply!(reply()));
    expect(second.applied).toBe(false);
    expect(dataOf(await service.status()).today.answered).toBe(1);

    const events = await getTapinDatabase().events.toArray();
    expect(events.filter((event) => event.idempotencyKey === 'notification:ntf-test-1')).toHaveLength(1);
    const outbox = await getTapinDatabase().syncOutbox.toArray();
    expect(outbox.filter((row) => row.idempotencyKey === 'notification:ntf-test-1')).toHaveLength(1);
  });

  it('原生回复缺少 taskId 时返回明确错误而不是静默成功', async () => {
    const { service } = makeService();
    const result = await service.applyNativeReply!({ ...reply(), taskId: '' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.code).toBe('NOTIFICATION_INVALID_REPLY');
  });

  it('原生壳内 Web 定时调度停止，避免与系统通知双重提醒', async () => {
    vi.stubGlobal('window', {
      WF: makeWF(),
      Capacitor: { isNativePlatform: () => true }
    });
    const { service } = makeService();
    const ticked = dataOf(await service.tick());
    expect(ticked.pushed).toBe(false);
    expect(ticked.reason).toBe('native-managed');
    const pushed = dataOf(await service.push('schedule'));
    expect(pushed.reason).toBe('native-managed');
  });
});
