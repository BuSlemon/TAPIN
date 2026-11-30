/* 数据库就绪与一次性迁移的共享入口。
 * storage 与 review 都通过这里确保 Dexie 已打开、旧数据只迁移一次。
 */

import { getLegacyWF } from '../../legacy/types';
import { getTapinDatabase } from './database';
import { migrateLegacySnapshot, type LegacyMigrationReport } from './migration';
import { LEGACY_STORAGE_KEY } from './schema';

let migrationPromise: Promise<LegacyMigrationReport> | null = null;
let lastReport: LegacyMigrationReport | null = null;

export function readLegacyRaw(): string | null {
  try {
    return localStorage.getItem(LEGACY_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function ensureLocalDatabase(force = false): Promise<LegacyMigrationReport> {
  const db = getTapinDatabase();
  if (!db.isOpen()) await db.open();
  if (force) migrationPromise = null;
  if (!migrationPromise) {
    const raw = readLegacyRaw();
    const fallback = getLegacyWF().Store.db();
    migrationPromise = migrateLegacySnapshot(db, {
      raw,
      sourceKey: LEGACY_STORAGE_KEY,
      fallback,
      force
    }).then(
      (report) => {
        lastReport = report;
        return report;
      },
      (err) => {
        migrationPromise = null;
        throw err;
      }
    );
  }
  return migrationPromise;
}

export function getLastMigrationReport(): LegacyMigrationReport | null {
  return lastReport;
}

export function setLastMigrationReport(report: LegacyMigrationReport | null): void {
  lastReport = report;
}

export function invalidateMigrationCache(): void {
  migrationPromise = null;
}
