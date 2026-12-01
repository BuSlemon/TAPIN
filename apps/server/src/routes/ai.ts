/* AI 对话代理：SSE 流式 + 真实词库检索 + 请求去重/限流/并发控制。 */

import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { aiConfigured, config } from '../config.ts';
import { userFromRequest, type VerifiedUser } from '../auth.ts';
import { getDb } from '../db.ts';
import { formatForPrompt, search, type SearchHit } from '../knowledge.ts';
import { streamChat, type ChatMessage } from '../ai.ts';
import { isAgentOnline, requestAgentReply, type AgentReplyResult } from '../agent.ts';

interface RateBucket {
  stamps: number[];
  running: number;
}

const rateBuckets = new Map<string, RateBucket>();
const requestLog = new Map<string, { userId: string; status: 'running' | 'done'; at: number }>();

function authOf(request: FastifyRequest): VerifiedUser | null {
  return userFromRequest(
    request.headers as Record<string, unknown>,
    (request.query || {}) as Record<string, unknown>
  );
}

function prune(): void {
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) {
    bucket.stamps = bucket.stamps.filter((stamp) => now - stamp < 60_000);
    if (!bucket.stamps.length && !bucket.running) rateBuckets.delete(key);
  }
  for (const [key, entry] of requestLog) {
    if (now - entry.at > 10 * 60_000) requestLog.delete(key);
  }
}

function takeRate(userId: string, skipMinute = false): { ok: boolean; reason?: string } {
  const bucket = rateBuckets.get(userId) || { stamps: [], running: 0 };
  const now = Date.now();
  bucket.stamps = bucket.stamps.filter((stamp) => now - stamp < 60_000);
  if (bucket.running >= config.limits.concurrentAiPerUser) {
    rateBuckets.set(userId, bucket);
    return { ok: false, reason: 'AI_BUSY' };
  }
  if (!skipMinute && bucket.stamps.length >= config.limits.aiPerMinute) {
    rateBuckets.set(userId, bucket);
    return { ok: false, reason: 'AI_RATE_LIMITED' };
  }
  if (!skipMinute) bucket.stamps.push(now);
  bucket.running += 1;
  rateBuckets.set(userId, bucket);
  return { ok: true };
}

function releaseRate(userId: string): void {
  const bucket = rateBuckets.get(userId);
  if (!bucket) return;
  bucket.running = Math.max(0, bucket.running - 1);
}

interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
}

function normalizeMessages(raw: unknown): IncomingMessage[] {
  if (!Array.isArray(raw)) return [];
  const result: IncomingMessage[] = [];
  for (const item of raw.slice(-config.limits.historyMessages)) {
    if (!item || typeof item !== 'object') continue;
    const message = item as Record<string, unknown>;
    const role = message.role === 'user' || message.role === 'assistant' ? message.role : null;
    const content = typeof message.content === 'string' ? message.content.trim() : '';
    if (!role || !content) continue;
    result.push({ role, content: content.slice(0, config.limits.messageChars) });
  }
  return result;
}

/** 以最近几条用户消息为检索线索，兼顾追问中的指代与补充。 */
function retrieve(messages: IncomingMessage[]): SearchHit[] {
  const userMessages = messages.filter((message) => message.role === 'user').slice(-3).reverse();
  const merged = new Map<string, SearchHit>();
  for (const message of userMessages) {
    for (const hit of search(message.content, { limit: 6 })) {
      const existing = merged.get(hit.entryId);
      if (!existing || hit.score > existing.score) merged.set(hit.entryId, hit);
    }
    if (merged.size >= 6) break;
  }
  return [...merged.values()].sort((a, b) => b.score - a.score).slice(0, 6);
}

function wantsCards(messages: IncomingMessage[], hits: SearchHit[]): boolean {
  if (!hits.length) return false;
  const last = [...messages].reverse().find((message) => message.role === 'user');
  if (!last) return false;
  /* 只在用户明确询问词义/读音/词性等词条信息时弹卡片，普通对话不检索卡片。 */
  const explicitLookup =
    /(什么|啥|咋).{0,6}(意思|读|念)|意思(是|为)|怎么读|怎么念|读音|发音|释义|词性|拼写|翻译|怎么说|如何表达|查(一下)?(单词|词|日语|英文)/.test(
      last.content
    );
  return explicitLookup;
}

function buildSystemPrompt(hits: SearchHit[]): string {
  return [
    '你是 TAPIN 的语言学习 AI 助手，主要帮助中文用户学习日语和英语。',
    '必须遵守：',
    '1. 只能依据下面「真实词库检索结果」确认词条、读音、词性、级别和例句；不得编造不存在的单词、假名、音标或例句。',
    '2. 候选词只能从检索结果中选取。如果结果与问题无关，明确说明“词库中没有匹配结果”，并请用户补充中文释义、发音、拼写片段或使用语境。',
    '3. 结合完整对话历史理解追问；用户说“它/这个/那个/还有”时，要回指上文正在讨论的词。',
    '4. 用简体中文回答，简洁分点，不要输出 Markdown 表格。解释用法时优先引用检索结果里的例句。',
    '5. 不要声称使用了训练数据；不要输出内部思考过程。',
    '',
    '真实词库检索结果（TAPIN 辞书实时检索，按相关度排序）：',
    formatForPrompt(hits)
  ].join('\n');
}

function sseHeaders(reply: FastifyReply): void {
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  reply.raw.flushHeaders?.();
}

export async function aiRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/ai/status', async () => ({
    configured: aiConfigured(),
    model: aiConfigured() ? config.ai.model : '',
    note: aiConfigured() ? '' : '服务端未配置 AI_BASE_URL / AI_API_KEY / AI_MODEL'
  }));

  app.post('/api/ai/chat', async (request, reply) => {
    const user = authOf(request);
    if (!user) {
      return reply.code(401).send({ error: { code: 'AUTH_REQUIRED', message: '请先以访客身份进入' } });
    }
    if (user.scope === 'agent') {
      return reply.code(403).send({
        error: { code: 'AGENT_TOKEN_NOT_ALLOWED', message: 'Agent token 不能调用 AI 对话接口' }
      });
    }
    const body = (request.body || {}) as Record<string, unknown>;
    const messages = normalizeMessages(body.messages);
    if (!messages.length) {
      return reply.code(400).send({ error: { code: 'MESSAGES_REQUIRED', message: '缺少对话消息' } });
    }
    /* 本地 Agent 在线时由其接管本轮；只有离线时才要求云端 AI 已配置。 */
    const agentOnline = isAgentOnline(user.id);
    if (!agentOnline && !aiConfigured()) {
      return reply.code(503).send({
        error: {
          code: 'AI_NOT_CONFIGURED',
          message: 'AI 服务未配置：请在 apps/server/.env 填写 AI_BASE_URL、AI_API_KEY、AI_MODEL'
        }
      });
    }

    const requestId =
      typeof body.requestId === 'string' && body.requestId.length >= 6 && body.requestId.length <= 64
        ? body.requestId
        : crypto.randomUUID();

    prune();
    const existing = requestLog.get(requestId);
    if (existing) {
      return reply.code(409).send({
        error: { code: 'AI_DUPLICATE_REQUEST', message: '该请求已提交，请勿重复发送' }
      });
    }

    /* Agent 接管时跳过每分钟额度（本地推理无上游成本），并发 1 与去重仍然生效。 */
    const rate = takeRate(user.id, agentOnline);
    if (!rate.ok) {
      const code = rate.reason || 'AI_RATE_LIMITED';
      return reply.code(429).send({
        error: {
          code,
          message: code === 'AI_BUSY' ? '上一条 AI 回复还在生成，请稍候' : 'AI 请求过于频繁，请稍后再试'
        }
      });
    }

    requestLog.set(requestId, { userId: user.id, status: 'running', at: Date.now() });
    const hits = retrieve(messages);
    const cards = wantsCards(messages, hits) ? hits.slice(0, 3) : [];
    const systemPrompt = buildSystemPrompt(hits);
    const upstream: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
      ...messages.map((message) => ({ role: message.role, content: message.content }) as ChatMessage)
    ];

    const controller = new AbortController();
    let finished = false;
    const onClose = (): void => {
      if (!finished) controller.abort();
    };
    /* request.raw 的 close 会在请求体读完时立即触发，响应流的 close 才代表客户端断开。 */
    reply.raw.on('close', onClose);

    reply.hijack();
    sseHeaders(reply);
    const send = (payload: Record<string, unknown>): void => {
      if (reply.raw.writableEnded || reply.raw.destroyed) return;
      reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    let provider: 'agent' | 'upstream' = 'upstream';
    let agentPromise: Promise<AgentReplyResult> | null = null;
    if (agentOnline) {
      const lastUser = [...messages].reverse().find((message) => message.role === 'user');
      const conversationId =
        typeof body.conversationId === 'string' && body.conversationId.trim()
          ? body.conversationId.trim().slice(0, 128)
          : undefined;
      agentPromise = requestAgentReply(
        user.id,
        {
          requestId,
          ...(conversationId ? { conversationId } : {}),
          messages: messages.map((message) => ({ role: message.role, content: message.content })),
          system: systemPrompt,
          knowledge: { query: lastUser?.content || '', hits },
          limits: { maxChars: config.limits.messageChars }
        },
        { onDelta: (text) => send({ type: 'delta', text }) },
        {
          signal: controller.signal,
          onAccepted: () => {
            provider = 'agent';
          }
        }
      );
    }

    try {
      send({ type: 'meta', requestId, provider, retrieval: { count: hits.length } });
      if (hits.length) {
        send({
          type: 'tool',
          name: 'dict.search',
          args: { queries: messages.filter((m) => m.role === 'user').slice(-3).map((m) => m.content) },
          resultCount: hits.length
        });
      }
      for (const [index, hit] of cards.entries()) {
        send({
          type: 'card',
          card: {
            id: `${requestId}-word-${index + 1}`,
            type: 'word',
            payload: hit
          }
        });
      }

      if (agentPromise) {
        try {
          const result = await agentPromise;
          send({ type: 'done', requestId, finishReason: result.finishReason });
        } catch (err) {
          const error = err as Error & { code?: string };
          const code = error.code || 'AGENT_ERROR';
          if (code === 'AI_ABORTED' || code === 'AGENT_ABORTED') {
            /* 客户端已断开：不发事件，交给 finally 清理。 */
          } else if (code === 'AGENT_DISCONNECTED' && provider === 'upstream' && aiConfigured()) {
            /* 检查在线后、请求被接受前 Agent 恰好离线：meta 已按 upstream 发出，回退云端 AI。 */
            const result = await streamChat(upstream, (text) => send({ type: 'delta', text }), controller.signal);
            if (!result.content.trim()) {
              send({ type: 'error', code: 'AI_EMPTY_RESPONSE', message: 'AI 没有返回内容，请重试' });
            } else {
              send({ type: 'done', requestId, finishReason: result.finishReason, usage: result.usage });
            }
          } else {
            send({ type: 'error', code, message: error.message.slice(0, 200) });
          }
        }
      } else {
        const result = await streamChat(upstream, (text) => send({ type: 'delta', text }), controller.signal);
        if (!result.content.trim()) {
          send({ type: 'error', code: 'AI_EMPTY_RESPONSE', message: 'AI 没有返回内容，请重试' });
        } else {
          send({ type: 'done', requestId, finishReason: result.finishReason, usage: result.usage });
        }
      }
      requestLog.set(requestId, { userId: user.id, status: 'done', at: Date.now() });
    } catch (err) {
      const error = err as Error & { code?: string };
      const code = error.code || 'AI_ERROR';
      if (code !== 'AI_ABORTED') {
        send({ type: 'error', code, message: error.message.slice(0, 200) });
      }
      requestLog.set(requestId, { userId: user.id, status: 'done', at: Date.now() });
    } finally {
      finished = true;
      reply.raw.off('close', onClose);
      releaseRate(user.id);
      if (!reply.raw.writableEnded) reply.raw.end();
    }
  });
}
