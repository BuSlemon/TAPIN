/* 旧 localStorage 数据 → Dexie 记录的纯转换层。
 * 不读写数据库、不依赖 DOM，便于单元测试与恢复流程复用。
 */

import {
  LEGACY_STATE_KEYS,
  type CustomWordRecord,
  type EventRecord,
  type KbWordRecord,
  type ProgressRecord,
  type SessionItemRecord,
  type SessionRecord,
  type SettlementRecord
} from './schema';

export class LocalDataError extends Error {
  readonly code: string;
  readonly details?: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'LocalDataError';
    this.code = code;
    this.details = details;
  }
}

export interface NormalizedLegacyData {
  sourceSchemaVersion: number;
  activeLang: string;
  progress: ProgressRecord[];
  sessions: SessionRecord[];
  settlements: SettlementRecord[];
  events: EventRecord[];
  customWords: CustomWordRecord[];
  kbWords: KbWordRecord[];
  state: Array<{ key: string; value: unknown }>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  return isPlainObject(value) ? value : {};
}

function text(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  return String(value);
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function truthy(value: unknown): boolean {
  return value === true;
}

function langOf(value: unknown, fallback: string): string {
  return value === 'ja' || value === 'en' ? value : fallback;
}

/** FNV-1a 32 位校验和，用于判断旧数据源自上次迁移后是否发生变化。 */
export function checksumOf(source: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < source.length; i += 1) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function byteLengthOf(source: string): number {
  return new TextEncoder().encode(source).length;
}

function normalizeProgress(
  key: string,
  value: Record<string, unknown>,
  fallbackLang: string
): ProgressRecord {
  const wrongTypes: Record<string, number> = {};
  const rawWrongTypes = asRecord(value.wrongTypes);
  for (const [type, count] of Object.entries(rawWrongTypes)) {
    if (typeof count === 'number' && Number.isFinite(count)) wrongTypes[type] = count;
  }
  const state = value.state === 'learning' || value.state === 'mastered' ? value.state : 'new';
  return {
    ...value,
    wordId: text(value.wordId) || key,
    lang: langOf(value.lang, fallbackLang),
    state,
    mastery: num(value.mastery),
    formalAttempts: num(value.formalAttempts),
    formalCorrect: num(value.formalCorrect),
    formalWrong: num(value.formalWrong),
    notifAttempts: num(value.notifAttempts),
    notifCorrect: num(value.notifCorrect),
    notifWrong: num(value.notifWrong),
    streak: num(value.streak),
    lastStudiedAt: num(value.lastStudiedAt),
    lastReviewedAt: num(value.lastReviewedAt),
    firstLearnedAt: num(value.firstLearnedAt),
    subjective: num(value.subjective),
    starred: truthy(value.starred),
    hidden: truthy(value.hidden),
    hiddenAt: num(value.hiddenAt),
    wrongTypes,
    dueAt: num(value.dueAt),
    avgMs: num(value.avgMs)
  };
}

function normalizeItems(value: unknown): SessionItemRecord[] {
  if (!Array.isArray(value)) return [];
  const items: SessionItemRecord[] = [];
  value.forEach((raw) => {
    if (!isPlainObject(raw)) return;
    const question = asRecord(raw.question);
    const wordId = text(raw.wordId);
    if (!wordId) return;
    items.push({
      ...raw,
      wordId,
      kind: raw.kind === 'new' ? 'new' : 'review',
      submitted: truthy(raw.submitted),
      correct: typeof raw.correct === 'boolean' ? raw.correct : null,
      skipped: truthy(raw.skipped),
      hintUsed: truthy(raw.hintUsed),
      submittedAt: typeof raw.submittedAt === 'number' ? raw.submittedAt : null,
      timeMs: num(raw.timeMs),
      choiceId: typeof raw.choiceId === 'string' ? raw.choiceId : null,
      inputText: typeof raw.inputText === 'string' ? raw.inputText : null,
      answerText: text(raw.answerText),
      expGained: num(raw.expGained),
      question
    });
  });
  return items;
}

function normalizeSession(
  key: string,
  value: Record<string, unknown>,
  fallbackLang: string
): SessionRecord {
  return {
    ...value,
    id: text(value.id) || key,
    lang: langOf(value.lang, fallbackLang),
    kind: value.kind === 'review' ? 'review' : 'new',
    mode: text(value.mode) || 'legacy',
    dictId: text(value.dictId),
    date: text(value.date),
    startAt: num(value.startAt),
    finishedAt: typeof value.finishedAt === 'number' ? value.finishedAt : null,
    settlementId: typeof value.settlementId === 'string' ? value.settlementId : null,
    index: num(value.index),
    correctCount: num(value.correctCount),
    wrongCount: num(value.wrongCount),
    skipCount: num(value.skipCount),
    hintCount: num(value.hintCount),
    combo: num(value.combo),
    maxCombo: num(value.maxCombo),
    items: normalizeItems(value.items)
  };
}

function normalizeSettlement(
  key: string,
  value: Record<string, unknown>,
  fallbackLang: string
): SettlementRecord {
  return {
    ...value,
    id: text(value.id) || key,
    sessionId: text(value.sessionId),
    lang: langOf(value.lang, fallbackLang),
    kind: text(value.kind) || 'formal',
    date: text(value.date),
    dictId: text(value.dictId),
    formalCompletion: num(value.formalCompletion),
    formalScore: num(value.formalScore),
    formalGrade: text(value.formalGrade) || 'D',
    correctCount: num(value.correctCount),
    totalCount: num(value.totalCount),
    wrongCount: num(value.wrongCount),
    skipped: num(value.skipped),
    hintCount: num(value.hintCount),
    maxCombo: num(value.maxCombo),
    elapsedMs: num(value.elapsedMs),
    fullCombo: truthy(value.fullCombo),
    finalScore: num(value.finalScore),
    finalGrade: text(value.finalGrade) || 'D',
    expGained: num(value.expGained),
    settled: truthy(value.settled),
    createdAt: num(value.createdAt)
  };
}

function normalizeEvent(
  value: Record<string, unknown>,
  index: number,
  fallbackLang: string
): EventRecord | null {
  const wordId = text(value.wordId);
  if (!wordId) return null;
  return {
    ...value,
    id: text(value.id) || `legacy-evt-${index}`,
    sessionId: text(value.sessionId),
    wordId,
    lang: langOf(value.lang, fallbackLang),
    kind: text(value.kind) || 'legacy',
    type: text(value.type) || 'unknown',
    correct: typeof value.correct === 'boolean' ? value.correct : null,
    skipped: truthy(value.skipped),
    hintUsed: truthy(value.hintUsed),
    timeMs: num(value.timeMs),
    masteryBefore: num(value.masteryBefore),
    masteryAfter: num(value.masteryAfter),
    dueAt: num(value.dueAt),
    at: num(value.at),
    source: text(value.source) || 'legacy'
  };
}

/** 旧库可能是裸 DB，也可能是 Store.exportData() 的 { app, schemaVersion, db } 信封。 */
function unwrapLegacyPayload(input: unknown): Record<string, unknown> {
  if (!isPlainObject(input)) {
    throw new LocalDataError('INVALID_LEGACY_PAYLOAD', '旧数据不是有效对象');
  }
  if (isPlainObject(input.db)) return input.db as Record<string, unknown>;
  return input;
}

export function normalizeLegacyDatabase(input: unknown): NormalizedLegacyData {
  const db = unwrapLegacyPayload(input);
  const rawSchema = db.schemaVersion;
  if (typeof rawSchema !== 'number' || !Number.isFinite(rawSchema) || rawSchema < 1) {
    throw new LocalDataError('INVALID_LEGACY_SCHEMA', '旧数据缺少有效的 schemaVersion');
  }
  if (rawSchema > 2) {
    throw new LocalDataError(
      'UNSUPPORTED_LEGACY_SCHEMA',
      `旧数据版本 ${rawSchema} 高于当前支持的版本 2`
    );
  }

  const activeLang = langOf(db.activeLang, 'ja');
  const progress: ProgressRecord[] = [];
  const sessions: SessionRecord[] = [];
  const settlements: SettlementRecord[] = [];
  const events: EventRecord[] = [];
  const customWords: CustomWordRecord[] = [];
  const kbWords: KbWordRecord[] = [];

  for (const [key, value] of Object.entries(asRecord(db.progress))) {
    if (!isPlainObject(value)) continue;
    progress.push(normalizeProgress(key, value, activeLang));
  }
  for (const [key, value] of Object.entries(asRecord(db.sessions))) {
    if (!isPlainObject(value)) continue;
    sessions.push(normalizeSession(key, value, activeLang));
  }
  for (const [key, value] of Object.entries(asRecord(db.settlements))) {
    if (!isPlainObject(value)) continue;
    settlements.push(normalizeSettlement(key, value, activeLang));
  }
  if (Array.isArray(db.events)) {
    db.events.forEach((value, index) => {
      if (!isPlainObject(value)) return;
      const event = normalizeEvent(value, index, activeLang);
      if (event) events.push(event);
    });
  }
  if (Array.isArray(db.customWords)) {
    db.customWords.forEach((value, index) => {
      if (!isPlainObject(value)) return;
      customWords.push({
        ...value,
        id: text(value.id) || `legacy-custom-${index}`,
        lang: langOf(value.lang, activeLang),
        spelling: text(value.spelling)
      });
    });
  }
  if (Array.isArray(db.kbWords)) {
    db.kbWords.forEach((value, index) => {
      if (!isPlainObject(value)) return;
      kbWords.push({
        ...value,
        id: text(value.id) || `legacy-kb-${index}`,
        lang: langOf(value.lang, activeLang),
        spelling: text(value.spelling)
      });
    });
  }

  const state: Array<{ key: string; value: unknown }> = [];
  for (const key of LEGACY_STATE_KEYS) {
    if (key in db && db[key] !== undefined) state.push({ key, value: db[key] });
  }

  return {
    sourceSchemaVersion: rawSchema,
    activeLang,
    progress,
    sessions,
    settlements,
    events,
    customWords,
    kbWords,
    state
  };
}

export function parseLegacySnapshot(source: string): NormalizedLegacyData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (err) {
    throw new LocalDataError(
      'INVALID_LEGACY_JSON',
      `旧数据 JSON 解析失败：${err instanceof Error ? err.message : String(err)}`
    );
  }
  return normalizeLegacyDatabase(parsed);
}

export const LEGACY_CORE_TABLES = [
  'progress',
  'sessions',
  'settlements',
  'events',
  'customWords',
  'kbWords'
] as const;
