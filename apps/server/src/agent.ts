/* 本地 Agent 接管：内存连接注册表 + 对话请求编排。
 * 每个用户最多保留一条 Agent 连接；状态不落库，服务重启即清空。
 */

import type { SearchHit } from './knowledge.ts';

export const AGENT_PROTOCOL = 1;

const HEARTBEAT_SEC = 20;
const HEARTBEAT_MS = HEARTBEAT_SEC * 1000;
const IDLE_TIMEOUT_MS = 60_000;
const FIRST_DELTA_TIMEOUT_MS = 45_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 120_000;
const MAX_DELTA_CHARS = 2_000;
const MAX_TOTAL_CHARS = 40_000;
const CONNECTED = 1;

/** 只依赖 ws 的最小结构，方便测试注入假连接。 */
export interface AgentSocket {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  terminate(): void;
}

export interface AgentChatPayload {
  requestId: string;
  conversationId?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  system: string;
  knowledge: {
    query: string;
    hits: SearchHit[];
  };
  limits: { maxChars: number };
}

export interface AgentReplyResult {
  content: string;
  finishReason: string;
}

export interface AgentReplyHandlers {
  onDelta: (text: string) => void;
}

export interface AgentReplyOptions {
  signal?: AbortSignal;
  firstDeltaTimeoutMs?: number;
  totalTimeoutMs?: number;
  /** chat.request 成功写入连接后同步回调，用于在发 SSE meta 前确定 provider。 */
  onAccepted?: () => void;
}

export interface AgentStatusSnapshot {
  online: boolean;
  agent: {
    name: string;
    version: string;
    connectedAt: number;
    lastSeenAt: number;
  } | null;
}

interface PendingRequest {
  requestId: string;
  content: string;
  chars: number;
  onDelta: (text: string) => void;
  firstDeltaTimer: ReturnType<typeof setTimeout> | null;
  totalTimer: ReturnType<typeof setTimeout>;
  detachAbort: (() => void) | null;
  resolve: (result: AgentReplyResult) => void;
  reject: (error: Error) => void;
}

interface AgentConnection {
  userId: string;
  displayName: string;
  socket: AgentSocket;
  name: string;
  version: string;
  connectedAt: number;
  lastSeenAt: number;
  pingTimer: ReturnType<typeof setInterval> | null;
  pending: Map<string, PendingRequest>;
}

type ReplyOutcome =
  | { ok: true; finishReason: string }
  | { ok: false; code: string; message: string };

const connections = new Map<string, AgentConnection>();

function agentError(code: string, message: string): Error & { code: string } {
  return Object.assign(new Error(message), { code });
}

function sendFrame(connection: AgentConnection, frame: Record<string, unknown>): boolean {
  if (connection.socket.readyState !== CONNECTED) return false;
  try {
    connection.socket.send(JSON.stringify(frame));
    return true;
  } catch {
    return false;
  }
}

function cleanupPending(pending: PendingRequest): void {
  if (pending.firstDeltaTimer) {
    clearTimeout(pending.firstDeltaTimer);
    pending.firstDeltaTimer = null;
  }
  clearTimeout(pending.totalTimer);
  pending.detachAbort?.();
  pending.detachAbort = null;
}

/** 结束一条 pending；cancelReason 存在时先通知本地 Agent 停止生成。 */
function settlePending(
  connection: AgentConnection,
  pending: PendingRequest,
  outcome: ReplyOutcome,
  cancelReason?: string
): void {
  if (connection.pending.get(pending.requestId) !== pending) return;
  connection.pending.delete(pending.requestId);
  cleanupPending(pending);
  if (cancelReason) {
    sendFrame(connection, { type: 'chat.cancel', requestId: pending.requestId, reason: cancelReason });
  }
  if (outcome.ok) {
    pending.resolve({ content: pending.content, finishReason: outcome.finishReason });
  } else {
    pending.reject(agentError(outcome.code, outcome.message));
  }
}

function failAllPending(connection: AgentConnection, code: string, message: string): void {
  for (const pending of [...connection.pending.values()]) {
    if (connection.pending.get(pending.requestId) !== pending) continue;
    connection.pending.delete(pending.requestId);
    cleanupPending(pending);
    pending.reject(agentError(code, message));
  }
}

function cleanAgentField(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 64);
  return cleaned || fallback;
}

/** 新连接接入；同用户旧连接以 4001 replaced 关闭，其 pending 以断线结束。 */
export function attachAgent(userId: string, displayName: string, socket: AgentSocket): void {
  const previous = connections.get(userId);
  if (previous) {
    connections.delete(userId);
    if (previous.pingTimer) clearInterval(previous.pingTimer);
    failAllPending(previous, 'AGENT_DISCONNECTED', '本地 Agent 连接已被新连接替换');
    try {
      previous.socket.close(4001, 'replaced');
    } catch {
      /* 旧连接可能已经关闭 */
    }
  }

  const now = Date.now();
  const connection: AgentConnection = {
    userId,
    displayName,
    socket,
    name: 'local-agent',
    version: '',
    connectedAt: now,
    lastSeenAt: now,
    pingTimer: null,
    pending: new Map()
  };
  connections.set(userId, connection);

  connection.pingTimer = setInterval(() => {
    if (connections.get(userId) !== connection) return;
    if (Date.now() - connection.lastSeenAt > IDLE_TIMEOUT_MS) {
      try {
        socket.terminate();
      } catch {
        /* 已断开 */
      }
      detachAgent(userId, socket);
      return;
    }
    sendFrame(connection, { type: 'ping', ts: Date.now() });
  }, HEARTBEAT_MS);
  connection.pingTimer.unref?.();

  sendFrame(connection, {
    type: 'hello',
    protocol: AGENT_PROTOCOL,
    userId,
    displayName,
    heartbeatSec: HEARTBEAT_SEC,
    requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
    limits: { maxDeltaChars: MAX_DELTA_CHARS, maxTotalChars: MAX_TOTAL_CHARS }
  });
}

/** 断开指定连接；只移除当前代际，避免旧连接的 close 事件误删新连接。 */
export function detachAgent(userId: string, socket?: AgentSocket): void {
  const connection = connections.get(userId);
  if (!connection) return;
  if (socket && connection.socket !== socket) return;
  connections.delete(userId);
  if (connection.pingTimer) clearInterval(connection.pingTimer);
  failAllPending(connection, 'AGENT_DISCONNECTED', '本地 Agent 连接已断开');
}

/** 进程退出/测试清理：关闭所有连接并释放计时器。 */
export function closeAllAgents(): void {
  for (const [userId, connection] of [...connections]) {
    connections.delete(userId);
    if (connection.pingTimer) clearInterval(connection.pingTimer);
    failAllPending(connection, 'AGENT_DISCONNECTED', '本地 Agent 服务已关闭');
  }
}

export function isAgentOnline(userId: string): boolean {
  const connection = connections.get(userId);
  return Boolean(connection && connection.socket.readyState === CONNECTED);
}

export function agentStatus(userId: string): AgentStatusSnapshot {
  const connection = connections.get(userId);
  if (!connection || connection.socket.readyState !== CONNECTED) return { online: false, agent: null };
  return {
    online: true,
    agent: {
      name: connection.name,
      version: connection.version,
      connectedAt: connection.connectedAt,
      lastSeenAt: connection.lastSeenAt
    }
  };
}

/**
 * 向用户 Agent 下发一轮对话。
 * 调用即同步写入 chat.request（成功后触发 onAccepted），返回的 Promise 在
 * chat.done / chat.error / 超时 / 断线 / 客户端取消时结束。
 */
export function requestAgentReply(
  userId: string,
  payload: AgentChatPayload,
  handlers: AgentReplyHandlers,
  options: AgentReplyOptions = {}
): Promise<AgentReplyResult> {
  const connection = connections.get(userId);
  if (!connection || connection.socket.readyState !== CONNECTED) {
    return Promise.reject(agentError('AGENT_DISCONNECTED', '本地 Agent 未连接'));
  }
  if (connection.pending.has(payload.requestId)) {
    return Promise.reject(agentError('AI_BUSY', '本地 Agent 正在处理该请求'));
  }
  if (options.signal?.aborted) {
    return Promise.reject(agentError('AI_ABORTED', '请求已取消'));
  }

  return new Promise<AgentReplyResult>((resolve, reject) => {
    const pending: PendingRequest = {
      requestId: payload.requestId,
      content: '',
      chars: 0,
      onDelta: handlers.onDelta,
      firstDeltaTimer: null,
      totalTimer: setTimeout(() => {
        settlePending(
          connection,
          pending,
          { ok: false, code: 'AGENT_TIMEOUT', message: '本地 Agent 整轮回复超时' },
          'timeout'
        );
      }, Math.max(1, options.totalTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS)),
      detachAbort: null,
      resolve,
      reject
    };
    connection.pending.set(payload.requestId, pending);

    pending.firstDeltaTimer = setTimeout(() => {
      settlePending(
        connection,
        pending,
        { ok: false, code: 'AGENT_TIMEOUT', message: '本地 Agent 首条回复超时' },
        'timeout'
      );
    }, Math.max(1, options.firstDeltaTimeoutMs ?? FIRST_DELTA_TIMEOUT_MS));

    if (options.signal) {
      const onAbort = (): void => {
        settlePending(connection, pending, { ok: false, code: 'AI_ABORTED', message: '请求已取消' }, 'client_aborted');
      };
      options.signal.addEventListener('abort', onAbort, { once: true });
      pending.detachAbort = () => options.signal?.removeEventListener('abort', onAbort);
    }

    if (!sendFrame(connection, { type: 'chat.request', ...payload })) {
      settlePending(connection, pending, {
        ok: false,
        code: 'AGENT_DISCONNECTED',
        message: '本地 Agent 连接已断开'
      });
      return;
    }
    options.onAccepted?.();
  });
}

/** 处理 Agent 上行帧；未知 requestId、非本连接消息一律忽略。 */
export function handleAgentFrame(userId: string, socket: AgentSocket, raw: unknown): void {
  const connection = connections.get(userId);
  if (!connection || connection.socket !== socket) return;

  const text =
    typeof raw === 'string'
      ? raw
      : Buffer.isBuffer(raw)
        ? raw.toString('utf8')
        : raw instanceof ArrayBuffer
          ? Buffer.from(raw).toString('utf8')
          : '';
  if (!text) return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
  const frame = parsed as Record<string, unknown>;
  connection.lastSeenAt = Date.now();

  const type = typeof frame.type === 'string' ? frame.type : '';
  if (type === 'pong') return;

  if (type === 'register') {
    connection.name = cleanAgentField(frame.name, 'local-agent');
    connection.version = cleanAgentField(frame.version, '');
    sendFrame(connection, { type: 'registered', name: connection.name, version: connection.version });
    return;
  }

  const requestId = typeof frame.requestId === 'string' ? frame.requestId : '';
  if (!requestId) return;
  const pending = connection.pending.get(requestId);
  if (!pending) return;

  if (type === 'chat.delta') {
    const piece = typeof frame.text === 'string' ? frame.text : '';
    if (!piece) return;
    pending.content += piece;
    pending.chars += piece.length;
    if (pending.chars > MAX_TOTAL_CHARS) {
      settlePending(
        connection,
        pending,
        { ok: false, code: 'AGENT_OUTPUT_TOO_LARGE', message: '本地 Agent 输出超过 40000 字符' },
        'output_too_large'
      );
      return;
    }
    if (pending.firstDeltaTimer) {
      clearTimeout(pending.firstDeltaTimer);
      pending.firstDeltaTimer = null;
    }
    try {
      pending.onDelta(piece);
    } catch {
      /* 客户端已断开时 SSE 写入失败不影响 Agent 会话清理 */
    }
    return;
  }

  if (type === 'chat.done') {
    const reason =
      typeof frame.finishReason === 'string' && frame.finishReason.trim()
        ? frame.finishReason.trim().slice(0, 64)
        : 'agent';
    settlePending(connection, pending, { ok: true, finishReason: reason });
    return;
  }

  if (type === 'chat.error') {
    const code =
      typeof frame.code === 'string' && frame.code.trim() ? frame.code.trim().slice(0, 64) : 'AGENT_ERROR';
    const message =
      typeof frame.message === 'string' && frame.message.trim()
        ? frame.message.trim().slice(0, 200)
        : '本地 Agent 返回错误';
    settlePending(connection, pending, { ok: false, code, message });
  }
}
