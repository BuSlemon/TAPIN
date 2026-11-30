/* 访客身份与访问令牌：/api/auth/guest 登录 + localStorage 缓存。
 * AI 对话联网调用复用同一份用户 token。
 */

const IDENTITY_KEY = 'tapin.account.v1';
const TOKEN_KEY = 'tapin.ai.token.v1';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 隐私模式下 localStorage 可能不可用；token 只影响下次复用，不阻断请求。 */
  }
}

function storageRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* 同上。 */
  }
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

/** 复用本地账号的 localId；与 infrastructure/local/account.ts 使用同一存储键。 */
export function readLocalId(): string {
  const raw = storageGet(IDENTITY_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<{ id: string; createdAt: number }>;
      if (typeof parsed.id === 'string' && parsed.id) return parsed.id;
    } catch {
      /* 损坏的身份记录按缺失处理。 */
    }
  }
  const created = { id: 'local-' + Date.now().toString(36), createdAt: Date.now() };
  storageSet(IDENTITY_KEY, JSON.stringify(created));
  return created.id;
}

export function readCachedToken(): string | null {
  return storageGet(TOKEN_KEY);
}

export function clearCachedToken(): void {
  storageRemove(TOKEN_KEY);
}

/** 真实创建访客身份并缓存 token；失败时抛出带原因的异常。 */
export async function createGuestToken(
  fetchImpl: typeof fetch,
  displayName = '学习者'
): Promise<string> {
  let response: Response;
  try {
    response = await fetchImpl('/api/auth/guest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ localId: readLocalId(), displayName })
    });
  } catch (err) {
    throw new Error(`访客身份服务不可达：${errorMessage(err)}`);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = errorFromBody(body, `访客身份创建失败（HTTP ${response.status}）`);
    throw new Error(`${error.code}：${error.message}`);
  }
  const token = str(asRecord(body).token);
  if (!token) throw new Error('访客身份响应缺少 token');
  storageSet(TOKEN_KEY, token);
  return token;
}

/** 优先复用缓存 token，缺失时再登录访客身份。 */
export async function ensureGuestToken(
  fetchImpl: typeof fetch,
  displayName = '学习者'
): Promise<string> {
  const cached = readCachedToken();
  if (cached) return cached;
  return createGuestToken(fetchImpl, displayName);
}
