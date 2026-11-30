/* AI/CHAT 本机聊天室存储（ADR-0004 local-first）。
 * 房间与消息只保存在当前浏览器的 localStorage；未接云同步，不生成任何伪造成员/邀请数据。
 */

import type { AiChatCard } from '../../../application/contracts/ai-chat';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  cards: AiChatCard[];
  status: 'done' | 'error';
  error: string | null;
  createdAt: number;
}

export interface ChatRoom {
  id: string;
  code: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export type CustomApiFormat = 'auto' | 'chat' | 'responses' | 'anthropic';

export interface ChatConfig {
  mode: 'official' | 'custom';
  endpoint: string;
  apiKey: string;
  model: string;
  format: CustomApiFormat;
}

export interface ChatPosition {
  left: number;
  top: number;
}

export const ROOMS_KEY = 'tapin.chat.rooms.v1';
export const ACTIVE_ROOM_KEY = 'tapin.chat.active-room.v1';
export const CONFIG_KEY = 'tapin.chat.config.v1';
export const POSITION_KEY = 'tapin.chat.position.v1';

const MAX_USER_MESSAGES = 100;
const PALETTE = ['#edfff5', '#fff3ed', '#ffeded'];

function uid(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 8 位随机「字母 + 数字」房间码（去掉易混淆的 I/O/0/1）。 */
export function createRoomCode(): string {
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function roomTone(index: number): string {
  return PALETTE[index % PALETTE.length];
}

export function createRoom(name?: string): ChatRoom {
  const now = Date.now();
  return {
    id: uid('room'),
    code: createRoomCode(),
    name: name?.trim() || defaultRoomName(),
    createdAt: now,
    updatedAt: now,
    messages: []
  };
}

function defaultRoomName(): string {
  return '我的聊天室';
}

export function newMessageId(): string {
  return uid('msg');
}

function readJson(key: string): unknown {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 隐私模式 / 配额不足时保持会话可用，只是不持久化 */
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseCard(value: unknown): AiChatCard | null {
  const row = asRecord(value);
  const payload = asRecord(row.payload);
  if (!asString(row.id) || !asString(row.type) || !asString(payload.entryId)) return null;
  return {
    id: asString(row.id),
    type: asString(row.type),
    payload: payload as unknown as AiChatCard['payload']
  };
}

function parseMessage(value: unknown): ChatMessage | null {
  const row = asRecord(value);
  const role = row.role === 'assistant' ? 'assistant' : row.role === 'user' ? 'user' : null;
  const createdAt = asNumber(row.createdAt);
  if (!role || !asString(row.id) || !createdAt) return null;
  const cards = Array.isArray(row.cards)
    ? row.cards.map(parseCard).filter((card): card is AiChatCard => card !== null)
    : [];
  return {
    id: asString(row.id),
    role,
    content: asString(row.content),
    cards,
    status: row.status === 'error' ? 'error' : 'done',
    error: asString(row.error) || null,
    createdAt
  };
}

function parseRoom(value: unknown): ChatRoom | null {
  const row = asRecord(value);
  const id = asString(row.id);
  const createdAt = asNumber(row.createdAt);
  if (!id || !createdAt) return null;
  const messages = Array.isArray(row.messages)
    ? row.messages.map(parseMessage).filter((message): message is ChatMessage => message !== null)
    : [];
  return {
    id,
    code: asString(row.code, createRoomCode()),
    name: asString(row.name, defaultRoomName()) || defaultRoomName(),
    createdAt,
    updatedAt: asNumber(row.updatedAt, createdAt),
    messages
  };
}

export function loadRooms(): ChatRoom[] {
  const raw = readJson(ROOMS_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.map(parseRoom).filter((room): room is ChatRoom => room !== null);
}

export function saveRooms(rooms: ChatRoom[]): void {
  writeJson(ROOMS_KEY, rooms);
}

export function loadActiveRoomId(): string | null {
  const raw = readJson(ACTIVE_ROOM_KEY);
  return typeof raw === 'string' ? raw : null;
}

export function saveActiveRoomId(id: string): void {
  writeJson(ACTIVE_ROOM_KEY, id);
}

export function loadConfig(): ChatConfig {
  const row = asRecord(readJson(CONFIG_KEY));
  const mode = row.mode === 'custom' ? 'custom' : 'official';
  const format =
    row.format === 'chat' || row.format === 'responses' || row.format === 'anthropic'
      ? row.format
      : ('auto' as CustomApiFormat);
  return {
    mode,
    endpoint: asString(row.endpoint),
    apiKey: asString(row.apiKey),
    model: asString(row.model),
    format
  };
}

export function saveConfig(config: ChatConfig): void {
  writeJson(CONFIG_KEY, config);
}

export function loadWindowPosition(): ChatPosition | null {
  const row = asRecord(readJson(POSITION_KEY));
  const left = asNumber(row.left, Number.NaN);
  const top = asNumber(row.top, Number.NaN);
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null;
  return { left, top };
}

export function saveWindowPosition(position: ChatPosition): void {
  writeJson(POSITION_KEY, position);
}

/** 仅统计用户消息；AI 回复不计入 100 条上限。 */
export function countUserMessages(room: ChatRoom): number {
  return room.messages.reduce((total, message) => total + (message.role === 'user' ? 1 : 0), 0);
}

/** 超出上限时从最早一轮对话开始删除（用户消息 + 其后的 AI 回复）。 */
export function trimUserMessages(messages: ChatMessage[]): ChatMessage[] {
  let userCount = messages.reduce(
    (total, message) => total + (message.role === 'user' ? 1 : 0),
    0
  );
  if (userCount <= MAX_USER_MESSAGES) return messages;
  let start = 0;
  while (userCount > MAX_USER_MESSAGES && start < messages.length) {
    let end = start;
    while (end < messages.length && messages[end].role !== 'user') end += 1;
    /* 跳过这一条用户消息及其后面的 AI 回复 */
    end += 1;
    while (end < messages.length && messages[end].role !== 'user') end += 1;
    userCount -= 1;
    start = end;
  }
  return messages.slice(start);
}

export { MAX_USER_MESSAGES };
