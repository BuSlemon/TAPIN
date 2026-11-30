#!/usr/bin/env node
/*
 * TAPIN 本地 Agent 参考实现（协议 v1）
 *
 * 流程：获取 agent token → 连接 /ws/agent → 处理服务端下发的 chat.request，
 * 并用服务端真实检索到的知识条目组织回复。
 *
 * 运行（三选一，按优先级）：
 *   TAPIN_AGENT_TOKEN=<Web 端接入令牌> node examples/local-agent.mjs
 *   直接 node examples/local-agent.mjs（复用 data/local-agent-token.json 中未过期的令牌）
 *   TAPIN_LOCAL_ID=dev-local node examples/local-agent.mjs（自动登录、签发并保存令牌）
 *
 * 环境变量：
 *   TAPIN_AGENT_TOKEN      直接使用已签发的 agent token（最高优先级；无需登录）
 *   TAPIN_LOCAL_ID         以访客身份登录并签发 agent token（令牌缺失或失效时使用）
 *   TAPIN_AGENT_TOKEN_FILE 令牌保存路径，默认 apps/server/data/local-agent-token.json
 *   TAPIN_API              服务端地址，默认 http://127.0.0.1:8787
 *   TAPIN_DISPLAY_NAME     访客展示名，默认「本地学习者」
 *   TAPIN_AGENT_NAME       Agent 名称，默认 local-agent
 *
 * 注意：本示例只会输出 chat.request.knowledge.hits 中的真实字段，
 * 不会编造任何词义；没有命中时会明确说明未检索到词条。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = (process.env.TAPIN_API || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const LOCAL_ID = (process.env.TAPIN_LOCAL_ID || '').trim();
const PROVIDED_AGENT_TOKEN = (process.env.TAPIN_AGENT_TOKEN || '').trim();
const DISPLAY_NAME = (process.env.TAPIN_DISPLAY_NAME || '本地学习者').trim();
const AGENT_NAME = (process.env.TAPIN_AGENT_NAME || 'local-agent').trim();
const AGENT_VERSION = '0.1.0';
const DELTA_INTERVAL_MS = 60;
const DELTA_CHARS = 60;
const DEFAULT_TOKEN_FILE = fileURLToPath(new URL('../data/local-agent-token.json', import.meta.url));
const TOKEN_FILE = (process.env.TAPIN_AGENT_TOKEN_FILE || DEFAULT_TOKEN_FILE).trim();
/** 提前 60 秒视为过期，避免用临期令牌连接被 4401 拒绝。 */
const TOKEN_EXPIRY_MARGIN_MS = 60_000;
/** 异常断线的重连节奏：1s → 2s → 5s → 10s → 上限 30s。 */
const RECONNECT_DELAYS_MS = [1000, 2000, 5000, 10000, 30000];
/** 连接稳定达到该时长后才清零重试计数，避免短命连接永远从 1 秒开始重连。 */
const STABLE_CONNECTION_MS = 30_000;

if (typeof WebSocket !== 'function') {
  console.error('当前 Node 没有全局 WebSocket，请使用 Node 22+（推荐 Node 26）');
  process.exit(1);
}

let userToken = '';
let agentToken = PROVIDED_AGENT_TOKEN;
let socket = null;
let agentName = AGENT_NAME;
let stopping = false;
let retries = 0;
let reconnectTimer = null;
let stableTimer = null;
const cancelled = new Set();

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 连接稳定 30 秒后再清零重试计数；期间断线则保留当前退避进度。 */
function markConnectionStable() {
  clearStableTimer();
  stableTimer = setTimeout(() => {
    stableTimer = null;
    retries = 0;
  }, STABLE_CONNECTION_MS);
}

function clearStableTimer() {
  if (stableTimer) {
    clearTimeout(stableTimer);
    stableTimer = null;
  }
}

/** 读取本地保存的令牌；文件缺失、JSON 损坏或临期时按无令牌处理。 */
function readSavedToken() {
  try {
    const raw = fs.readFileSync(TOKEN_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const token = typeof parsed.token === 'string' ? parsed.token : '';
    const expiresAt = typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0;
    if (!token) return '';
    if (expiresAt - Date.now() <= TOKEN_EXPIRY_MARGIN_MS) {
      console.log('本地保存的接入令牌已过期或不完整，按无令牌处理');
      return '';
    }
    return token;
  } catch {
    return '';
  }
}

/** 只持久化令牌本身，文件权限 0600；写入失败不阻断本次连接。 */
function saveToken(token, expiresAt) {
  try {
    fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
    fs.writeFileSync(
      TOKEN_FILE,
      JSON.stringify({ token, expiresAt, savedAt: Date.now() }, null, 2),
      { mode: 0o600 }
    );
    try {
      /* 已存在的文件不会被 mode 收紧，写入后再尝试一次；Windows 上失败可忽略。 */
      fs.chmodSync(TOKEN_FILE, 0o600);
    } catch {
      /* 权限位不可用的平台忽略即可。 */
    }
    console.log(`接入令牌已保存到 ${TOKEN_FILE}`);
  } catch (error) {
    console.warn(`接入令牌保存失败（下次启动需重新签发）：${error.message}`);
  }
}

function clearSavedToken() {
  try {
    fs.rmSync(TOKEN_FILE, { force: true });
  } catch {
    /* 文件不存在或不可删时忽略；下次启动会按无令牌处理。 */
  }
}

async function postJson(path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body ?? {})
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* 非 JSON 响应按错误处理 */
  }
  if (!response.ok) {
    const message = json?.error?.message || text.slice(0, 200) || response.statusText;
    const error = new Error(`HTTP ${response.status} ${path}：${message}`);
    error.status = response.status;
    throw error;
  }
  return json;
}

async function login() {
  if (!LOCAL_ID) throw new Error('接入令牌不可用且未提供 TAPIN_LOCAL_ID，无法自动登录');
  const result = await postJson('/api/auth/guest', { localId: LOCAL_ID, displayName: DISPLAY_NAME });
  userToken = result.token;
  console.log(`访客身份就绪：${result.userId}`);
}

async function issueAgentToken() {
  if (!userToken) await login();
  try {
    return await postJson('/api/agent/token', {}, userToken);
  } catch (error) {
    // 用户 token 失效时重新登录一次
    if (error.status === 401) {
      await login();
      return postJson('/api/agent/token', {}, userToken);
    }
    throw error;
  }
}

/** 用 TAPIN_LOCAL_ID 登录并签发新令牌，同时写入本地文件供下次启动复用。 */
async function renewAgentToken() {
  if (!LOCAL_ID) throw new Error('未提供 TAPIN_LOCAL_ID，无法自动签发接入令牌');
  const issued = await issueAgentToken();
  if (!issued || typeof issued.token !== 'string' || !issued.token) {
    throw new Error('接入令牌响应格式不正确');
  }
  agentToken = issued.token;
  saveToken(issued.token, typeof issued.expiresAt === 'number' ? issued.expiresAt : 0);
  return agentToken;
}

function send(frame) {
  if (!socket || socket.readyState !== 1) return false;
  socket.send(JSON.stringify(frame));
  return true;
}

function splitText(text, size) {
  const chars = Array.from(text);
  const chunks = [];
  for (let index = 0; index < chars.length; index += size) {
    chunks.push(chars.slice(index, index + size).join(''));
  }
  return chunks;
}

/** 只使用服务端检索结果中的真实字段组织回复，绝不编造词义。 */
function buildReply(hits) {
  const lines = [`本地 Agent 已接管（${agentName}）。`];
  if (!hits.length) {
    lines.push('未检索到词条。可以补充中文释义、发音、拼写片段或使用语境再试。');
    return lines.join('\n');
  }
  lines.push(`本次服务端检索到 ${hits.length} 条真实词条：`);
  hits.forEach((hit, index) => {
    const spelling = typeof hit.spelling === 'string' ? hit.spelling : '';
    const primaryZh = typeof hit.primaryZh === 'string' ? hit.primaryZh : '';
    if (!spelling) return;
    lines.push(`${index + 1}. ${spelling}：${primaryZh || '（词库未提供释义）'}`);
  });
  return lines.join('\n');
}

async function handleChatRequest(request) {
  const requestId = typeof request.requestId === 'string' ? request.requestId : '';
  if (!requestId) return;
  const hits = Array.isArray(request.knowledge?.hits) ? request.knowledge.hits : [];
  const reply = buildReply(hits);
  const chunks = splitText(reply, DELTA_CHARS);
  try {
    for (const chunk of chunks) {
      if (stopping || cancelled.has(requestId)) return;
      if (!send({ type: 'chat.delta', requestId, text: chunk })) return;
      await delay(DELTA_INTERVAL_MS);
    }
    if (stopping || cancelled.has(requestId)) return;
    send({ type: 'chat.done', requestId, finishReason: 'agent' });
    console.log(`已回复 ${requestId}：命中 ${hits.length} 条`);
  } finally {
    cancelled.delete(requestId);
  }
}

function handleFrame(frame) {
  switch (frame.type) {
    case 'hello':
      console.log(`已连接用户 ${frame.userId}（${frame.displayName}），协议 v${frame.protocol}`);
      send({ type: 'register', name: AGENT_NAME, version: AGENT_VERSION });
      break;
    case 'registered':
      /* 注册成功不代表连接稳定：持续 30 秒后才清零重试计数。 */
      markConnectionStable();
      if (typeof frame.name === 'string' && frame.name) agentName = frame.name;
      console.log(`注册成功：${agentName}${frame.version ? ` v${frame.version}` : ''}`);
      break;
    case 'ping':
      send({ type: 'pong', ts: frame.ts });
      break;
    case 'chat.request':
      void handleChatRequest(frame);
      break;
    case 'chat.cancel':
      cancelled.add(frame.requestId);
      console.log(`收到取消：${frame.requestId}（${frame.reason || '未说明原因'}）`);
      break;
    default:
      break;
  }
}

function scheduleReconnect() {
  if (stopping) return;
  const delayMs = RECONNECT_DELAYS_MS[Math.min(retries, RECONNECT_DELAYS_MS.length - 1)];
  retries += 1;
  console.log(`${(delayMs / 1000).toFixed(1)}s 后重连（第 ${retries} 次）`);
  reconnectTimer = setTimeout(async () => {
    if (stopping) return;
    try {
      if (!agentToken) await renewAgentToken();
      connect();
    } catch (error) {
      if (!agentToken) {
        console.error(
          `重新签发接入令牌失败：${error.message}；本地令牌文件已清除，将按退避继续重试（需 TAPIN_LOCAL_ID 才能自动续签）`
        );
      } else {
        console.error(`重连准备失败：${error.message}`);
      }
      scheduleReconnect();
    }
  }, delayMs);
}

function connect() {
  if (stopping || !agentToken) return;
  const wsUrl = `${API.replace(/^http/, 'ws')}/ws/agent?token=${encodeURIComponent(agentToken)}`;
  console.log(`连接 ${wsUrl.replace(/token=[^&]+/, 'token=***')}`);
  socket = new WebSocket(wsUrl);

  socket.addEventListener('open', () => {
    console.log('WebSocket 已连接');
  });

  socket.addEventListener('message', (event) => {
    let frame = null;
    try {
      frame = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
    } catch {
      return;
    }
    if (!frame || typeof frame !== 'object') return;
    handleFrame(frame);
  });

  socket.addEventListener('error', () => {
    /* 统一由 close 事件处理重连 */
  });

  socket.addEventListener('close', (event) => {
    socket = null;
    /* 连接未满稳定期就断开：取消清零计时，保留退避进度。 */
    clearStableTimer();
    if (stopping) return;
    console.log(`连接关闭：code=${event.code} reason=${event.reason || ''}`);
    if (event.code === 4001) {
      // 同一账号已有更新的连接，继续重连只会互相顶替
      console.error('当前连接已被同账号的新连接顶替，示例退出');
      stopping = true;
      process.exit(1);
    }
    if (event.code === 4401) {
      /* 令牌已失效：先清除本地文件，只有重新签发成功才写回新文件。 */
      clearSavedToken();
      if (!LOCAL_ID) {
        console.error('接入令牌已失效（过期或被替换），本机保存的令牌已清除；请重新设置 TAPIN_AGENT_TOKEN 或 TAPIN_LOCAL_ID 后重启');
        stopping = true;
        process.exit(1);
      }
      // token 无效或过期：下次重连前用 localId 重新登录、签发并保存
      agentToken = '';
      console.error('接入令牌已失效，本机保存的令牌已清除；将用 TAPIN_LOCAL_ID 重新登录并签发新令牌');
    }
    scheduleReconnect();
  });
}

async function main() {
  if (!agentToken) {
    agentToken = readSavedToken();
    if (agentToken) console.log('复用本地保存的接入令牌（无需重新输入）');
  }
  if (!agentToken) {
    if (!LOCAL_ID) {
      console.error(
        '缺少可用的接入令牌：请设置 TAPIN_AGENT_TOKEN、准备本地令牌文件，或设置 TAPIN_LOCAL_ID 让示例自动签发'
      );
      process.exit(1);
    }
    await renewAgentToken();
  }
  connect();
}

process.on('SIGINT', () => {
  stopping = true;
  clearStableTimer();
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (socket && socket.readyState <= 1) {
    socket.close(1000, 'bye');
  }
  console.log('\n本地 Agent 已退出');
  setTimeout(() => process.exit(0), 100).unref();
});

main().catch((error) => {
  console.error(`启动失败：${error.message}`);
  process.exit(1);
});
