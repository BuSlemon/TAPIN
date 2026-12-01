import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/* 先指向临时目录并固定测试密钥，再导入服务端模块，避免污染 apps/server/data。 */
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tapin-agent-test-'));
process.env.DATA_DIR = dataDir;
process.env.AUTH_SECRET = 'tapin-agent-test-secret-0123456789';

const auth = await import('./auth.ts');
const agent = await import('./agent.ts');
const { closeDb } = await import('./db.ts');
const { default: Fastify } = await import('fastify');
const { default: websocket } = await import('@fastify/websocket');
const { agentRoutes } = await import('./routes/agent.ts');
const { aiRoutes } = await import('./routes/ai.ts');

const user = { id: 'u-agent-test', displayName: 'Agent 测试者', localId: 'local-agent-test' };
const userToken = auth.signToken(user);
const agentToken = auth.issueAgentToken(user).token;

const app = Fastify({ logger: false });
await app.register(websocket, { options: { maxPayload: 64 * 1024 } });
await app.register(agentRoutes);
await app.register(aiRoutes);
await app.ready();

after(async () => {
  agent.closeAllAgents();
  await app.close();
  closeDb();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

type Frame = Record<string, any>;

interface FakeSocket {
  readyState: number;
  frames: Frame[];
  closed: { code?: number; reason?: string } | null;
  terminated: boolean;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  terminate(): void;
}

function fakeSocket(): FakeSocket {
  const socket: FakeSocket = {
    readyState: 1,
    frames: [],
    closed: null,
    terminated: false,
    send(data: string) {
      socket.frames.push(JSON.parse(data));
    },
    close(code?: number, reason?: string) {
      socket.closed = { code, reason };
      socket.readyState = 3;
    },
    terminate() {
      socket.terminated = true;
      socket.readyState = 3;
    }
  };
  return socket;
}

function helloFrame(socket: FakeSocket): Frame {
  const hello = socket.frames.find((frame) => frame.type === 'hello');
  assert.ok(hello, '连接后应首先收到 hello');
  return hello as Frame;
}

function collectFrames(client: any, frames: Frame[]): void {
  client.on('message', (data: { toString(): string }) => {
    try {
      frames.push(JSON.parse(data.toString()));
    } catch {
      /* 忽略非 JSON 消息 */
    }
  });
}

async function waitForFrame(frames: Frame[], type: string, timeoutMs = 2_000): Promise<Frame> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const found = frames.find((frame) => frame.type === type);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`等待 ${type} 帧超时`);
}

test('user token 可签发 agent token，且 agent token scope 为 agent', () => {
  const decodedUser = auth.verifyToken(userToken);
  assert.equal(decodedUser?.scope, 'user');

  const issued = auth.issueAgentToken(user);
  const decodedAgent = auth.verifyToken(issued.token);
  assert.equal(decodedAgent?.scope, 'agent');
  assert.equal(decodedAgent?.id, user.id);

  const ttl = issued.expiresAt - Date.now();
  assert.ok(ttl > 29 * 24 * 60 * 60 * 1000, 'agent token 有效期应接近 30 天');
  assert.ok(ttl <= 30 * 24 * 60 * 60 * 1000 + 1_000);
});

test('旧格式 token（无 s 字段）视为 user scope', () => {
  const payload = Buffer.from(
    JSON.stringify({ u: 'u-legacy', n: '旧用户', l: 'local-legacy-01', exp: Date.now() + 60_000 })
  ).toString('base64url');
  const signature = crypto.createHmac('sha256', process.env.AUTH_SECRET as string).update(payload).digest('base64url');
  const decoded = auth.verifyToken(`${payload}.${signature}`);
  assert.equal(decoded?.scope, 'user');
  assert.equal(decoded?.id, 'u-legacy');
});

test('POST /api/agent/token：未登录 401，user token 200，agent token 不能再次签发', async () => {
  const unauthorized = await app.inject({ method: 'POST', url: '/api/agent/token' });
  assert.equal(unauthorized.statusCode, 401);
  assert.equal(unauthorized.json().error.code, 'AUTH_REQUIRED');

  const ok = await app.inject({
    method: 'POST',
    url: '/api/agent/token',
    headers: { authorization: `Bearer ${userToken}` }
  });
  assert.equal(ok.statusCode, 200);
  const body = ok.json();
  assert.equal(body.protocol, 1);
  assert.equal(typeof body.token, 'string');
  assert.ok(body.expiresAt > Date.now());

  const again = await app.inject({
    method: 'POST',
    url: '/api/agent/token',
    headers: { authorization: `Bearer ${body.token}` }
  });
  assert.equal(again.statusCode, 403);
  assert.equal(again.json().error.code, 'AGENT_TOKEN_NOT_ALLOWED');
});

test('GET /api/agent/status：离线/在线字段与 agent token 均可访问', async () => {
  const unauthorized = await app.inject({ method: 'GET', url: '/api/agent/status' });
  assert.equal(unauthorized.statusCode, 401);

  const offline = await app.inject({
    method: 'GET',
    url: '/api/agent/status',
    headers: { authorization: `Bearer ${userToken}` }
  });
  assert.equal(offline.statusCode, 200);
  const empty = offline.json();
  assert.equal(empty.protocol, 1);
  assert.equal(empty.online, false);
  assert.equal(empty.agent, null);
  assert.equal(empty.wsPath, '/ws/agent');
  assert.equal(typeof empty.aiConfigured, 'boolean');

  const socket = fakeSocket();
  agent.attachAgent(user.id, user.displayName, socket);
  agent.handleAgentFrame(
    user.id,
    socket,
    JSON.stringify({ type: 'register', name: '  本地推理机  ', version: '1.0.0' })
  );

  const online = await app.inject({
    method: 'GET',
    url: '/api/agent/status',
    headers: { authorization: `Bearer ${agentToken}` }
  });
  assert.equal(online.statusCode, 200);
  const status = online.json();
  assert.equal(status.online, true);
  assert.equal(status.agent.name, '本地推理机');
  assert.equal(status.agent.version, '1.0.0');
  assert.equal(typeof status.agent.connectedAt, 'number');
  assert.equal(typeof status.agent.lastSeenAt, 'number');
  assert.ok(status.agent.lastSeenAt >= status.agent.connectedAt);

  agent.detachAgent(user.id, socket);
  assert.equal(agent.agentStatus(user.id).online, false);
});

test('/api/ai/chat 拒绝 agent scope token', async () => {
  const response = await app.inject({
    method: 'POST',
    url: '/api/ai/chat',
    headers: { authorization: `Bearer ${agentToken}` },
    payload: { messages: [{ role: 'user', content: '你好' }] }
  });
  assert.equal(response.statusCode, 403);
  assert.equal(response.json().error.code, 'AGENT_TOKEN_NOT_ALLOWED');
});

test('注册表：hello 字段、注册清洗、新连接顶替旧连接', () => {
  const userId = 'u-attach-test';
  const first = fakeSocket();
  agent.attachAgent(userId, '测试学习者', first);

  const hello = helloFrame(first);
  assert.deepEqual(hello, {
    type: 'hello',
    protocol: 1,
    userId,
    displayName: '测试学习者',
    heartbeatSec: 20,
    requestTimeoutMs: 120000,
    limits: { maxDeltaChars: 2000, maxTotalChars: 40000 }
  });

  agent.handleAgentFrame(userId, first, JSON.stringify({ type: 'register', version: '9.9' }));
  const registered = first.frames.find((frame) => frame.type === 'registered');
  assert.deepEqual(registered, { type: 'registered', name: 'local-agent', version: '9.9' });

  const second = fakeSocket();
  agent.attachAgent(userId, '测试学习者', second);
  assert.deepEqual(first.closed, { code: 4001, reason: 'replaced' });
  assert.equal(helloFrame(second).type, 'hello');

  /* 旧连接的 close 事件不应移除新连接 */
  agent.detachAgent(userId, first);
  assert.equal(agent.agentStatus(userId).online, true);
  agent.detachAgent(userId, second);
  assert.equal(agent.agentStatus(userId).online, false);
});

test('requestAgentReply：delta 透传并在 done 时返回 finishReason', async () => {
  const userId = 'u-reply-test';
  const socket = fakeSocket();
  agent.attachAgent(userId, '测试学习者', socket);

  const deltas: string[] = [];
  const pending = agent.requestAgentReply(
    userId,
    {
      requestId: 'req-reply-1',
      conversationId: 'conv-1',
      messages: [{ role: 'user', content: 'sustain 是什么意思' }],
      system: '系统提示',
      knowledge: { query: 'sustain 是什么意思', hits: [] },
      limits: { maxChars: 2000 }
    },
    { onDelta: (text) => deltas.push(text) }
  );

  const request = socket.frames.find((frame) => frame.type === 'chat.request');
  assert.ok(request, '应向 Agent 下发 chat.request');
  assert.equal(request?.requestId, 'req-reply-1');
  assert.equal(request?.conversationId, 'conv-1');
  assert.equal(request?.system, '系统提示');
  assert.deepEqual(request?.limits, { maxChars: 2000 });

  agent.handleAgentFrame(userId, socket, JSON.stringify({ type: 'chat.delta', requestId: 'req-reply-1', text: '第一段' }));
  agent.handleAgentFrame(userId, socket, JSON.stringify({ type: 'chat.delta', requestId: 'req-reply-1', text: '第二段' }));
  agent.handleAgentFrame(userId, socket, JSON.stringify({ type: 'chat.done', requestId: 'req-reply-1', finishReason: 'stop' }));

  const result = await pending;
  assert.equal(result.content, '第一段第二段');
  assert.equal(result.finishReason, 'stop');
  assert.deepEqual(deltas, ['第一段', '第二段']);

  agent.detachAgent(userId, socket);
});

test('requestAgentReply：首条 delta 超时发送 chat.cancel 并报 AGENT_TIMEOUT', async () => {
  const userId = 'u-timeout-test';
  const socket = fakeSocket();
  agent.attachAgent(userId, '测试学习者', socket);

  const pending = agent.requestAgentReply(
    userId,
    {
      requestId: 'req-timeout-1',
      messages: [{ role: 'user', content: '你好' }],
      system: '',
      knowledge: { query: '你好', hits: [] },
      limits: { maxChars: 2000 }
    },
    { onDelta: () => undefined },
    { firstDeltaTimeoutMs: 30, totalTimeoutMs: 500 }
  );

  await assert.rejects(pending, (error: any) => error.code === 'AGENT_TIMEOUT');
  const cancel = socket.frames.find((frame) => frame.type === 'chat.cancel');
  assert.equal(cancel?.requestId, 'req-timeout-1');
  assert.equal(cancel?.reason, 'timeout');
  assert.equal(agent.agentStatus(userId).online, true);

  agent.detachAgent(userId, socket);
});

test('requestAgentReply：整轮超时报 AGENT_TIMEOUT', async () => {
  const userId = 'u-timeout-total';
  const socket = fakeSocket();
  agent.attachAgent(userId, '测试学习者', socket);

  const pending = agent.requestAgentReply(
    userId,
    {
      requestId: 'req-timeout-2',
      messages: [{ role: 'user', content: '你好' }],
      system: '',
      knowledge: { query: '你好', hits: [] },
      limits: { maxChars: 2000 }
    },
    { onDelta: () => undefined },
    { firstDeltaTimeoutMs: 1_000, totalTimeoutMs: 30 }
  );

  await assert.rejects(pending, (error: any) => error.code === 'AGENT_TIMEOUT');
  agent.detachAgent(userId, socket);
});

test('requestAgentReply：Agent 断线时 pending 以 AGENT_DISCONNECTED 结束', async () => {
  const userId = 'u-disconnect-test';
  const socket = fakeSocket();
  agent.attachAgent(userId, '测试学习者', socket);

  const pending = agent.requestAgentReply(
    userId,
    {
      requestId: 'req-disconnect-1',
      messages: [{ role: 'user', content: '你好' }],
      system: '',
      knowledge: { query: '你好', hits: [] },
      limits: { maxChars: 2000 }
    },
    { onDelta: () => undefined }
  );

  agent.detachAgent(userId, socket);
  await assert.rejects(pending, (error: any) => error.code === 'AGENT_DISCONNECTED');
  assert.equal(agent.agentStatus(userId).online, false);
});

test('requestAgentReply：新连接顶替时旧 pending 以 AGENT_DISCONNECTED 结束', async () => {
  const userId = 'u-replace-pending';
  const first = fakeSocket();
  agent.attachAgent(userId, '测试学习者', first);
  const pending = agent.requestAgentReply(
    userId,
    {
      requestId: 'req-replaced-1',
      messages: [{ role: 'user', content: '你好' }],
      system: '',
      knowledge: { query: '你好', hits: [] },
      limits: { maxChars: 2000 }
    },
    { onDelta: () => undefined }
  );

  const second = fakeSocket();
  agent.attachAgent(userId, '测试学习者', second);
  await assert.rejects(pending, (error: any) => error.code === 'AGENT_DISCONNECTED');
  assert.deepEqual(first.closed, { code: 4001, reason: 'replaced' });
  agent.detachAgent(userId, second);
});

test('requestAgentReply：累计输出超限时取消并报 AGENT_OUTPUT_TOO_LARGE', async () => {
  const userId = 'u-too-large';
  const socket = fakeSocket();
  agent.attachAgent(userId, '测试学习者', socket);

  const pending = agent.requestAgentReply(
    userId,
    {
      requestId: 'req-large-1',
      messages: [{ role: 'user', content: '你好' }],
      system: '',
      knowledge: { query: '你好', hits: [] },
      limits: { maxChars: 2000 }
    },
    { onDelta: () => undefined }
  );

  agent.handleAgentFrame(
    userId,
    socket,
    JSON.stringify({ type: 'chat.delta', requestId: 'req-large-1', text: 'x'.repeat(40_001) })
  );

  await assert.rejects(pending, (error: any) => error.code === 'AGENT_OUTPUT_TOO_LARGE');
  const cancel = socket.frames.find((frame) => frame.type === 'chat.cancel');
  assert.equal(cancel?.reason, 'output_too_large');
  agent.detachAgent(userId, socket);
});

test('requestAgentReply：未知 requestId 与旧连接消息被忽略', async () => {
  const userId = 'u-ignore-test';
  const socket = fakeSocket();
  agent.attachAgent(userId, '测试学习者', socket);

  const deltas: string[] = [];
  const pending = agent.requestAgentReply(
    userId,
    {
      requestId: 'req-ignore-1',
      messages: [{ role: 'user', content: '你好' }],
      system: '',
      knowledge: { query: '你好', hits: [] },
      limits: { maxChars: 2000 }
    },
    { onDelta: (text) => deltas.push(text) }
  );

  agent.handleAgentFrame(userId, socket, JSON.stringify({ type: 'chat.delta', requestId: 'req-unknown', text: '伪造' }));
  agent.handleAgentFrame(userId, fakeSocket(), JSON.stringify({ type: 'chat.delta', requestId: 'req-ignore-1', text: '伪造' }));
  agent.handleAgentFrame(userId, socket, JSON.stringify({ type: 'chat.done', requestId: 'req-ignore-1' }));

  const result = await pending;
  assert.deepEqual(deltas, []);
  assert.equal(result.content, '');
  assert.equal(result.finishReason, 'agent');

  agent.detachAgent(userId, socket);
});

test('requestAgentReply：客户端中止时发送 chat.cancel(client_aborted)', async () => {
  const userId = 'u-abort-test';
  const socket = fakeSocket();
  agent.attachAgent(userId, '测试学习者', socket);

  const controller = new AbortController();
  const pending = agent.requestAgentReply(
    userId,
    {
      requestId: 'req-abort-1',
      messages: [{ role: 'user', content: '你好' }],
      system: '',
      knowledge: { query: '你好', hits: [] },
      limits: { maxChars: 2000 }
    },
    { onDelta: () => undefined },
    { signal: controller.signal }
  );

  controller.abort();
  await assert.rejects(pending, (error: any) => error.code === 'AI_ABORTED');
  const cancel = socket.frames.find((frame) => frame.type === 'chat.cancel');
  assert.equal(cancel?.reason, 'client_aborted');
  agent.detachAgent(userId, socket);
});

test('requestAgentReply：Agent 未连接时直接报 AGENT_DISCONNECTED', async () => {
  await assert.rejects(
    agent.requestAgentReply(
      'u-no-agent',
      {
        requestId: 'req-no-agent',
        messages: [{ role: 'user', content: '你好' }],
        system: '',
        knowledge: { query: '你好', hits: [] },
        limits: { maxChars: 2000 }
      },
      { onDelta: () => undefined }
    ),
    (error: any) => error.code === 'AGENT_DISCONNECTED'
  );
});

test('WS /ws/agent：user token 被 4401 拒绝，agent token 收到 hello 并可注册', async () => {
  const rejected = await app.injectWS(`/ws/agent?token=${encodeURIComponent(userToken)}`);
  const closeCode = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('等待 4401 关闭超时')), 2_000);
    rejected.once('close', (code: number) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
  assert.equal(closeCode, 4401);

  const received: Frame[] = [];
  const ws = await app.injectWS(
    `/ws/agent?token=${encodeURIComponent(agentToken)}`,
    {},
    { onInit: (client: any) => collectFrames(client, received) }
  );
  const hello = await waitForFrame(received, 'hello');
  assert.equal(hello.protocol, 1);
  assert.equal(hello.userId, user.id);
  assert.equal(agent.agentStatus(user.id).online, true);

  ws.send(JSON.stringify({ type: 'register', name: 'WS 本地 Agent', version: '2.0.0' }));
  const registered = await waitForFrame(received, 'registered');
  assert.equal(registered.name, 'WS 本地 Agent');
  assert.equal(registered.version, '2.0.0');
  assert.equal(agent.agentStatus(user.id).agent?.name, 'WS 本地 Agent');

  ws.close();
  await new Promise<void>((resolve) => ws.once('close', () => resolve()));
  assert.equal(agent.agentStatus(user.id).online, false);
});
