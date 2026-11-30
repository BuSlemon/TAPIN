/* Dexie 数据库实例。
 * 页面不得直接 import 本文件；只允许 infrastructure/local 内部使用。
 */

import Dexie, { type Table } from 'dexie';
import {
  DB_NAME,
  type AiCardRecord,
  type AiConversationRecord,
  type AiMessageRecord,
  type CustomWordRecord,
  type DictCandidateRecord,
  type DictProviderStateRecord,
  type DictRemoteCacheRecord,
  type EventRecord,
  type KbItemRecord,
  type KbMaterialRecord,
  type KbQuestionRecord,
  type KbSynStateRow,
  type KbTaskRecord,
  type KbWordRecord,
  type MetaRow,
  type NoteLinkRecord,
  type NoteRecord,
  type ProgressRecord,
  type SessionRecord,
  type SettlementRecord,
  type StateRow,
  type StudyQueueRecord,
  type SyncCursorRecord,
  type SyncOutboxRecord
} from './schema';
import { countKbSplit, KB_SPLIT_META_KEY, splitKbPayload } from './kb-split';

export class TapinDatabase extends Dexie {
  progress!: Table<ProgressRecord, string>;
  sessions!: Table<SessionRecord, string>;
  settlements!: Table<SettlementRecord, string>;
  events!: Table<EventRecord, string>;
  customWords!: Table<CustomWordRecord, string>;
  kbWords!: Table<KbWordRecord, string>;
  state!: Table<StateRow, string>;
  meta!: Table<MetaRow, string>;
  kbMaterials!: Table<KbMaterialRecord, string>;
  kbItems!: Table<KbItemRecord, string>;
  kbQuestions!: Table<KbQuestionRecord, string>;
  kbTasks!: Table<KbTaskRecord, string>;
  kbSynState!: Table<KbSynStateRow, string>;
  dictRemoteCache!: Table<DictRemoteCacheRecord, string>;
  dictCandidates!: Table<DictCandidateRecord, string>;
  dictProviderState!: Table<DictProviderStateRecord, string>;
  aiConversations!: Table<AiConversationRecord, string>;
  aiMessages!: Table<AiMessageRecord, string>;
  aiCards!: Table<AiCardRecord, string>;
  notes!: Table<NoteRecord, string>;
  noteLinks!: Table<NoteLinkRecord, string>;
  studyQueue!: Table<StudyQueueRecord, string>;

  /** 契约表名为 sync_outbox / sync_cursor；以 getter 暴露驼峰属性，避免两套命名。 */
  get syncOutbox(): Table<SyncOutboxRecord, string> {
    return this.table('sync_outbox');
  }

  get syncCursor(): Table<SyncCursorRecord, string> {
    return this.table('sync_cursor');
  }

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      progress: 'wordId, lang, state, dueAt, [lang+state], [lang+dueAt]',
      sessions: 'id, lang, kind, finishedAt, [lang+finishedAt]',
      settlements: 'id, sessionId, lang, createdAt',
      events: 'id, sessionId, wordId, lang, at, source',
      customWords: 'id, lang',
      kbWords: 'id, lang',
      state: 'key',
      meta: 'key'
    });
    this.version(2)
      .stores({
        kbMaterials: 'id, lang, sourceId',
        kbItems: 'id, lang, type, status, [lang+status]',
        kbQuestions: 'id, itemId, lang, type, reviewStatus, [lang+reviewStatus]',
        kbTasks: 'id, lang, status, dueAt',
        kbSynState: 'key'
      })
      .upgrade(async (tx) => {
        const stateRow = (await tx.table('state').get('kb')) as StateRow | undefined;
        const data = splitKbPayload(stateRow ? stateRow.value : null);
        if (!data) return;
        const now = Date.now();
        await Promise.all([
          data.materials.length
            ? tx.table('kbMaterials').bulkPut(data.materials)
            : Promise.resolve(),
          data.items.length ? tx.table('kbItems').bulkPut(data.items) : Promise.resolve(),
          data.questions.length
            ? tx.table('kbQuestions').bulkPut(data.questions)
            : Promise.resolve(),
          data.tasks.length ? tx.table('kbTasks').bulkPut(data.tasks) : Promise.resolve(),
          data.synState.length
            ? tx.table('kbSynState').bulkPut(
                data.synState.map((row) => ({ ...row, updatedAt: now }))
              )
            : Promise.resolve(),
          tx.table('meta').put({
            key: KB_SPLIT_META_KEY,
            value: countKbSplit(data),
            updatedAt: now
          })
        ]);
      });
    /* v3：事件统一信封 + 同步 Outbox / 游标。只新增表与索引，不重写历史行。 */
    this.version(3).stores({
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
      sync_cursor: 'id'
    });
    /* v4：辞书联网检索缓存 / 候选快照 / 检索源状态。只新增表，不改历史数据。 */
    this.version(4).stores({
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
    /* v5：AI 学习中心会话 / 卡片，并预建 P2 的笔记、关联、学习队列表。
     * 只新增表与索引，保留 v1-v4 定义与历史数据。 */
    this.version(5).stores({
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
      dictProviderState: '&id, state, disabledUntil, updatedAt',
      aiConversations: 'id, updatedAt, createdAt, lang',
      aiMessages: 'id, conversationId, createdAt, [conversationId+createdAt], role, status, requestId',
      aiCards: 'id, conversationId, messageId, type',
      notes: 'id, updatedAt, createdAt, kind, lang, source, *tags',
      noteLinks: 'id, noteId, kind, refId, [noteId+kind]',
      studyQueue: 'wordId, lang, addedAt, noteId, [lang+addedAt]'
    });
  }
}

let instance: TapinDatabase | null = null;

/** 应用级单例；测试可传独立库名隔离数据。 */
export function getTapinDatabase(): TapinDatabase {
  if (!instance) instance = new TapinDatabase();
  return instance;
}

export async function closeTapinDatabase(): Promise<void> {
  if (!instance) return;
  const current = instance;
  instance = null;
  current.close();
}

/** 清空全部业务表，保留数据库结构；供重置与测试使用。 */
export async function clearAllTables(db: TapinDatabase): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.progress,
      db.sessions,
      db.settlements,
      db.events,
      db.customWords,
      db.kbWords,
      db.state,
      db.meta,
      db.kbMaterials,
      db.kbItems,
      db.kbQuestions,
      db.kbTasks,
      db.kbSynState,
      db.syncOutbox,
      db.syncCursor,
      db.dictRemoteCache,
      db.dictCandidates,
      db.dictProviderState,
      db.aiConversations,
      db.aiMessages,
      db.aiCards,
      db.notes,
      db.noteLinks,
      db.studyQueue
    ],
    async () => {
      await Promise.all([
        db.progress.clear(),
        db.sessions.clear(),
        db.settlements.clear(),
        db.events.clear(),
        db.customWords.clear(),
        db.kbWords.clear(),
        db.state.clear(),
        db.meta.clear(),
        db.kbMaterials.clear(),
        db.kbItems.clear(),
        db.kbQuestions.clear(),
        db.kbTasks.clear(),
        db.kbSynState.clear(),
        db.syncOutbox.clear(),
        db.syncCursor.clear(),
        db.dictRemoteCache.clear(),
        db.dictCandidates.clear(),
        db.dictProviderState.clear(),
        db.aiConversations.clear(),
        db.aiMessages.clear(),
        db.aiCards.clear(),
        db.notes.clear(),
        db.noteLinks.clear(),
        db.studyQueue.clear()
      ]);
    }
  );
}
