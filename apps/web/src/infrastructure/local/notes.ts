/* 本地笔记适配器（P2）：笔记、关联链接与学习队列全部落在 Dexie。
 * 页面不得直接访问本文件；只通过 NotesService 契约。
 */

import { ok } from '../../shared/api';
import type { KnowledgeHit } from '../../application/contracts/ai-chat';
import type { ServiceHealth } from '../../application/contracts/health';
import {
  NOTE_KINDS,
  type NoteDetail,
  type NoteFilter,
  type NoteKind,
  type NoteLinkInput,
  type NoteLinkKind,
  type NoteLinkView,
  type NoteSummary,
  type NotesService,
  type NotesStats,
  type NoteUpdateInput,
  type SaveAiCardInput,
  type SaveEntryInput,
  type StudyQueueItem
} from '../../application/contracts/notes';
import { getLegacyWF, type LegacyWord } from '../legacy/types';
import { ensureLocalDatabase } from './db/ready';
import { getTapinDatabase, type TapinDatabase } from './db/database';
import type { NoteLinkRecord, NoteRecord, StudyQueueRecord } from './db/schema';
import { guardAsync, num, text } from './guard';

const MODULE = 'notes';
const MAX_TAGS = 8;
const MAX_TAG_LENGTH = 12;
const TITLE_LENGTH = 24;
const EXCERPT_LENGTH = 120;
const DEFAULT_LANG = 'ja';

const KIND_SET = new Set<string>(NOTE_KINDS);
const LINK_KINDS: NoteLinkKind[] = ['entry', 'kbItem', 'aiMessage', 'aiCard', 'conversation'];

interface CodedError extends Error {
  code: string;
}

function codedError(code: string, message: string): CodedError {
  const error = new Error(message) as CodedError;
  error.code = code;
  return error;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeKind(value: unknown, fallback: NoteKind = 'manual'): NoteKind {
  return typeof value === 'string' && KIND_SET.has(value) ? (value as NoteKind) : fallback;
}

function normalizeLinkKind(value: unknown): NoteLinkKind | null {
  return typeof value === 'string' && (LINK_KINDS as string[]).includes(value)
    ? (value as NoteLinkKind)
    : null;
}

function normalizeTags(values: unknown): string[] {
  const list = Array.isArray(values) ? values : [];
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const tag = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= MAX_TAGS) break;
  }
  return tags;
}

function firstLine(content: string): string {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) || '';
}

function deriveTitle(content: string, fallback = '未命名笔记'): string {
  const line = firstLine(content);
  if (!line) return fallback;
  return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH)}…` : line;
}

function excerptOf(content: string): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  return flat.length > EXCERPT_LENGTH ? `${flat.slice(0, EXCERPT_LENGTH)}…` : flat;
}

function unique(list: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    const value = item.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

function tryLegacyWord(wordId: string): LegacyWord | null {
  try {
    return getLegacyWF().Store.word(wordId) || null;
  } catch {
    return null;
  }
}

function legacyPrimaryZh(word: LegacyWord | null): string {
  const senses = Array.isArray(word?.senses) ? word.senses : [];
  for (const sense of senses) {
    const zh = text(sense.defZh) || text(sense.zh);
    if (/[\u4e00-\u9fff]/.test(zh)) return zh;
  }
  return '';
}

function entryHref(entryId: string): string | undefined {
  return tryLegacyWord(entryId) ? `/word/${entryId}` : undefined;
}

function linkLabel(kind: NoteLinkKind, refId: string): string {
  switch (kind) {
    case 'entry':
      return '词条';
    case 'kbItem':
      return '知识库';
    case 'aiMessage':
      return 'AI 消息';
    case 'aiCard':
      return 'AI 卡片';
    case 'conversation':
      return 'AI 对话';
    default:
      return refId;
  }
}

function toLinkView(row: NoteLinkRecord): NoteLinkView | null {
  const kind = normalizeLinkKind(row.kind);
  if (!kind || !row.refId) return null;
  const label = text(row.label) || linkLabel(kind, row.refId);
  const href = text(row.href);
  return href ? { kind, refId: row.refId, label, href } : { kind, refId: row.refId, label };
}

function summaryOf(record: NoteRecord, linkCount: number): NoteSummary {
  const body = text(record.body);
  return {
    id: record.id,
    title: text(record.title) || deriveTitle(body),
    excerpt: excerptOf(body),
    kind: normalizeKind(record.kind),
    lang: text(record.lang) || DEFAULT_LANG,
    tags: normalizeTags(record.tags),
    source: text(record.source) || 'manual',
    createdAt: num(record.createdAt),
    updatedAt: num(record.updatedAt),
    linkCount
  };
}

async function detailOf(
  db: TapinDatabase,
  record: NoteRecord,
  duplicate = false
): Promise<NoteDetail> {
  const rows = await db.noteLinks.where('noteId').equals(record.id).toArray();
  const links = rows
    .sort((left, right) => num(left.createdAt) - num(right.createdAt))
    .map(toLinkView)
    .filter((link): link is NoteLinkView => link !== null);
  const detail: NoteDetail = {
    ...summaryOf(record, links.length),
    content: text(record.body),
    links
  };
  if (duplicate) detail.duplicate = true;
  return detail;
}

async function findByLink(
  db: TapinDatabase,
  kind: NoteLinkKind,
  refId: string
): Promise<NoteRecord | null> {
  const rows = await db.noteLinks.where('kind').equals(kind).toArray();
  const link = rows.find((row) => row.refId === refId);
  if (!link) return null;
  return (await db.notes.get(link.noteId)) || null;
}

function buildLinks(
  noteId: string,
  inputs: NoteLinkInput[],
  now: number
): NoteLinkRecord[] {
  const rows: NoteLinkRecord[] = [];
  const seen = new Set<string>();
  for (const input of inputs) {
    const kind = normalizeLinkKind(input.kind);
    const refId = text(input.refId).trim();
    if (!kind || !refId) continue;
    const key = `${kind}:${refId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const row: NoteLinkRecord = {
      id: uid('nl'),
      noteId,
      kind,
      refId,
      label: text(input.label) || linkLabel(kind, refId),
      createdAt: now
    };
    const href = text(input.href).trim();
    if (href) row.href = href;
    rows.push(row);
  }
  return rows;
}

async function createNote(
  db: TapinDatabase,
  note: NoteRecord,
  links: NoteLinkRecord[]
): Promise<void> {
  await db.transaction('rw', db.notes, db.noteLinks, async () => {
    await db.notes.put(note);
    if (links.length > 0) await db.noteLinks.bulkPut(links);
  });
}

function payloadZh(payload: Record<string, unknown>): string[] {
  const meanings: string[] = [text(payload.primaryZh)];
  const senses = Array.isArray(payload.senses) ? payload.senses : [];
  for (const raw of senses) {
    const sense = obj(raw);
    meanings.push(text(sense.zh) || text(sense.defZh));
  }
  return unique(meanings.filter((value) => /[\u4e00-\u9fff]/.test(value)));
}

interface BuiltCardNote {
  kind: NoteKind;
  title: string;
  body: string;
  lang: string;
  tags: string[];
}

function cardKind(type: string): NoteKind {
  switch (type) {
    case 'word':
      return 'word';
    case 'grammar':
      return 'grammar';
    case 'question':
      return 'question';
    case 'example':
      return 'example';
    default:
      return 'summary';
  }
}

function buildCardNote(input: SaveAiCardInput): BuiltCardNote {
  const payload = obj(input.card.payload);
  const type = text(input.card.type) || 'summary';
  const kind = cardKind(type);
  const lang = text(input.lang) || text(payload.lang) || DEFAULT_LANG;
  let title = '';
  const lines: string[] = [];

  if (kind === 'word') {
    const spelling = text(payload.spelling);
    const kana = text(payload.kana);
    const pos = text(payload.pos);
    const level = text(payload.level);
    const example = obj(payload.example);
    const exampleText = text(example.text);
    const exampleTrans = text(example.trans);
    title = `${spelling || text(payload.entryId)}${kana ? `（${kana}）` : ''}`;
    lines.push(
      [spelling, kana ? `（${kana}）` : '', pos, level].filter(Boolean).join(' · ')
    );
    const meanings = payloadZh(payload);
    if (meanings.length > 0) lines.push(`释义：${meanings.join('；')}`);
    if (exampleText) {
      lines.push(`例句：${exampleText}${exampleTrans ? `\n${exampleTrans}` : ''}`);
    }
  } else if (kind === 'grammar') {
    const name = text(payload.name) || text(payload.title);
    const meaning = text(payload.meaning);
    const formation = text(payload.formation) || text(payload.structure);
    const example = text(payload.example) || text(payload.exampleText);
    const explanation = text(payload.explanation);
    title = name;
    if (name) lines.push(name);
    if (meaning) lines.push(`含义：${meaning}`);
    if (formation) lines.push(`结构：${formation}`);
    if (example) lines.push(`例句：${example}`);
    if (explanation) lines.push(`解析：${explanation}`);
  } else if (kind === 'question') {
    const stem =
      text(payload.stem) ||
      text(payload.question) ||
      text(payload.prompt) ||
      text(payload.title);
    const answer = text(payload.answer) || text(payload.answerText);
    const explanation = text(payload.explanation) || text(payload.analysis);
    const options = Array.isArray(payload.options)
      ? payload.options
          .map((option) => (typeof option === 'string' ? option : text(obj(option).text)))
          .filter(Boolean)
      : [];
    title = stem;
    if (stem) lines.push(`题干：${stem}`);
    if (options.length > 0) lines.push(`选项：${options.join(' / ')}`);
    if (answer) lines.push(`答案：${answer}`);
    if (explanation) lines.push(`解析：${explanation}`);
  } else if (kind === 'example') {
    const sentence =
      text(payload.sentence) || text(payload.text) || text(payload.example);
    const translation = text(payload.translation) || text(payload.trans);
    const source = text(payload.source);
    title = sentence;
    if (sentence) lines.push(sentence);
    if (translation) lines.push(`译文：${translation}`);
    if (source) lines.push(`来源：${source}`);
  } else {
    const summaryTitle = text(payload.title) || text(payload.name);
    const body =
      text(payload.summary) ||
      text(payload.content) ||
      text(payload.text) ||
      text(payload.body);
    title = summaryTitle;
    if (body) lines.push(body);
    else if (summaryTitle) lines.push(summaryTitle);
  }

  const body = lines.filter((line) => line.trim()).join('\n').trim();
  if (!body) throw codedError('NOTE_CARD_EMPTY', '该卡片没有可保存的内容');
  return {
    kind,
    title: title || deriveTitle(body, 'AI 卡片'),
    body,
    lang,
    tags: ['AI 卡片']
  };
}

function cardLinks(input: SaveAiCardInput, title: string): NoteLinkInput[] {
  const payload = obj(input.card.payload);
  const links: NoteLinkInput[] = [
    { kind: 'aiCard', refId: input.card.id, label: title }
  ];
  if (input.conversationId) {
    links.push({ kind: 'conversation', refId: input.conversationId, label: 'AI 对话' });
  }
  if (input.card.type === 'word') {
    const entryId = text(payload.entryId);
    if (entryId) {
      links.push({
        kind: 'entry',
        refId: entryId,
        label: text(payload.spelling) || entryId,
        href: entryHref(entryId)
      });
    }
    if (input.messageId) {
      links.push({ kind: 'aiMessage', refId: input.messageId, label: 'AI 回复' });
    }
  }
  return links;
}

function entryContent(hit: KnowledgeHit): string {
  const spelling = text(hit.spelling);
  const kana = text(hit.kana);
  const head = [spelling, kana ? `（${kana}）` : '', text(hit.pos), text(hit.level)]
    .filter(Boolean)
    .join(' · ');
  const meanings = unique([
    text(hit.primaryZh),
    ...((Array.isArray(hit.senses) ? hit.senses : []).map((sense) => text(sense.zh)))
  ]);
  const lines = [head];
  if (meanings.length > 0) lines.push(`释义：${meanings.join('；')}`);
  const example = hit.example;
  if (example && text(example.text)) {
    lines.push(`例句：${text(example.text)}${text(example.trans) ? `\n${text(example.trans)}` : ''}`);
  }
  return lines.filter((line) => line.trim()).join('\n');
}

function queueItem(row: StudyQueueRecord): StudyQueueItem | null {
  const word = tryLegacyWord(row.wordId);
  if (!word) return null;
  return {
    wordId: row.wordId,
    lang: text(row.lang) || text(word.lang) || DEFAULT_LANG,
    spelling: text(word.spelling),
    kana: text(word.kana),
    primaryZh: legacyPrimaryZh(word),
    noteId: text(row.noteId),
    addedAt: num(row.addedAt)
  };
}

export function createLocalNotesService(): NotesService {
  return {
    name: 'notes',

    list(filter?: NoteFilter) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const rows = await db.notes.toArray();
        const query = text(filter?.query).trim().toLowerCase();
        const tag = text(filter?.tag).trim();
        const kind = filter?.kind && KIND_SET.has(filter.kind) ? filter.kind : null;
        const lang = text(filter?.lang).trim();
        const limit = Math.max(1, Math.min(200, Math.round(num(filter?.limit, 100))));
        const selected = rows
          .filter((record) => {
            if (kind && normalizeKind(record.kind) !== kind) return false;
            if (lang && text(record.lang) !== lang) return false;
            const tags = normalizeTags(record.tags);
            if (tag && !tags.some((value) => value.toLowerCase() === tag.toLowerCase())) return false;
            if (!query) return true;
            const haystack = [
              text(record.title),
              text(record.body),
              ...tags
            ]
              .join('\n')
              .toLowerCase();
            return haystack.includes(query);
          })
          .sort((left, right) => num(right.updatedAt) - num(left.updatedAt))
          .slice(0, limit);
        if (selected.length === 0) return ok(MODULE, [] as NoteSummary[]);
        const ids = selected.map((record) => record.id);
        const links = await db.noteLinks.where('noteId').anyOf(ids).toArray();
        const counts = new Map<string, number>();
        for (const link of links) {
          counts.set(link.noteId, (counts.get(link.noteId) || 0) + 1);
        }
        return ok(
          MODULE,
          selected.map((record) => summaryOf(record, counts.get(record.id) || 0))
        );
      });
    },

    get(id: string) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const record = await db.notes.get(id);
        if (!record) throw codedError('NOTE_NOT_FOUND', '笔记不存在');
        return ok(MODULE, await detailOf(db, record));
      });
    },

    create(input) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const body = text(input?.content).trim();
        if (!body) throw codedError('NOTE_CONTENT_REQUIRED', '笔记内容不能为空');
        const now = Date.now();
        const note: NoteRecord = {
          id: uid('n'),
          kind: normalizeKind(input.kind),
          lang: text(input.lang) || DEFAULT_LANG,
          source: text(input.source) || 'manual',
          title: text(input.title).trim() || deriveTitle(body),
          body,
          tags: normalizeTags(input.tags),
          createdAt: now,
          updatedAt: now
        };
        const links = buildLinks(note.id, Array.isArray(input.links) ? input.links : [], now);
        await createNote(db, note, links);
        return ok(MODULE, await detailOf(db, note));
      });
    },

    update(id, input: NoteUpdateInput) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const existing = await db.notes.get(id);
        if (!existing) throw codedError('NOTE_NOT_FOUND', '笔记不存在');
        const body = input.content !== undefined ? text(input.content).trim() : text(existing.body);
        if (!body) throw codedError('NOTE_CONTENT_REQUIRED', '笔记内容不能为空');
        const title =
          input.title !== undefined ? text(input.title).trim() : text(existing.title);
        const note: NoteRecord = {
          ...existing,
          body,
          title: title || deriveTitle(body),
          kind: input.kind !== undefined ? normalizeKind(input.kind) : normalizeKind(existing.kind),
          lang: input.lang !== undefined ? text(input.lang) || DEFAULT_LANG : text(existing.lang),
          source: input.source !== undefined ? text(input.source) : text(existing.source),
          tags: input.tags !== undefined ? normalizeTags(input.tags) : normalizeTags(existing.tags),
          updatedAt: Date.now()
        };
        await db.notes.put(note);
        return ok(MODULE, await detailOf(db, note));
      });
    },

    remove(id) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const existing = await db.notes.get(id);
        if (!existing) throw codedError('NOTE_NOT_FOUND', '笔记不存在');
        await db.transaction('rw', db.notes, db.noteLinks, async () => {
          await db.notes.delete(id);
          await db.noteLinks.where('noteId').equals(id).delete();
        });
        return ok(MODULE, { id });
      });
    },

    tags() {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const rows = await db.notes.toArray();
        const counts = new Map<string, number>();
        for (const record of rows) {
          for (const tag of normalizeTags(record.tags)) {
            counts.set(tag, (counts.get(tag) || 0) + 1);
          }
        }
        const tags = [...counts.entries()]
          .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], 'zh-CN'))
          .map(([tag]) => tag);
        return ok(MODULE, tags);
      });
    },

    stats() {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const [rows, queue] = await Promise.all([db.notes.toArray(), db.studyQueue.count()]);
        const byKind = Object.fromEntries(
          NOTE_KINDS.map((kind) => [kind, 0])
        ) as Record<NoteKind, number>;
        for (const record of rows) {
          byKind[normalizeKind(record.kind)] += 1;
        }
        return ok<NotesStats>(MODULE, { total: rows.length, byKind, queue });
      });
    },

    saveCard(input) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const cardId = text(input?.card?.id).trim();
        if (!cardId) throw codedError('NOTE_CARD_INVALID', '卡片标识缺失');
        const existing = await findByLink(db, 'aiCard', cardId);
        if (existing) return ok(MODULE, await detailOf(db, existing, true));

        const built = buildCardNote(input);
        const now = Date.now();
        const note: NoteRecord = {
          id: uid('n'),
          kind: built.kind,
          lang: built.lang,
          source: 'ai_card',
          title: built.title,
          body: built.body,
          tags: built.tags,
          createdAt: now,
          updatedAt: now
        };
        const links = buildLinks(
          note.id,
          cardLinks(input, built.title),
          now
        );
        let raced: NoteRecord | null = null;
        await db.transaction('rw', db.notes, db.noteLinks, async () => {
          const again = await findByLink(db, 'aiCard', cardId);
          if (again) {
            raced = again;
            return;
          }
          await db.notes.put(note);
          if (links.length > 0) await db.noteLinks.bulkPut(links);
        });
        const duplicate = raced as NoteRecord | null;
        if (duplicate) return ok(MODULE, await detailOf(db, duplicate, true));
        return ok(MODULE, await detailOf(db, note));
      });
    },

    saveMessage(input) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const conversationId = text(input?.conversationId).trim();
        const messageId = text(input?.messageId).trim();
        const content = text(input?.content).trim();
        if (!conversationId || !messageId) {
          throw codedError('NOTE_MESSAGE_INVALID', '缺少对话或消息标识');
        }
        if (!content) throw codedError('NOTE_MESSAGE_EMPTY', '消息内容为空，无法保存');
        const existing = await findByLink(db, 'aiMessage', messageId);
        if (existing) return ok(MODULE, await detailOf(db, existing, true));

        const now = Date.now();
        const title = text(input.title).trim() || deriveTitle(content, 'AI 对话摘录');
        const note: NoteRecord = {
          id: uid('n'),
          kind: 'summary',
          lang: text(input.lang) || DEFAULT_LANG,
          source: 'ai_chat',
          title,
          body: content,
          tags: ['AI 对话'],
          createdAt: now,
          updatedAt: now
        };
        const links = buildLinks(
          note.id,
          [
            { kind: 'aiMessage', refId: messageId, label: 'AI 回复' },
            { kind: 'conversation', refId: conversationId, label: 'AI 对话' }
          ],
          now
        );
        let raced: NoteRecord | null = null;
        await db.transaction('rw', db.notes, db.noteLinks, async () => {
          const again = await findByLink(db, 'aiMessage', messageId);
          if (again) {
            raced = again;
            return;
          }
          await db.notes.put(note);
          if (links.length > 0) await db.noteLinks.bulkPut(links);
        });
        const duplicate = raced as NoteRecord | null;
        if (duplicate) return ok(MODULE, await detailOf(db, duplicate, true));
        return ok(MODULE, await detailOf(db, note));
      });
    },

    saveEntry(input: SaveEntryInput) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const hit = input?.hit;
        const entryId = text(hit?.entryId).trim();
        if (!entryId) throw codedError('NOTE_ENTRY_INVALID', '词条标识缺失');
        if (!hit) throw codedError('NOTE_ENTRY_INVALID', '词条数据缺失');
        const existing = await findByLink(db, 'entry', entryId);
        if (existing) return ok(MODULE, await detailOf(db, existing, true));

        const body = entryContent(hit);
        if (!body.trim()) throw codedError('NOTE_ENTRY_EMPTY', '该词条没有可保存的内容');
        const now = Date.now();
        const spelling = text(hit.spelling) || entryId;
        const kana = text(hit.kana);
        const note: NoteRecord = {
          id: uid('n'),
          kind: 'word',
          lang: text(hit.lang) || DEFAULT_LANG,
          source: 'dictionary',
          title: `${spelling}${kana ? `（${kana}）` : ''}`,
          body,
          tags: ['辞书'],
          createdAt: now,
          updatedAt: now
        };
        const linkInputs: NoteLinkInput[] = [
          {
            kind: 'entry',
            refId: entryId,
            label: spelling,
            href: entryHref(entryId)
          }
        ];
        if (input.conversationId) {
          linkInputs.push({
            kind: 'conversation',
            refId: input.conversationId,
            label: 'AI 对话'
          });
        }
        if (input.messageId) {
          linkInputs.push({ kind: 'aiMessage', refId: input.messageId, label: '来源消息' });
        }
        const links = buildLinks(note.id, linkInputs, now);
        let raced: NoteRecord | null = null;
        await db.transaction('rw', db.notes, db.noteLinks, async () => {
          const again = await findByLink(db, 'entry', entryId);
          if (again) {
            raced = again;
            return;
          }
          await db.notes.put(note);
          if (links.length > 0) await db.noteLinks.bulkPut(links);
        });
        const duplicate = raced as NoteRecord | null;
        if (duplicate) return ok(MODULE, await detailOf(db, duplicate, true));
        return ok(MODULE, await detailOf(db, note));
      });
    },

    queue(lang?: string) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const filter = text(lang).trim();
        const rows = filter
          ? await db.studyQueue.where('lang').equals(filter).toArray()
          : await db.studyQueue.toArray();
        const items = rows
          .sort(
            (left, right) =>
              num(left.addedAt) - num(right.addedAt) || left.wordId.localeCompare(right.wordId)
          )
          .map(queueItem)
          .filter((item): item is StudyQueueItem => item !== null);
        return ok(MODULE, items);
      });
    },

    enqueue(wordId, lang, noteId) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const id = text(wordId).trim();
        if (!id) throw codedError('NOTE_WORD_NOT_FOUND', '该词条不在本地词库');
        const word = tryLegacyWord(id);
        if (!word) throw codedError('NOTE_WORD_NOT_FOUND', '该词条不在本地词库');
        const existing = await db.studyQueue.get(id);
        if (existing) {
          const item = queueItem(existing);
          if (!item) throw codedError('NOTE_WORD_NOT_FOUND', '该词条不在本地词库');
          return ok(MODULE, item);
        }
        const row: StudyQueueRecord = {
          wordId: id,
          lang: text(lang) || text(word.lang) || DEFAULT_LANG,
          addedAt: Date.now()
        };
        const note = text(noteId).trim();
        if (note) row.noteId = note;
        await db.studyQueue.put(row);
        const item = queueItem(row);
        if (!item) throw codedError('NOTE_WORD_NOT_FOUND', '该词条不在本地词库');
        return ok(MODULE, item);
      });
    },

    dequeue(wordId) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const existing = await db.studyQueue.get(wordId);
        const removed = existing !== undefined;
        if (removed) await db.studyQueue.delete(wordId);
        return ok(MODULE, { removed });
      });
    },

    clearQueue(lang?: string) {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const filter = text(lang).trim();
        let removed: number;
        if (filter) {
          removed = await db.studyQueue.where('lang').equals(filter).delete();
        } else {
          removed = await db.studyQueue.count();
          await db.studyQueue.clear();
        }
        return ok(MODULE, { removed });
      });
    },

    health() {
      return guardAsync(MODULE, async () => {
        await ensureLocalDatabase();
        const db = getTapinDatabase();
        const [total, queue] = await Promise.all([db.notes.count(), db.studyQueue.count()]);
        let vocabulary = true;
        try {
          getLegacyWF();
        } catch {
          vocabulary = false;
        }
        const health: ServiceHealth = {
          service: MODULE,
          state: vocabulary ? 'ok' : 'degraded',
          mode: 'local',
          detail: vocabulary
            ? '笔记、关联链接与学习队列已就绪'
            : '笔记已就绪，但本地词库尚未加载，暂无法校验词条',
          checkedAt: new Date().toISOString(),
          metrics: { notes: total, queue }
        };
        return ok(MODULE, health);
      });
    }
  };
}
