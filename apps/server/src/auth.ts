/* 访客身份：复用客户端本地身份 localId，服务端签发 HMAC token。
 * 不做假登录；token 只绑定 userId，不携带设备隐私。
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.ts';
import { getDb, type Db } from './db.ts';

export type TokenScope = 'user' | 'agent';

export interface AuthUser {
  id: string;
  displayName: string;
  localId: string;
}

/** verifyToken 的解码结果：旧 token 没有 s 字段，一律视为 user scope。 */
export interface VerifiedUser extends AuthUser {
  scope: TokenScope;
}

const TOKEN_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const AGENT_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

let cachedSecret: string | null = null;

function secret(): string {
  if (cachedSecret) return cachedSecret;
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 16) {
    cachedSecret = process.env.AUTH_SECRET;
    return cachedSecret;
  }
  const file = path.join(config.dataDir, 'auth-secret.txt');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing.length >= 32) {
      cachedSecret = existing;
      return cachedSecret;
    }
  } catch {
    /* 首次启动时创建。 */
  }
  const created = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, created, { mode: 0o600 });
  cachedSecret = created;
  return cachedSecret;
}

function b64(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
}

function signWithExpiry(user: AuthUser, scope: TokenScope, ttlMs: number): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + ttlMs;
  const payload = b64(
    JSON.stringify({
      u: user.id,
      n: user.displayName,
      l: user.localId,
      exp: expiresAt,
      s: scope
    })
  );
  return { token: `${payload}.${sign(payload)}`, expiresAt };
}

export function signToken(user: AuthUser): string {
  return signWithExpiry(user, 'user', TOKEN_TTL_MS).token;
}

/** 本地 Agent 专用 token：只允许连接 /ws/agent 与读取知识接口，不能再次签发。 */
export function issueAgentToken(user: AuthUser): { token: string; expiresAt: number } {
  return signWithExpiry(user, 'agent', AGENT_TOKEN_TTL_MS);
}

export function verifyToken(token: string | null | undefined): VerifiedUser | null {
  if (!token) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      u?: string;
      n?: string;
      l?: string;
      exp?: number;
      s?: string;
    };
    if (!parsed.u || !parsed.exp || parsed.exp < Date.now()) return null;
    return {
      id: parsed.u,
      displayName: parsed.n || '学习者',
      localId: parsed.l || '',
      scope: parsed.s === 'agent' ? 'agent' : 'user'
    };
  } catch {
    return null;
  }
}

function cleanName(input: unknown): string {
  const raw = typeof input === 'string' ? input : '';
  const cleaned = raw.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24);
  return cleaned || '学习者';
}

export interface GuestLoginInput {
  localId?: unknown;
  displayName?: unknown;
}

export function guestLogin(db: Db, input: GuestLoginInput): AuthUser & { token: string } {
  const localId = typeof input.localId === 'string' ? input.localId.trim().slice(0, 128) : '';
  if (localId.length < 6) {
    throw Object.assign(new Error('localId 至少 6 位'), { code: 'AUTH_BAD_LOCAL_ID' });
  }
  const displayName = cleanName(input.displayName);
  const id = 'u-' + crypto.createHash('sha256').update(localId).digest('hex').slice(0, 16);
  const now = Date.now();
  const existing = db.prepare('SELECT id, display_name, local_id FROM users WHERE local_id = ?').get(localId) as
    | { id: string; display_name: string; local_id: string }
    | undefined;
  if (existing) {
    db.prepare('UPDATE users SET display_name = ?, last_seen_at = ? WHERE id = ?').run(
      displayName,
      now,
      existing.id
    );
    const user = { id: existing.id, displayName, localId };
    return { ...user, token: signToken(user) };
  }
  db.prepare('INSERT INTO users (id, local_id, display_name, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)').run(
    id,
    localId,
    displayName,
    now,
    now
  );
  const user = { id, displayName, localId };
  return { ...user, token: signToken(user) };
}

export function userFromRequest(
  headers: Record<string, unknown>,
  query: Record<string, unknown>
): VerifiedUser | null {
  const header = headers.authorization;
  let token: string | null = null;
  if (typeof header === 'string' && header.startsWith('Bearer ')) token = header.slice(7).trim();
  if (!token && typeof query.token === 'string') token = query.token;
  return verifyToken(token);
}

export function getUser(db: Db, id: string): AuthUser | null {
  const row = db.prepare('SELECT id, display_name, local_id FROM users WHERE id = ?').get(id) as
    | { id: string; display_name: string; local_id: string }
    | undefined;
  return row ? { id: row.id, displayName: row.display_name, localId: row.local_id } : null;
}
