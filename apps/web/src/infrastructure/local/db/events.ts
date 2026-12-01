/* 统一事件写入层：规范化信封、幂等去重、Outbox 入队。
 * 只允许本模块写 events 与 sync_outbox；页面与业务模块通过 appendEventSafe 调用。
 */

import type { TapinDatabase } from './database';
import type { EventRecord, MetaRow, SyncOutboxRecord } from './schema';

export const LOCAL_USER_ID = 'local-user';
export const EVENT_SCHEMA_VERSION = 1;
export const DEVICE_ID_META_KEY = 'deviceId';

export interface AppendEventInput {
  id?: string;
  eventType: string;
  sessionId: string;
  wordId: string;
  lang: string;
  kind: string;
  type: string;
  correct: boolean | null;
  skipped: boolean;
  hintUsed: boolean;
  timeMs: number;
  masteryBefore: number;
  masteryAfter: number;
  dueAt: number;
  at: number;
  source: string;
  idempotencyKey: string;
  [key: string]: unknown;
}

function createId(): string {
  const cryptoApi = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto : null;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 设备标识懒创建并持久化到 meta；同一数据库内保持不变。 */
export async function ensureDeviceId(db: TapinDatabase): Promise<string> {
  const row = (await db.meta.get(DEVICE_ID_META_KEY)) as MetaRow | undefined;
  const existing = row && typeof row.value === 'string' ? row.value : '';
  if (existing) return existing;
  const created = createId();
  await db.meta.put({ key: DEVICE_ID_META_KEY, value: created, updatedAt: Date.now() });
  return created;
}

/**
 * 追加一条事件并在同一事务内写入 Outbox。
 * 幂等键已存在时返回既有事件，不重复入队。
 */
export async function appendEvent(
  db: TapinDatabase,
  input: AppendEventInput
): Promise<EventRecord> {
  const key = String(input.idempotencyKey || '').trim();
  if (!key) throw new Error('事件缺少 idempotencyKey');
  const at = Number.isFinite(input.at) ? input.at : Date.now();
  const eventId = input.id ? String(input.id) : `ev-${key}`;

  return db.transaction('rw', [db.events, db.syncOutbox, db.meta], async () => {
    const existing = await db.events.where('idempotencyKey').equals(key).first();
    if (existing) return existing;

    const deviceId = await ensureDeviceId(db);
    const event: EventRecord = {
      ...input,
      id: eventId,
      eventType: input.eventType,
      schemaVersion: EVENT_SCHEMA_VERSION,
      userId: LOCAL_USER_ID,
      deviceId,
      occurredAt: at,
      at,
      idempotencyKey: key
    };
    await db.events.add(event);

    const outbox: SyncOutboxRecord = {
      eventId,
      idempotencyKey: key,
      type: input.eventType,
      createdAt: Date.now(),
      attempts: 0
    };
    await db.syncOutbox.add(outbox);
    return event;
  });
}

/**
 * 业务写入路径使用的安全版本：事件失败只告警，不阻断答题主流程。
 * 注意：调用方事务必须包含 events / sync_outbox / meta，否则 Dexie 会拒绝嵌套事务。
 */
export async function appendEventSafe(
  db: TapinDatabase,
  input: AppendEventInput
): Promise<EventRecord | null> {
  try {
    return await appendEvent(db, input);
  } catch (error) {
    console.warn(
      `[tapin][events] 事件写入失败（不影响业务主流程）：${input.idempotencyKey}`,
      error
    );
    return null;
  }
}
