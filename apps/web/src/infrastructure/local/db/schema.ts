/* Dexie 数据模型（Schema v5）。
 * 只保存用户产生的可变数据；静态词库仍由构建期资源提供。
 */

import type {
  AiChatCard,
  AiChatError,
  AiChatRole,
  AiMessageStatus
} from '../../../application/contracts/ai-chat';

export const DB_NAME = 'tapin.db';
export const DB_SCHEMA_VERSION = 5;

export const LEGACY_STORAGE_KEY = 'wordflow.db.v1';
export const MIGRATION_META_KEY = 'legacyMigration';
export const RESTORE_META_KEY = 'lastRestore';

export type Lang = 'ja' | 'en';

/** 低频复合状态；只在需要整体读取/写回时使用。 */
export interface StateRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface MetaRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface ProgressRecord {
  wordId: string;
  lang: string;
  state: string;
  mastery: number;
  formalAttempts: number;
  formalCorrect: number;
  formalWrong: number;
  notifAttempts: number;
  notifCorrect: number;
  notifWrong: number;
  streak: number;
  lastStudiedAt: number;
  lastReviewedAt: number;
  firstLearnedAt: number;
  subjective: number;
  starred: boolean;
  hidden: boolean;
  hiddenAt: number;
  wrongTypes: Record<string, number>;
  dueAt: number;
  avgMs: number;
  intervalDays?: number;
  lastNotifAt?: number;
  [key: string]: unknown;
}

export interface SessionItemRecord {
  wordId: string;
  kind: 'new' | 'review';
  submitted: boolean;
  correct: boolean | null;
  skipped: boolean;
  hintUsed: boolean;
  submittedAt: number | null;
  timeMs: number;
  choiceId: string | null;
  inputText: string | null;
  answerText: string;
  expGained: number;
  question: Record<string, unknown>;
  [key: string]: unknown;
}

export interface SessionRecord {
  id: string;
  lang: string;
  kind: 'new' | 'review';
  mode: string;
  dictId: string;
  date: string;
  startAt: number;
  finishedAt: number | null;
  settlementId: string | null;
  index: number;
  correctCount: number;
  wrongCount: number;
  skipCount: number;
  hintCount: number;
  combo: number;
  maxCombo: number;
  items: SessionItemRecord[];
  [key: string]: unknown;
}

export interface SettlementRecord {
  id: string;
  sessionId: string;
  lang: string;
  kind: string;
  date: string;
  dictId: string;
  formalCompletion: number;
  formalScore: number;
  formalGrade: string;
  correctCount: number;
  totalCount: number;
  wrongCount: number;
  skipped: number;
  hintCount: number;
  maxCombo: number;
  elapsedMs: number;
  fullCombo: boolean;
  finalScore: number;
  finalGrade: string;
  expGained: number;
  settled: boolean;
  createdAt: number;
  [key: string]: unknown;
}

export interface EventRecord {
  id: string;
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
  /* 统一事件信封（v1）。历史事件可能缺少以下字段，唯一索引会忽略无键记录。 */
  eventType?: string;
  schemaVersion?: number;
  userId?: string;
  deviceId?: string;
  occurredAt?: number;
  idempotencyKey?: string;
  [key: string]: unknown;
}

/** 同步待发队列：只入队不发送，阶段 6 接入后端后按发送结果清理。 */
export interface SyncOutboxRecord {
  eventId: string;
  idempotencyKey: string;
  type: string;
  createdAt: number;
  sentAt?: number;
  attempts: number;
  lastError?: string;
  [key: string]: unknown;
}

/** 同步游标：按 scope 保存最近一次成功拉取的游标。 */
export interface SyncCursorRecord {
  id: string;
  cursor: string;
  updatedAt: number;
  [key: string]: unknown;
}

export interface CustomWordRecord {
  id: string;
  lang: string;
  spelling: string;
  [key: string]: unknown;
}

export interface KbWordRecord {
  id: string;
  lang: string;
  spelling?: string;
  [key: string]: unknown;
}

/** 知识库素材；由旧库 state.kb.materials 拆分而来。 */
export interface KbMaterialRecord {
  id: string;
  sourceId: string;
  lang: string;
  kind: string;
  title: string;
  url: string;
  acquiredAt: number;
  text: string;
  [key: string]: unknown;
}

/** 知识库条目；payload 保留原始结构，页面与出题只读取需要的字段。 */
export interface KbItemRecord {
  id: string;
  type: string;
  lang: string;
  status: string;
  level?: string;
  payload: Record<string, unknown>;
  provenance?: Array<Record<string, unknown>>;
  checks?: Array<Record<string, unknown>>;
  materialIds?: string[];
  updatedAt?: number;
  createdAt?: number;
  virtual?: boolean;
  [key: string]: unknown;
}

/** 已生成的题目；服务端（本地）只保存通过结构校验的题目。 */
export interface KbQuestionRecord {
  id: string;
  itemId: string;
  type: string;
  lang: string;
  knowledgePoint: string;
  knowledgeLabel: string;
  stem: string;
  options: string[];
  answer: string;
  explanation: string;
  difficulty: string;
  reviewStatus: string;
  createdAt: number;
  [key: string]: unknown;
}

export interface KbTaskRecord {
  id: string;
  lang: string;
  title?: string;
  status: string;
  createdAt?: number;
  dueAt?: number;
  [key: string]: unknown;
}

/** 知识库低频运行状态：近义词收藏、辨析/测验统计、自动任务计划与来源状态。 */
export interface KbSynStateRow {
  key: string;
  value: unknown;
  updatedAt: number;
}

/** 联网辞书查询缓存：按「规范化查询 + 语言」缓存候选结果，带 TTL。 */
export interface DictRemoteCacheRecord {
  key: string;
  query: string;
  lang: string;
  candidates: Array<Record<string, unknown>>;
  providers: Array<Record<string, unknown>>;
  fetchedAt: number;
  expiresAt: number;
  [key: string]: unknown;
}

/** 联网候选快照：用户稍后可把候选写入个人词典，过期后仍可查看来源时间。 */
export interface DictCandidateRecord {
  id: string;
  queryKey: string;
  provider: string;
  title: string;
  subtitle: string;
  summary: string;
  url: string;
  kind: string;
  lang: string;
  matchedBy: string;
  crossChecked: boolean;
  sources: Array<Record<string, unknown>>;
  fetchedAt: number;
  expiresAt: number;
  importedEntryId?: string;
  [key: string]: unknown;
}

/** 外部检索源的运行状态与退避信息，避免持续请求已失败的源。 */
export interface DictProviderStateRecord {
  id: string;
  label: string;
  state: string;
  failCount: number;
  successCount: number;
  lastError: string;
  lastOkAt: number;
  disabledUntil: number;
  avgMs: number;
  updatedAt: number;
  [key: string]: unknown;
}

/** AI 对话会话：标题由首条用户消息生成，messageCount 便于列表展示。 */
export interface AiConversationRecord {
  id: string;
  title: string;
  lang: string;
  createdAt: number;
  updatedAt: number;
  messageCount: number;
  [key: string]: unknown;
}

export interface AiMessageRecord {
  id: string;
  conversationId: string;
  role: AiChatRole;
  content: string;
  status: AiMessageStatus;
  requestId: string;
  createdAt: number;
  updatedAt: number;
  error: AiChatError | null;
  cards: AiChatCard[];
  [key: string]: unknown;
}

/** 对话中的知识卡片；payload 保留 SearchHit 原样，便于 P2 直接复用。 */
export interface AiCardRecord {
  id: string;
  conversationId: string;
  messageId: string;
  type: string;
  payload: Record<string, unknown>;
  createdAt: number;
  [key: string]: unknown;
}

/** 学习笔记：P2 使用；本次只建表，避免后续再升版本。 */
export interface NoteRecord {
  id: string;
  kind: string;
  lang: string;
  source: string;
  title?: string;
  body?: string;
  tags: string[];
  createdAt: number;
  updatedAt: number;
  [key: string]: unknown;
}

export interface NoteLinkRecord {
  id: string;
  noteId: string;
  kind: string;
  refId: string;
  createdAt: number;
  [key: string]: unknown;
}

/** 学习队列：P2 使用；wordId 作为主键去重。 */
export interface StudyQueueRecord {
  wordId: string;
  lang: string;
  addedAt: number;
  noteId?: string;
  [key: string]: unknown;
}

export interface DataCounts {
  progress: number;
  sessions: number;
  settlements: number;
  events: number;
  customWords: number;
  kbWords: number;
  state: number;
}

export const EMPTY_COUNTS: DataCounts = {
  progress: 0,
  sessions: 0,
  settlements: 0,
  events: 0,
  customWords: 0,
  kbWords: 0,
  state: 0
};

/** 从旧库迁入 state 表的键；core 表已单独拆分的字段不再重复保存。 */
export const LEGACY_STATE_KEYS = [
  'settings',
  'plans',
  'queues',
  'reviewCfg',
  'exp',
  'streak',
  'achievements',
  'expLog',
  'interest',
  'prefs',
  'dailyMood',
  'freeStats',
  'recLog',
  'grammar',
  'notifHistory',
  'notifStats',
  'customDicts',
  'meta',
  'kb',
  'activeLang',
  'createdAt',
  'schemaVersion'
] as const;

export function isLang(value: unknown): value is Lang {
  return value === 'ja' || value === 'en';
}
