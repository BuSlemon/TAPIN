/* 一次性迁移、备份与恢复。
 * 所有清理/写入都在 Dexie 事务内完成；校验失败不会触碰现有数据。
 */

import type { TapinDatabase } from './database';
import {
  MIGRATION_META_KEY,
  RESTORE_META_KEY,
  type DataCounts,
  type MetaRow,
  type ProgressRecord,
  type SessionRecord,
  type SettlementRecord,
  type StateRow
} from './schema';
import {
  byteLengthOf,
  checksumOf,
  LocalDataError,
  normalizeLegacyDatabase,
  parseLegacySnapshot,
  type NormalizedLegacyData
} from './legacy-normalize';
import { splitKbState } from './kb-split';

export type MigrationStatus =
  | 'migrated'
  | 'already-migrated'
  | 'no-legacy-data'
  | 'source-changed';

export interface LegacyMigrationReport {
  status: MigrationStatus;
  sourceKey: string;
  legacyAvailable: boolean;
  sourceBytes: number;
  sourceChecksum: string;
  sourceSchemaVersion: number | null;
  migratedAt: number | null;
  counts: DataCounts;
  previousChecksum?: string;
}

interface LegacyMigrationRecord {
  version: 1;
  status: 'completed' | 'seeded' | 'restored';
  sourceKey: string;
  sourceBytes: number;
  sourceChecksum: string;
  sourceSchemaVersion: number;
  migratedAt: number;
  counts: DataCounts;
}

export interface ExportResult {
  payload: string;
  bytes: number;
  exportedAt: number;
  counts: DataCounts;
}

export interface RestoreReport {
  sourceKind: 'dexie-backup' | 'legacy-export';
  restoredAt: number;
  mode: RestoreMode;
  counts: DataCounts;
}

export type RestoreMode = 'overwrite' | 'merge';

function tablesOf(db: TapinDatabase) {
  return [
    db.progress,
    db.sessions,
    db.settlements,
    db.events,
    db.customWords,
    db.kbWords,
    db.state,
    db.meta,
    db.syncOutbox,
    db.syncCursor
  ];
}

export async function countAll(db: TapinDatabase): Promise<DataCounts> {
  const [progress, sessions, settlements, events, customWords, kbWords, state] = await Promise.all([
    db.progress.count(),
    db.sessions.count(),
    db.settlements.count(),
    db.events.count(),
    db.customWords.count(),
    db.kbWords.count(),
    db.state.count()
  ]);
  return { progress, sessions, settlements, events, customWords, kbWords, state };
}

function emptyCounts(): DataCounts {
  return { progress: 0, sessions: 0, settlements: 0, events: 0, customWords: 0, kbWords: 0, state: 0 };
}

export async function readMigrationRecord(
  db: TapinDatabase
): Promise<LegacyMigrationRecord | null> {
  const row = await db.meta.get(MIGRATION_META_KEY);
  if (!row || typeof row.value !== 'object' || row.value === null) return null;
  const value = row.value as Partial<LegacyMigrationRecord>;
  if (value.version !== 1) return null;
  return value as LegacyMigrationRecord;
}

async function writeNormalized(
  db: TapinDatabase,
  data: NormalizedLegacyData,
  now: number
): Promise<void> {
  await db.transaction('rw', tablesOf(db), async () => {
    await Promise.all([
      db.progress.clear(),
      db.sessions.clear(),
      db.settlements.clear(),
      db.events.clear(),
      db.customWords.clear(),
      db.kbWords.clear(),
      db.state.clear(),
      db.syncOutbox.clear(),
      db.syncCursor.clear()
    ]);
    await Promise.all([
      data.progress.length ? db.progress.bulkPut(data.progress) : Promise.resolve(),
      data.sessions.length ? db.sessions.bulkPut(data.sessions) : Promise.resolve(),
      data.settlements.length ? db.settlements.bulkPut(data.settlements) : Promise.resolve(),
      data.events.length ? db.events.bulkPut(data.events) : Promise.resolve(),
      data.customWords.length ? db.customWords.bulkPut(data.customWords) : Promise.resolve(),
      data.kbWords.length ? db.kbWords.bulkPut(data.kbWords) : Promise.resolve(),
      data.state.length
        ? db.state.bulkPut(data.state.map((item) => ({ ...item, updatedAt: now })))
        : Promise.resolve()
    ]);
  });
  await splitKbState(db, now);
}

async function putMigrationRecord(
  db: TapinDatabase,
  record: LegacyMigrationRecord
): Promise<void> {
  await db.meta.put({ key: MIGRATION_META_KEY, value: record, updatedAt: record.migratedAt });
}

/** 迁移旧 localStorage 快照。raw 为 null 表示浏览器中没有旧数据。 */
export async function migrateLegacySnapshot(
  db: TapinDatabase,
  options: {
    raw: string | null;
    sourceKey: string;
    fallback?: unknown;
    force?: boolean;
    now?: number;
  }
): Promise<LegacyMigrationReport> {
  const now = options.now ?? Date.now();
  const force = options.force === true;
  const existing = await readMigrationRecord(db);
  const sourceBytes = options.raw ? byteLengthOf(options.raw) : 0;
  const rawChecksum = options.raw ? checksumOf(options.raw) : '';

  if (options.raw) {
    if (existing && !force) {
      if (existing.status === 'restored') {
        return {
          status: 'already-migrated',
          sourceKey: options.sourceKey,
          legacyAvailable: true,
          sourceBytes,
          sourceChecksum: rawChecksum,
          sourceSchemaVersion: existing.sourceSchemaVersion,
          migratedAt: existing.migratedAt,
          counts: await countAll(db)
        };
      }
      if (existing.sourceChecksum === rawChecksum) {
        return {
          status: 'already-migrated',
          sourceKey: options.sourceKey,
          legacyAvailable: true,
          sourceBytes,
          sourceChecksum: rawChecksum,
          sourceSchemaVersion: existing.sourceSchemaVersion,
          migratedAt: existing.migratedAt,
          counts: await countAll(db)
        };
      }
      return {
        status: 'source-changed',
        sourceKey: options.sourceKey,
        legacyAvailable: true,
        sourceBytes,
        sourceChecksum: rawChecksum,
        sourceSchemaVersion: existing.sourceSchemaVersion,
        migratedAt: existing.migratedAt,
        counts: await countAll(db),
        previousChecksum: existing.sourceChecksum
      };
    }

    const data = parseLegacySnapshot(options.raw);
    await writeNormalized(db, data, now);
    const counts = await countAll(db);
    const record: LegacyMigrationRecord = {
      version: 1,
      status: 'completed',
      sourceKey: options.sourceKey,
      sourceBytes,
      sourceChecksum: rawChecksum,
      sourceSchemaVersion: data.sourceSchemaVersion,
      migratedAt: now,
      counts
    };
    await putMigrationRecord(db, record);
    return {
      status: 'migrated',
      sourceKey: options.sourceKey,
      legacyAvailable: true,
      sourceBytes,
      sourceChecksum: rawChecksum,
      sourceSchemaVersion: data.sourceSchemaVersion,
      migratedAt: now,
      counts
    };
  }

  if (existing) {
    return {
      status: 'already-migrated',
      sourceKey: options.sourceKey,
      legacyAvailable: false,
      sourceBytes: 0,
      sourceChecksum: '',
      sourceSchemaVersion: existing.sourceSchemaVersion,
      migratedAt: existing.migratedAt,
      counts: await countAll(db)
    };
  }

  let seeded: NormalizedLegacyData | null = null;
  if (options.fallback !== undefined) {
    try {
      seeded = normalizeLegacyDatabase(options.fallback);
    } catch {
      seeded = null;
    }
  }
  if (!seeded) {
    seeded = {
      sourceSchemaVersion: 2,
      activeLang: 'ja',
      progress: [],
      sessions: [],
      settlements: [],
      events: [],
      customWords: [],
      kbWords: [],
      state: [{ key: 'activeLang', value: 'ja' }]
    };
  }
  await writeNormalized(db, seeded, now);
  const counts = await countAll(db);
  const record: LegacyMigrationRecord = {
    version: 1,
    status: 'seeded',
    sourceKey: options.sourceKey,
    sourceBytes: 0,
    sourceChecksum: '',
    sourceSchemaVersion: seeded.sourceSchemaVersion,
    migratedAt: now,
    counts
  };
  await putMigrationRecord(db, record);
  return {
    status: 'no-legacy-data',
    sourceKey: options.sourceKey,
    legacyAvailable: false,
    sourceBytes: 0,
    sourceChecksum: '',
    sourceSchemaVersion: seeded.sourceSchemaVersion,
    migratedAt: now,
    counts
  };
}

interface BackupEnvelope {
  app: 'TAPIN';
  backend: 'dexie';
  schemaVersion: 1;
  exportedAt: number;
  data: {
    progress: unknown[];
    sessions: unknown[];
    settlements: unknown[];
    events: unknown[];
    customWords: unknown[];
    kbWords: unknown[];
    state: Array<{ key: string; value: unknown }>;
    meta: MetaRow[];
  };
}

export async function exportBackup(db: TapinDatabase): Promise<ExportResult> {
  const exportedAt = Date.now();
  const [progress, sessions, settlements, events, customWords, kbWords, state, meta] =
    await Promise.all([
      db.progress.toArray(),
      db.sessions.toArray(),
      db.settlements.toArray(),
      db.events.toArray(),
      db.customWords.toArray(),
      db.kbWords.toArray(),
      db.state.toArray(),
      db.meta.toArray()
    ]);
  const envelope: BackupEnvelope = {
    app: 'TAPIN',
    backend: 'dexie',
    schemaVersion: 1,
    exportedAt,
    data: {
      progress,
      sessions,
      settlements,
      events,
      customWords,
      kbWords,
      state: state.map((row) => ({ key: row.key, value: row.value })),
      meta
    }
  };
  const payload = JSON.stringify(envelope);
  return {
    payload,
    bytes: byteLengthOf(payload),
    exportedAt,
    counts: {
      progress: progress.length,
      sessions: sessions.length,
      settlements: settlements.length,
      events: events.length,
      customWords: customWords.length,
      kbWords: kbWords.length,
      state: state.length
    }
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 把 Dexie 备份信封还原成旧库形状，复用同一套校验与归一化逻辑。 */
function unwrapBackupEnvelope(parsed: unknown): {
  envelope: BackupEnvelope;
  legacyLike: Record<string, unknown>;
} | null {
  if (!isPlainObject(parsed) || parsed.backend !== 'dexie' || !isPlainObject(parsed.data)) {
    return null;
  }
  const data = parsed.data;
  const stateRows = Array.isArray(data.state) ? data.state : [];
  const legacyLike: Record<string, unknown> = {
    schemaVersion: 2,
    activeLang: 'ja',
    progress: {},
    sessions: {},
    settlements: {},
    events: Array.isArray(data.events) ? data.events : [],
    customWords: Array.isArray(data.customWords) ? data.customWords : [],
    kbWords: Array.isArray(data.kbWords) ? data.kbWords : []
  };
  for (const row of stateRows) {
    if (!isPlainObject(row) || typeof row.key !== 'string') continue;
    legacyLike[row.key] = row.value;
  }
  const byId = (rows: unknown[], field: string) => {
    const out: Record<string, unknown> = {};
    rows.forEach((row, index) => {
      if (!isPlainObject(row)) return;
      const id = typeof row[field] === 'string' && row[field] ? String(row[field]) : `restored-${index}`;
      out[id] = row;
    });
    return out;
  };
  legacyLike.progress = byId(Array.isArray(data.progress) ? data.progress : [], 'wordId');
  legacyLike.sessions = byId(Array.isArray(data.sessions) ? data.sessions : [], 'id');
  legacyLike.settlements = byId(Array.isArray(data.settlements) ? data.settlements : [], 'id');
  return { envelope: parsed as unknown as BackupEnvelope, legacyLike };
}

function numberOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** 学习记录新旧：以最近一次正式学习 / 复习 / leech 标记为准。 */
function progressRecency(row: ProgressRecord): number {
  return Math.max(
    numberOrZero(row.lastStudiedAt),
    numberOrZero(row.lastReviewedAt),
    numberOrZero(row.leechAt)
  );
}

function sessionRecency(row: SessionRecord): number {
  return Math.max(numberOrZero(row.finishedAt), numberOrZero(row.startAt));
}

function settlementRecency(row: SettlementRecord): number {
  return numberOrZero(row.createdAt);
}

export async function restoreBackup(
  db: TapinDatabase,
  payload: string,
  mode: RestoreMode = 'overwrite',
  now = Date.now()
): Promise<RestoreReport> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch (err) {
    throw new LocalDataError(
      'INVALID_BACKUP_JSON',
      `备份 JSON 解析失败：${err instanceof Error ? err.message : String(err)}`
    );
  }

  const unwrapped = unwrapBackupEnvelope(parsed);
  const sourceKind: RestoreReport['sourceKind'] = unwrapped ? 'dexie-backup' : 'legacy-export';
  const data = normalizeLegacyDatabase(unwrapped ? unwrapped.legacyLike : parsed);

  await db.transaction('rw', tablesOf(db), async () => {
    if (mode === 'merge') {
      const [progressRows, sessionRows, settlementRows, eventRows, stateRows] = await Promise.all([
        db.progress.toArray(),
        db.sessions.toArray(),
        db.settlements.toArray(),
        db.events.toArray(),
        db.state.toArray()
      ]);
      const progressById = new Map(progressRows.map((row) => [row.wordId, row]));
      const sessionById = new Map(sessionRows.map((row) => [row.id, row]));
      const settlementById = new Map(settlementRows.map((row) => [row.id, row]));
      const eventIds = new Set(eventRows.map((row) => row.id));
      const stateByKey = new Map(stateRows.map((row) => [row.key, row]));

      const progressToPut = data.progress.filter((incoming) => {
        const current = progressById.get(incoming.wordId);
        return !current || progressRecency(incoming) > progressRecency(current);
      });
      const sessionsToPut = data.sessions.filter((incoming) => {
        const current = sessionById.get(incoming.id);
        return !current || sessionRecency(incoming) > sessionRecency(current);
      });
      const settlementsToPut = data.settlements.filter((incoming) => {
        const current = settlementById.get(incoming.id);
        return !current || settlementRecency(incoming) > settlementRecency(current);
      });
      const eventsToPut = data.events.filter((incoming) => !eventIds.has(incoming.id));
      const stateToPut: StateRow[] = data.state
        .filter((incoming) => {
          const current = stateByKey.get(incoming.key);
          if (!current) return true;
          const incomingAt = numberOrZero(
            (incoming as unknown as { updatedAt?: unknown }).updatedAt
          );
          return incomingAt > numberOrZero(current.updatedAt);
        })
        .map((incoming) => ({ ...incoming, updatedAt: now }));

      await Promise.all([
        progressToPut.length ? db.progress.bulkPut(progressToPut) : Promise.resolve(),
        sessionsToPut.length ? db.sessions.bulkPut(sessionsToPut) : Promise.resolve(),
        settlementsToPut.length ? db.settlements.bulkPut(settlementsToPut) : Promise.resolve(),
        eventsToPut.length ? db.events.bulkPut(eventsToPut) : Promise.resolve(),
        data.customWords.length ? db.customWords.bulkPut(data.customWords) : Promise.resolve(),
        data.kbWords.length ? db.kbWords.bulkPut(data.kbWords) : Promise.resolve(),
        stateToPut.length ? db.state.bulkPut(stateToPut) : Promise.resolve()
      ]);
    } else {
      await Promise.all(tablesOf(db).map((table) => table.clear()));
      await Promise.all([
        data.progress.length ? db.progress.bulkPut(data.progress) : Promise.resolve(),
        data.sessions.length ? db.sessions.bulkPut(data.sessions) : Promise.resolve(),
        data.settlements.length ? db.settlements.bulkPut(data.settlements) : Promise.resolve(),
        data.events.length ? db.events.bulkPut(data.events) : Promise.resolve(),
        data.customWords.length ? db.customWords.bulkPut(data.customWords) : Promise.resolve(),
        data.kbWords.length ? db.kbWords.bulkPut(data.kbWords) : Promise.resolve(),
        data.state.length
          ? db.state.bulkPut(data.state.map((item) => ({ ...item, updatedAt: now })))
          : Promise.resolve()
      ]);
      if (unwrapped) {
        const metaRows = Array.isArray(unwrapped.envelope.data.meta)
          ? unwrapped.envelope.data.meta
              .filter((row): row is MetaRow => isPlainObject(row) && typeof row.key === 'string')
              .map((row) => ({
                key: row.key,
                value: row.value,
                updatedAt: typeof row.updatedAt === 'number' ? row.updatedAt : now
              }))
          : [];
        if (metaRows.length) await db.meta.bulkPut(metaRows);
      }
    }

    const existingMarker = await db.meta.get(MIGRATION_META_KEY);
    if (mode === 'overwrite' || !existingMarker) {
      const marker: LegacyMigrationRecord = {
        version: 1,
        status: 'restored',
        sourceKey: 'restore',
        sourceBytes: byteLengthOf(payload),
        sourceChecksum: 'restored',
        sourceSchemaVersion: data.sourceSchemaVersion,
        migratedAt: now,
        counts: emptyCounts()
      };
      await db.meta.put({ key: MIGRATION_META_KEY, value: marker, updatedAt: now });
    }
    await db.meta.put({
      key: RESTORE_META_KEY,
      value: { sourceKind, mode, restoredAt: now, sourceSchemaVersion: data.sourceSchemaVersion },
      updatedAt: now
    });
  });

  /* state.kb 是知识库的权威备份；恢复后重新拆分，避免表与 state 不一致。 */
  await splitKbState(db, now);
  return { sourceKind, restoredAt: now, mode, counts: await countAll(db) };
}
