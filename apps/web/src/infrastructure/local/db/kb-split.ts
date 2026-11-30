/* 旧库 state.kb 整包 → 规范化表的拆分逻辑。
 * 只做结构转换：非法题目（选项不足/答案不在选项中）会被丢弃，不伪造数据。
 */

import type { TapinDatabase } from './database';
import type {
  KbItemRecord,
  KbMaterialRecord,
  KbQuestionRecord,
  KbSynStateRow,
  KbTaskRecord
} from './schema';

export const KB_SPLIT_META_KEY = 'kbSplit';
export const KB_LIMITS = {
  materials: 40,
  items: 240,
  questions: 400,
  tasks: 200
} as const;

export const KB_SYN_STATE_KEYS = ['synFav', 'synStats', 'quizStats', 'schedule', 'sources'] as const;

export interface KbSplitData {
  materials: KbMaterialRecord[];
  items: KbItemRecord[];
  questions: KbQuestionRecord[];
  tasks: KbTaskRecord[];
  synState: Array<{ key: string; value: unknown }>;
  droppedQuestions: number;
}

export interface KbSplitResult {
  materials: number;
  items: number;
  questions: number;
  tasks: number;
  synState: number;
  droppedQuestions: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value == null ? '' : String(value);
}

function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value)) return Object.keys(value).map((key) => value[key]);
  return [];
}

function toMaterials(raw: unknown): KbMaterialRecord[] {
  return toArray(raw)
    .map((entry, index) => {
      if (!isRecord(entry)) return null;
      const id = text(entry.id) || `mat-legacy-${index}`;
      return {
        ...entry,
        id,
        sourceId: text(entry.sourceId),
        lang: text(entry.lang) || 'ja',
        kind: text(entry.kind) || 'article',
        title: text(entry.title) || '未命名素材',
        url: text(entry.url),
        acquiredAt: typeof entry.acquiredAt === 'number' ? entry.acquiredAt : 0,
        text: text(entry.text)
      } as KbMaterialRecord;
    })
    .filter((entry): entry is KbMaterialRecord => entry !== null)
    .slice(0, KB_LIMITS.materials);
}

function toItems(raw: unknown): KbItemRecord[] {
  return toArray(raw)
    .map((entry) => {
      if (!isRecord(entry)) return null;
      const id = text(entry.id);
      if (!id) return null;
      return {
        ...entry,
        id,
        type: text(entry.type) || 'vocab',
        lang: text(entry.lang) || 'ja',
        status: text(entry.status) || 'pending',
        payload: isRecord(entry.payload) ? entry.payload : {},
        provenance: Array.isArray(entry.provenance)
          ? entry.provenance.filter(isRecord)
          : [],
        checks: Array.isArray(entry.checks) ? entry.checks.filter(isRecord) : [],
        materialIds: Array.isArray(entry.materialIds)
          ? entry.materialIds.map((value) => text(value)).filter(Boolean)
          : [],
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
        createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : 0
      } as KbItemRecord;
    })
    .filter((entry): entry is KbItemRecord => entry !== null)
    .slice(0, KB_LIMITS.items);
}

function toQuestions(raw: unknown): { questions: KbQuestionRecord[]; dropped: number } {
  let dropped = 0;
  const questions: KbQuestionRecord[] = [];
  toArray(raw).forEach((entry) => {
    if (!isRecord(entry)) {
      dropped += 1;
      return;
    }
    const id = text(entry.id);
    const itemId = text(entry.itemId);
    const stem = text(entry.stem);
    const answer = text(entry.answer);
    const options = Array.isArray(entry.options)
      ? entry.options.map((option) => text(option)).filter(Boolean)
      : [];
    const unique = new Set(options);
    const valid =
      id &&
      itemId &&
      stem &&
      answer &&
      options.length >= 3 &&
      unique.size === options.length &&
      options.filter((option) => option === answer).length === 1;
    if (!valid) {
      dropped += 1;
      return;
    }
    questions.push({
      ...entry,
      id,
      itemId,
      type: text(entry.type) || 'kb-meaning',
      lang: text(entry.lang) || 'ja',
      knowledgePoint: text(entry.knowledgePoint) || itemId,
      knowledgeLabel: text(entry.knowledgeLabel) || itemId,
      stem,
      options,
      answer,
      explanation: text(entry.explanation),
      difficulty: text(entry.difficulty) || '未分级',
      reviewStatus: text(entry.reviewStatus) || 'ai-assisted',
      createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : 0
    });
  });
  return { questions: questions.slice(0, KB_LIMITS.questions), dropped };
}

function toTasks(raw: unknown): KbTaskRecord[] {
  return toArray(raw)
    .map((entry) => {
      if (!isRecord(entry)) return null;
      const id = text(entry.id);
      if (!id) return null;
      return {
        ...entry,
        id,
        lang: text(entry.lang) || 'ja',
        title: text(entry.title),
        status: text(entry.status) || 'queued',
        createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : 0,
        dueAt: typeof entry.dueAt === 'number' ? entry.dueAt : 0
      } as KbTaskRecord;
    })
    .filter((entry): entry is KbTaskRecord => entry !== null)
    .slice(0, KB_LIMITS.tasks);
}

/** 纯函数：把未知形状的 kb 整包拆成可入库的记录。 */
export function splitKbPayload(raw: unknown): KbSplitData | null {
  if (!isRecord(raw)) return null;
  const { questions, dropped } = toQuestions(raw.questions);
  const synState: Array<{ key: string; value: unknown }> = [];
  KB_SYN_STATE_KEYS.forEach((key) => {
    if (raw[key] !== undefined) synState.push({ key, value: raw[key] });
  });
  return {
    materials: toMaterials(raw.materials),
    items: toItems(raw.items),
    questions,
    tasks: toTasks(raw.tasks),
    synState,
    droppedQuestions: dropped
  };
}

export function countKbSplit(data: KbSplitData): KbSplitResult {
  return {
    materials: data.materials.length,
    items: data.items.length,
    questions: data.questions.length,
    tasks: data.tasks.length,
    synState: data.synState.length,
    droppedQuestions: data.droppedQuestions
  };
}

/** 在事务内用拆分结果替换知识库表；调用方负责事务。 */
export async function writeKbSplit(
  db: TapinDatabase,
  data: KbSplitData,
  now: number
): Promise<void> {
  await Promise.all([
    db.kbMaterials.clear(),
    db.kbItems.clear(),
    db.kbQuestions.clear(),
    db.kbTasks.clear(),
    db.kbSynState.clear()
  ]);
  await Promise.all([
    data.materials.length ? db.kbMaterials.bulkPut(data.materials) : Promise.resolve(),
    data.items.length ? db.kbItems.bulkPut(data.items) : Promise.resolve(),
    data.questions.length ? db.kbQuestions.bulkPut(data.questions) : Promise.resolve(),
    data.tasks.length ? db.kbTasks.bulkPut(data.tasks) : Promise.resolve(),
    data.synState.length
      ? db.kbSynState.bulkPut(
          data.synState.map((row) => ({ ...row, updatedAt: now }) as KbSynStateRow)
        )
      : Promise.resolve(),
    db.meta.put({
      key: KB_SPLIT_META_KEY,
      value: countKbSplit(data),
      updatedAt: now
    })
  ]);
}

/**
 * 从 state.kb 重新拆分知识库表。
 * - 旧库升级后调用一次；
 * - 备份恢复/重置后调用，保证表与 state 同步；
 * - 没有任何 kb 数据时清空表，避免残留。
 */
export async function splitKbState(
  db: TapinDatabase,
  now: number = Date.now()
): Promise<KbSplitResult> {
  const row = await db.state.get('kb');
  const data = splitKbPayload(row ? row.value : null) ?? {
    materials: [],
    items: [],
    questions: [],
    tasks: [],
    synState: [],
    droppedQuestions: 0
  };
  const report = countKbSplit(data);
  await db.transaction(
    'rw',
    [db.kbMaterials, db.kbItems, db.kbQuestions, db.kbTasks, db.kbSynState, db.meta],
    async () => {
      await writeKbSplit(db, data, now);
    }
  );
  return report;
}
