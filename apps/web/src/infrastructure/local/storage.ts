/* 存储服务本地适配器：Dexie(IndexedDB) 为唯一可信数据源。
 * 旧 localStorage 仅作为自定义词的运行时索引缓存（旧 Store 依赖它完成搜索与出题），
 * 由启动对齐、恢复备份与重置统一回填或清理，不再作为可信数据来源。
 */

import { ok, type ApiResponse } from '../../shared/api';
import type {
  AppSettings,
  DatabaseStatus,
  ExportPayload,
  LegacyMigrationResult,
  RestoreMode,
  RestoreResult,
  StorageOverview,
  StorageService
} from '../../application/contracts/storage';
import type { ServiceHealth } from '../../application/contracts/health';
import { DEFAULT_SPEECH_SETTINGS, clampSpeechRate } from '../../application/contracts/speech';
import { DEFAULT_DISPLAY_NAME } from '@tapin/core/account';
import { getLegacyWF } from '../legacy/types';
import { guardAsync, numberRecord, text, num } from './guard';
import { getTapinDatabase } from './db/database';
import {
  countAll,
  exportBackup,
  readMigrationRecord,
  restoreBackup,
  type LegacyMigrationReport
} from './db/migration';
import { LEGACY_STORAGE_KEY, DB_NAME, DB_SCHEMA_VERSION } from './db/schema';
import {
  clearLegacyCustomWords,
  listCustomWords,
  replaceLegacyCustomWords
} from './db/custom-words';
import {
  ensureLocalDatabase,
  getLastMigrationReport,
  invalidateMigrationCache,
  readLegacyRaw,
  setLastMigrationReport
} from './db/ready';
import { getActiveLang, getState, setState, STATE_KEYS } from './db/state-repository';

const MODULE = 'storage';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function normalizeSettings(raw: Record<string, unknown>): AppSettings {
  const profile = asRecord(raw.profile);
  const sfx = asRecord(raw.sfx);
  const speech = asRecord(raw.speech);
  const notif = asRecord(raw.notif);
  const ai = asRecord(raw.ai);
  return {
    dailyNew: num(raw.dailyNew, 10),
    dailyReview: num(raw.dailyReview, 5),
    order: text(raw.order) || 'sequential',
    extraStageEnabled: raw.extraStageEnabled !== false,
    animation: raw.animation === 'reduced' ? 'reduced' : 'full',
    backgroundFx: raw.backgroundFx !== false,
    fontScale: num(raw.fontScale, 1),
    profile: { name: text(profile.name) || DEFAULT_DISPLAY_NAME },
    questionRatio: numberRecord(raw.questionRatio),
    sfx: {
      enabled: sfx.enabled !== false,
      volume: num(sfx.volume, 0.7),
      combo: sfx.combo !== false,
      result: sfx.result !== false,
      haptic: sfx.haptic !== false
    },
    speech: {
      accent: speech.accent === 'uk' ? 'uk' : 'us',
      rate: clampSpeechRate(speech.rate, DEFAULT_SPEECH_SETTINGS.rate)
    },
    notif: {
      enabled: notif.enabled !== false,
      intervalMin: num(notif.intervalMin, 60),
      startHour: num(notif.startHour, 9),
      endHour: num(notif.endHour, 22),
      dnd: notif.dnd === true,
      pausedToday: notif.pausedToday === true,
      pausedUntil: num(notif.pausedUntil),
      consecutiveIgnore: num(notif.consecutiveIgnore),
      lastPushAt: num(notif.lastPushAt),
      nextAt: num(notif.nextAt)
    },
    ai: {
      endpoint: text(ai.endpoint),
      enabled: ai.enabled === true,
      provider:
        ai.provider === 'openai-compatible'
          ? 'openai-compatible'
          : text(ai.endpoint)
            ? 'openai-compatible'
            : 'none',
      model: text(ai.model)
    }
  };
}

function mergeSettings(base: AppSettings, patch: Partial<AppSettings>): AppSettings {
  const merged: AppSettings = { ...base, ...patch };
  const nested = ['profile', 'sfx', 'speech', 'notif', 'ai', 'questionRatio'] as const;
  for (const key of nested) {
    if (patch[key] && typeof patch[key] === 'object') {
      merged[key] = { ...(base[key] as object), ...(patch[key] as object) } as never;
    }
  }
  return normalizeSettings(merged as unknown as Record<string, unknown>);
}

function mapStatus(report: LegacyMigrationReport | null): DatabaseStatus['migrationStatus'] {
  if (!report) return 'pending';
  return report.status;
}

const ensureMigrated = ensureLocalDatabase;

export function createLocalStorageService(): StorageService {
  return {
    name: 'storage',

    database(): Promise<ApiResponse<DatabaseStatus>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        const report = await ensureMigrated();
        const record = await readMigrationRecord(db);
        const counts = await countAll(db);
        return ok<DatabaseStatus>(MODULE, {
          backend: 'dexie',
          name: db.name || DB_NAME,
          schemaVersion: DB_SCHEMA_VERSION,
          ready: db.isOpen(),
          sourceKey: LEGACY_STORAGE_KEY,
          legacyAvailable: report.legacyAvailable,
          legacyBytes: report.sourceBytes,
          migrationStatus: mapStatus(report),
          migratedAt: record?.migratedAt ?? report.migratedAt,
          counts
        });
      });
    },

    migrateLegacy(options?: { force?: boolean }): Promise<ApiResponse<LegacyMigrationResult>> {
      return guardAsync(MODULE, async () => {
        const report = await ensureMigrated(options?.force === true);
        return ok<LegacyMigrationResult>(MODULE, {
          status: report.status,
          sourceKey: report.sourceKey,
          legacyAvailable: report.legacyAvailable,
          sourceBytes: report.sourceBytes,
          sourceChecksum: report.sourceChecksum,
          migratedAt: report.migratedAt,
          counts: report.counts,
          previousChecksum: report.previousChecksum
        });
      });
    },

    overview(): Promise<ApiResponse<StorageOverview>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        const wf = getLegacyWF();
        const report = await ensureMigrated();
        const counts = await countAll(db);
        const words = wf.Store.allWords();
        const countLang = (lang: string): number => words.filter((word) => word.lang === lang).length;
        const ja = countLang('ja');
        const en = countLang('en');
        const createdAt = (await getState<number>(db, STATE_KEYS.createdAt)) ?? 0;
        return ok<StorageOverview>(MODULE, {
          backend: 'dexie',
          databaseName: db.name || DB_NAME,
          schemaVersion: DB_SCHEMA_VERSION,
          createdAt,
          activeLang: await getActiveLang(db),
          migrationStatus: mapStatus(report),
          legacyAvailable: report.legacyAvailable,
          words: { ja, en, total: words.length },
          progressCount: counts.progress,
          sessionCount: counts.sessions,
          settlementCount: counts.settlements,
          eventCount: counts.events,
          customWordCount: counts.customWords
        });
      });
    },

    settings(): Promise<ApiResponse<AppSettings>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureMigrated();
        const raw = await getState<Record<string, unknown>>(db, STATE_KEYS.settings);
        return ok(MODULE, normalizeSettings(raw ?? {}));
      });
    },

    patchSettings(patch: Partial<AppSettings>): Promise<ApiResponse<AppSettings>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureMigrated();
        const raw = await getState<Record<string, unknown>>(db, STATE_KEYS.settings);
        const updated = mergeSettings(normalizeSettings(raw ?? {}), patch);
        await setState(db, STATE_KEYS.settings, updated);
        return ok(MODULE, updated);
      });
    },

    flush(): Promise<ApiResponse<{ flushed: true }>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureMigrated();
        if (!db.isOpen()) await db.open();
        return ok(MODULE, { flushed: true });
      });
    },

    backup(): Promise<ApiResponse<ExportPayload>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureMigrated();
        const result = await exportBackup(db);
        return ok<ExportPayload>(MODULE, {
          payload: result.payload,
          bytes: result.bytes,
          exportedAt: result.exportedAt,
          counts: result.counts
        });
      });
    },

    exportData(): Promise<ApiResponse<ExportPayload>> {
      return this.backup();
    },

    restore(payload: string, mode: RestoreMode = 'overwrite'): Promise<ApiResponse<RestoreResult>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureMigrated();
        const result = await restoreBackup(db, payload, mode);
        // restoreBackup 只写 Dexie；回填旧运行时缓存后，恢复的自定义词才能立即搜索与学习。
        replaceLegacyCustomWords(getLegacyWF().Store, await listCustomWords(db));
        invalidateMigrationCache();
        setLastMigrationReport({
          status: 'already-migrated',
          sourceKey: 'restore',
          legacyAvailable: readLegacyRaw() !== null,
          sourceBytes: 0,
          sourceChecksum: 'restored',
          sourceSchemaVersion: null,
          migratedAt: result.restoredAt,
          counts: result.counts
        });
        return ok<RestoreResult>(MODULE, result);
      });
    },

    reset(): Promise<ApiResponse<{ reset: true }>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        await ensureMigrated();
        // 旧运行时缓存必须一并清空，否则重置后自定义词仍可被搜索与学习。
        clearLegacyCustomWords(getLegacyWF().Store);
        await db.transaction(
          'rw',
          [db.progress, db.sessions, db.settlements, db.events, db.customWords, db.kbWords],
          async () => {
            await Promise.all([
              db.progress.clear(),
              db.sessions.clear(),
              db.settlements.clear(),
              db.events.clear(),
              db.customWords.clear(),
              db.kbWords.clear()
            ]);
          }
        );
        return ok(MODULE, { reset: true });
      });
    },

    health(): Promise<ApiResponse<ServiceHealth>> {
      return guardAsync(MODULE, async () => {
        const db = getTapinDatabase();
        const checkedAt = new Date().toISOString();
        try {
          await ensureMigrated();
          const probeKey = '__tapin_health_probe__';
          await db.meta.put({ key: probeKey, value: checkedAt, updatedAt: Date.now() });
          await db.meta.delete(probeKey);
          const counts = await countAll(db);
          const report = getLastMigrationReport();
          const degraded = report?.status === 'source-changed';
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: degraded ? 'degraded' : 'ok',
            mode: 'local',
            detail: degraded
              ? 'IndexedDB 可写；检测到旧数据源变化，已保留现有数据未覆盖'
              : `IndexedDB 可写，迁移状态：${mapStatus(report)}`,
            checkedAt,
            metrics: {
              backend: 'dexie',
              database: db.name || DB_NAME,
              schemaVersion: DB_SCHEMA_VERSION,
              legacyAvailable: report?.legacyAvailable ?? false,
              ...counts
            }
          });
        } catch (err) {
          return ok<ServiceHealth>(MODULE, {
            service: MODULE,
            state: 'unavailable',
            mode: 'local',
            detail: `IndexedDB 不可用：${err instanceof Error ? err.message : String(err)}`,
            checkedAt,
            metrics: { backend: 'dexie', database: db.name || DB_NAME }
          });
        }
      });
    }
  };
}
