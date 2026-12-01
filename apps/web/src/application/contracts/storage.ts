/* 存储服务契约。
 * 本地实现使用 Dexie(IndexedDB) 作为唯一可信数据源；
 * 旧 localStorage 数据仅在一次性迁移时读取。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';
import type { AiProviderId } from './ai';
import type { SpeechSettings } from './speech';

export interface AppSettings {
  dailyNew: number;
  dailyReview: number;
  order: string;
  extraStageEnabled: boolean;
  animation: 'full' | 'reduced';
  backgroundFx: boolean;
  fontScale: number;
  profile: { name: string };
  questionRatio: Record<string, number>;
  sfx: { enabled: boolean; volume: number; combo: boolean; result: boolean; haptic: boolean };
  /** 朗读口音与语速；单词、例句与情景训练共用。 */
  speech: SpeechSettings;
  notif: {
    enabled: boolean;
    intervalMin: number;
    startHour: number;
    endHour: number;
    dnd: boolean;
    pausedToday: boolean;
    pausedUntil: number;
    consecutiveIgnore: number;
    lastPushAt: number;
    nextAt: number;
  };
  ai: { endpoint: string; enabled: boolean; provider: AiProviderId; model: string };
}

export interface DatabaseCounts {
  progress: number;
  sessions: number;
  settlements: number;
  events: number;
  customWords: number;
  kbWords: number;
  state: number;
}

export type DatabaseMigrationStatus =
  | 'pending'
  | 'migrated'
  | 'already-migrated'
  | 'no-legacy-data'
  | 'source-changed';

export interface DatabaseStatus {
  backend: 'dexie';
  name: string;
  schemaVersion: number;
  ready: boolean;
  sourceKey: string;
  legacyAvailable: boolean;
  legacyBytes: number;
  migrationStatus: DatabaseMigrationStatus;
  migratedAt: number | null;
  counts: DatabaseCounts;
}

export interface LegacyMigrationResult {
  status: DatabaseMigrationStatus;
  sourceKey: string;
  legacyAvailable: boolean;
  sourceBytes: number;
  sourceChecksum: string;
  migratedAt: number | null;
  counts: DatabaseCounts;
  previousChecksum?: string;
}

export interface StorageOverview {
  backend: 'dexie';
  databaseName: string;
  schemaVersion: number;
  createdAt: number;
  activeLang: string;
  migrationStatus: DatabaseMigrationStatus;
  legacyAvailable: boolean;
  words: { ja: number; en: number; total: number };
  progressCount: number;
  sessionCount: number;
  settlementCount: number;
  eventCount: number;
  customWordCount: number;
}

export interface ExportPayload {
  payload: string;
  bytes: number;
  exportedAt?: number;
  counts?: DatabaseCounts;
}

export type RestoreMode = 'overwrite' | 'merge';

export interface RestoreResult {
  sourceKind: 'dexie-backup' | 'legacy-export';
  restoredAt: number;
  mode: RestoreMode;
  counts: DatabaseCounts;
}

export interface StorageService {
  readonly name: 'storage';

  /** 数据库与迁移状态；不会修改数据。 */
  database(): Promise<ApiResponse<DatabaseStatus>>;
  /** 执行（或重试）旧 localStorage → Dexie 迁移；默认幂等。 */
  migrateLegacy(options?: { force?: boolean }): Promise<ApiResponse<LegacyMigrationResult>>;
  overview(): Promise<ApiResponse<StorageOverview>>;
  settings(): Promise<ApiResponse<AppSettings>>;
  patchSettings(patch: Partial<AppSettings>): Promise<ApiResponse<AppSettings>>;
  flush(): Promise<ApiResponse<{ flushed: true }>>;
  /** 导出 Dexie 全量备份；exportData 为兼容别名。 */
  backup(): Promise<ApiResponse<ExportPayload>>;
  exportData(): Promise<ApiResponse<ExportPayload>>;
  /** 从备份恢复；校验通过后才替换或合并现有数据。 */
  restore(payload: string, mode?: RestoreMode): Promise<ApiResponse<RestoreResult>>;
  /** 清空学习数据（进度/会话/结算/事件/自定义词），保留设置与计划。 */
  reset(): Promise<ApiResponse<{ reset: true }>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
