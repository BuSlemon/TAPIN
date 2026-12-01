/* AI 对话联网实现：真实调用 /api/ai/*，解析 SSE 增量并把会话写入 Dexie。
 * AI 未配置、服务不可达或 SSE error 都如实返回结构化错误，不伪造回复。
 */

import type {
  AiChatConversationView,
  AiChatMessage,
  AiChatService,
  AiChatStatus,
  AiChatStreamInput,
  AiChatStreamResult,
  AiConversation,
  AppendMessageInput,
  CreateConversationInput,
  UpdateMessageInput
} from '../../application/contracts/ai-chat';
import type { ServiceHealth } from '../../application/contracts/health';
import { fail, ok, type ApiResponse } from '../../shared/api';
import { getTapinDatabase, type TapinDatabase } from '../local/db/database';
import type { AiCardRecord, AiConversationRecord, AiMessageRecord } from '../local/db/schema';
import { clearCachedToken, createGuestToken, ensureGuestToken } from './identity';
import { extractSseFrames, parseAiChatEvent } from './sse';

const MODULE = 'aiChat';
const DEFAULT_LANG = 'ja';
const TITLE_MAX = 24;

export interface AiChatServiceOptions {
  fetchImpl?: typeof fetch;
  db?: () => TapinDatabase;
  now?: () => number;
  displayName?: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function resolveFetch(options: AiChatServiceOptions): typeof fetch {
  if (options.fetchImpl) return options.fetchImpl;
  if (typeof fetch === 'function') return fetch.bind(globalThis);
  return (() => Promise.reject(new Error('当前环境不支持 fetch'))) as typeof fetch;
}

export { readLocalId } from './identity';

function newRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function newRecordId(prefix: string): string {
  return `${prefix}-${newRequestId()}`;
}

function truncateTitle(content: string): string {
  const text = content.replace(/\s+/g, ' ').trim();
  if (!text) return '新对话';
  return Array.from(text).slice(0, TITLE_MAX).join('');
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function errorFromBody(body: unknown, fallback: string): { code: string; message: string } {
  const row = asRecord(body);
  const error = asRecord(row.error);
  return {
    code: str(error.code) || str(row.code) || 'AI_REQUEST_FAILED',
    message: str(error.message) || str(row.message) || fallback
  };
}

function toConversation(record: AiConversationRecord): AiConversation {
  return {
    id: record.id,
    title: record.title,
    lang: record.lang,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    messageCount: record.messageCount
  };
}

function toMessage(record: AiMessageRecord): AiChatMessage {
  return {
    id: record.id,
    conversationId: record.conversationId,
    role: record.role,
    content: record.content,
    status: record.status,
    requestId: record.requestId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    error: record.error || null,
    cards: Array.isArray(record.cards) ? record.cards : []
  };
}

function toCardRecords(message: AiMessageRecord): AiCardRecord[] {
  return message.cards.map((card) => ({
    id: card.id,
    conversationId: message.conversationId,
    messageId: message.id,
    type: card.type,
    payload: card.payload as unknown as Record<string, unknown>,
    createdAt: message.createdAt
  }));
}

export function createOnlineAiChatService(options: AiChatServiceOptions = {}): AiChatService {
  const fetchImpl = resolveFetch(options);
  const db = options.db || getTapinDatabase;
  const now = options.now || (() => Date.now());

  function checkedAt(): string {
    return new Date(now()).toISOString();
  }

  async function probeStatus(): Promise<AiChatStatus> {
    try {
      const response = await fetchImpl('/api/ai/status', {
        method: 'GET',
        headers: { Accept: 'application/json' }
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = errorFromBody(body, `AI 服务返回 HTTP ${response.status}`);
        return {
          reachable: false,
          configured: false,
          model: '',
          note: `${error.code}：${error.message}`,
          checkedAt: checkedAt()
        };
      }
      const row = asRecord(body);
      return {
        reachable: true,
        configured: row.configured === true,
        model: str(row.model),
        note: str(row.note),
        checkedAt: checkedAt()
      };
    } catch (err) {
      return {
        reachable: false,
        configured: false,
        model: '',
        note: `无法连接 AI 服务：${errorMessage(err)}`,
        checkedAt: checkedAt()
      };
    }
  }

  async function postChat(
    token: string,
    input: AiChatStreamInput,
    requestId: string,
    signal?: AbortSignal
  ): Promise<Response> {
    return fetchImpl('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        requestId,
        conversationId: input.conversationId,
        messages: input.messages.map((message) => ({
          role: message.role,
          content: message.content
        }))
      }),
      signal
    });
  }

  return {
    name: 'aiChat',

    async status() {
      return ok(MODULE, await probeStatus(), undefined, 'remote');
    },

    async stream(input: AiChatStreamInput): Promise<AiChatStreamResult> {
      const requestId = input.requestId || newRequestId();
      const result: AiChatStreamResult = {
        requestId,
        content: '',
        cards: [],
        retrievalCount: 0,
        finishReason: '',
        error: null
      };
      let sawDone = false;

      function apply(raw: string): void {
        const event = parseAiChatEvent(raw);
        if (!event) return;
        if (event.type === 'meta') {
          result.retrievalCount = event.retrieval.count;
        } else if (event.type === 'card') {
          if (!result.cards.some((card) => card.id === event.card.id)) {
            result.cards.push(event.card);
          }
        } else if (event.type === 'delta') {
          result.content += event.text;
        } else if (event.type === 'error') {
          result.error = { code: event.code, message: event.message };
        } else if (event.type === 'done') {
          result.finishReason = event.finishReason || 'stop';
          sawDone = true;
        }
        input.onEvent?.(event);
      }

      let token: string;
      try {
        token = await ensureGuestToken(fetchImpl, options.displayName);
      } catch (err) {
        result.error = { code: 'AI_AUTH_FAILED', message: errorMessage(err) };
        return result;
      }

      let response: Response;
      try {
        response = await postChat(token, input, requestId, input.signal);
        if (response.status === 401) {
          clearCachedToken();
          token = await createGuestToken(fetchImpl, options.displayName);
          response = await postChat(token, input, requestId, input.signal);
        }
      } catch (err) {
        if (input.signal?.aborted) {
          result.finishReason = 'aborted';
          return result;
        }
        result.error = {
          code: 'AI_UNREACHABLE',
          message: `无法连接 AI 服务：${errorMessage(err)}`
        };
        return result;
      }

      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const error = errorFromBody(body, `AI 请求失败（HTTP ${response.status}）`);
        result.error = error;
        return result;
      }
      if (!response.body) {
        result.error = { code: 'AI_STREAM_UNAVAILABLE', message: '当前浏览器无法读取 AI 流式响应' };
        return result;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const { frames, rest } = extractSseFrames(buffer);
          buffer = rest;
          for (const frame of frames) apply(frame);
          if (input.signal?.aborted) break;
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          // 服务端正常以换行结尾；此处兜底处理缺少空行的最后一帧。
          for (const frame of extractSseFrames(`${buffer}\n\n`).frames) apply(frame);
        }
      } catch (err) {
        if (input.signal?.aborted) {
          result.finishReason = 'aborted';
        } else {
          result.error = {
            code: 'AI_STREAM_ERROR',
            message: `AI 流式响应中断：${errorMessage(err)}`
          };
        }
      }

      if (input.signal?.aborted) {
        result.finishReason = 'aborted';
        result.error = null;
      } else if (!result.error && !sawDone && !result.finishReason) {
        result.error = {
          code: 'AI_STREAM_INCOMPLETE',
          message: 'AI 流式响应提前结束，未收到完成事件'
        };
      }
      return result;
    },

    async conversations() {
      try {
        const rows = await db().aiConversations.orderBy('updatedAt').reverse().toArray();
        return ok(MODULE, rows.map(toConversation));
      } catch (err) {
        return fail(MODULE, 'AI_DB_ERROR', `读取 AI 会话失败：${errorMessage(err)}`);
      }
    },

    async conversation(id: string): Promise<ApiResponse<AiChatConversationView>> {
      try {
        const conversation = await db().aiConversations.get(id);
        if (!conversation) {
          return fail(MODULE, 'AI_CONVERSATION_NOT_FOUND', '会话不存在或已被删除');
        }
        const messages = await db().aiMessages
          .where('conversationId')
          .equals(id)
          .sortBy('createdAt');
        return ok(MODULE, {
          conversation: toConversation(conversation),
          messages: messages.map(toMessage)
        });
      } catch (err) {
        return fail(MODULE, 'AI_DB_ERROR', `读取 AI 会话失败：${errorMessage(err)}`);
      }
    },

    async createConversation(input: CreateConversationInput = {}) {
      const timestamp = now();
      const record: AiConversationRecord = {
        id: newRecordId('conv'),
        title: input.title || '',
        lang: input.lang || DEFAULT_LANG,
        createdAt: timestamp,
        updatedAt: timestamp,
        messageCount: 0
      };
      try {
        await db().aiConversations.put(record);
        return ok(MODULE, toConversation(record));
      } catch (err) {
        return fail(MODULE, 'AI_DB_ERROR', `创建 AI 会话失败：${errorMessage(err)}`);
      }
    },

    async appendMessage(input: AppendMessageInput) {
      const timestamp = input.createdAt ?? now();
      const message: AiMessageRecord = {
        id: newRecordId('msg'),
        conversationId: input.conversationId,
        role: input.role,
        content: input.content,
        status: input.status || 'done',
        requestId: input.requestId || '',
        createdAt: timestamp,
        updatedAt: timestamp,
        error: input.error || null,
        cards: input.cards || []
      };
      const database = db();
      try {
        await database.transaction(
          'rw',
          [database.aiConversations, database.aiMessages, database.aiCards],
          async () => {
            const conversation = await database.aiConversations.get(input.conversationId);
            if (!conversation) throw new Error('会话不存在或已被删除');
            await database.aiMessages.put(message);
            if (message.cards.length) {
              await database.aiCards.bulkPut(toCardRecords(message));
            }
            const patch: Partial<AiConversationRecord> = {
              updatedAt: timestamp,
              messageCount: conversation.messageCount + 1
            };
            if (message.role === 'user' && !conversation.title) {
              patch.title = truncateTitle(message.content);
            }
            await database.aiConversations.update(input.conversationId, patch);
          }
        );
        return ok(MODULE, toMessage(message));
      } catch (err) {
        return fail(MODULE, 'AI_DB_ERROR', `保存 AI 消息失败：${errorMessage(err)}`);
      }
    },

    async updateMessage(id: string, patch: UpdateMessageInput) {
      const database = db();
      try {
        const updated = await database.transaction(
          'rw',
          [database.aiConversations, database.aiMessages, database.aiCards],
          async (): Promise<AiMessageRecord> => {
            const existing = await database.aiMessages.get(id);
            if (!existing) throw new Error('消息不存在或已被删除');
            const next: AiMessageRecord = {
              ...existing,
              content: patch.content ?? existing.content,
              status: patch.status ?? existing.status,
              error: patch.error === undefined ? existing.error : patch.error,
              cards: patch.cards ?? existing.cards,
              updatedAt: now()
            };
            await database.aiMessages.put(next);
            if (patch.cards) {
              await database.aiCards.where('messageId').equals(id).delete();
              if (patch.cards.length) {
                await database.aiCards.bulkPut(toCardRecords(next));
              }
            }
            await database.aiConversations.update(existing.conversationId, {
              updatedAt: next.updatedAt
            });
            return next;
          }
        );
        return ok(MODULE, toMessage(updated));
      } catch (err) {
        return fail(MODULE, 'AI_DB_ERROR', `更新 AI 消息失败：${errorMessage(err)}`);
      }
    },

    async removeConversation(id: string) {
      const database = db();
      try {
        await database.transaction(
          'rw',
          [database.aiConversations, database.aiMessages, database.aiCards],
          async () => {
            await database.aiMessages.where('conversationId').equals(id).delete();
            await database.aiCards.where('conversationId').equals(id).delete();
            await database.aiConversations.delete(id);
          }
        );
        return ok(MODULE, { removed: true as const });
      } catch (err) {
        return fail(MODULE, 'AI_DB_ERROR', `删除 AI 会话失败：${errorMessage(err)}`);
      }
    },

    async health(): Promise<ApiResponse<ServiceHealth>> {
      const status = await probeStatus();
      const state = !status.reachable ? 'unavailable' : status.configured ? 'ok' : 'degraded';
      const detail = status.reachable
        ? status.configured
          ? `AI 服务已配置${status.model ? `：${status.model}` : ''}`
          : status.note || 'AI 服务可达，但未配置模型'
        : status.note || 'AI 服务不可达';
      return ok(MODULE, {
        service: 'aiChat',
        state,
        mode: 'remote',
        detail,
        checkedAt: checkedAt(),
        metrics: {
          reachable: status.reachable,
          configured: status.configured,
          model: status.model || null
        }
      });
    }
  };
}
