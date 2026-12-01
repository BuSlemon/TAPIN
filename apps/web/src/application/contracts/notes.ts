/* 个人笔记 + 学习队列契约（P2）。
 * 笔记真实持久化在本地 Dexie；页面只依赖本接口。
 */

import type { ApiResponse } from '../../shared/api';
import type { KnowledgeHit } from './ai-chat';
import type { ServiceHealth } from './health';

export type NoteKind = 'manual' | 'word' | 'grammar' | 'example' | 'question' | 'summary';

export const NOTE_KINDS: NoteKind[] = [
  'manual',
  'word',
  'grammar',
  'example',
  'question',
  'summary'
];

export interface NoteFilter {
  query?: string;
  tag?: string;
  kind?: NoteKind;
  lang?: string;
  limit?: number;
}

export type NoteLinkKind = 'entry' | 'kbItem' | 'aiMessage' | 'aiCard' | 'conversation';

export interface NoteLinkInput {
  kind: NoteLinkKind;
  refId: string;
  label: string;
  href?: string;
}

export type NoteLinkView = NoteLinkInput;

export interface NoteSummary {
  id: string;
  title: string;
  excerpt: string;
  kind: NoteKind;
  lang: string;
  tags: string[];
  source: string;
  createdAt: number;
  updatedAt: number;
  linkCount: number;
}

export interface NoteDetail extends NoteSummary {
  content: string;
  links: NoteLinkView[];
  /** 幂等保存命中已有笔记时为 true。 */
  duplicate?: boolean;
}

export interface NoteCreateInput {
  title?: string;
  content: string;
  kind?: NoteKind;
  lang?: string;
  tags?: string[];
  source?: string;
  links?: NoteLinkInput[];
}

export interface NoteUpdateInput {
  title?: string;
  content?: string;
  kind?: NoteKind;
  lang?: string;
  tags?: string[];
  source?: string;
}

export interface SaveAiCardInput {
  card: {
    id: string;
    type: string;
    payload: KnowledgeHit | Record<string, unknown>;
  };
  conversationId?: string;
  messageId?: string;
  lang?: string;
}

export interface SaveAiMessageInput {
  conversationId: string;
  messageId: string;
  content: string;
  title?: string;
  lang?: string;
}

export interface SaveEntryInput {
  hit: KnowledgeHit;
  conversationId?: string;
  messageId?: string;
}

/** 学习队列条目；词形与释义来自本地词库真实词条。 */
export interface StudyQueueItem {
  wordId: string;
  lang: string;
  spelling: string;
  kana: string;
  primaryZh: string;
  noteId: string;
  addedAt: number;
}

export interface NotesStats {
  total: number;
  byKind: Record<NoteKind, number>;
  queue: number;
}

export interface NotesService {
  readonly name: 'notes';
  list(filter?: NoteFilter): Promise<ApiResponse<NoteSummary[]>>;
  get(id: string): Promise<ApiResponse<NoteDetail>>;
  create(input: NoteCreateInput): Promise<ApiResponse<NoteDetail>>;
  update(id: string, input: NoteUpdateInput): Promise<ApiResponse<NoteDetail>>;
  remove(id: string): Promise<ApiResponse<{ id: string }>>;
  tags(): Promise<ApiResponse<string[]>>;
  stats(): Promise<ApiResponse<NotesStats>>;
  saveCard(input: SaveAiCardInput): Promise<ApiResponse<NoteDetail>>;
  saveMessage(input: SaveAiMessageInput): Promise<ApiResponse<NoteDetail>>;
  saveEntry(input: SaveEntryInput): Promise<ApiResponse<NoteDetail>>;
  queue(lang?: string): Promise<ApiResponse<StudyQueueItem[]>>;
  enqueue(wordId: string, lang?: string, noteId?: string): Promise<ApiResponse<StudyQueueItem>>;
  dequeue(wordId: string): Promise<ApiResponse<{ removed: boolean }>>;
  clearQueue(lang?: string): Promise<ApiResponse<{ removed: number }>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
