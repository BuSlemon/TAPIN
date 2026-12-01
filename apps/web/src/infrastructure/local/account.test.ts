/* 本地账号服务：昵称单一来源、身份标识持久化、登录显式不可用。 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSettings, StorageService } from '../../application/contracts/storage';
import { ACCOUNT_NAME_MAX } from '@tapin/core/account';
import { fail, ok } from '../../shared/api';
import { createLocalAuthService } from './account';

const IDENTITY_KEY = 'tapin.account.v1';

class MemoryStorage {
  private map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

class BrokenStorage extends MemoryStorage {
  override getItem(): string | null {
    throw new Error('storage denied');
  }

  override setItem(): void {
    throw new Error('storage denied');
  }
}

function makeSettings(name: string): AppSettings {
  return {
    dailyNew: 10,
    dailyReview: 5,
    order: 'sequential',
    extraStageEnabled: true,
    animation: 'full',
    backgroundFx: true,
    fontScale: 1,
    profile: { name },
    questionRatio: {},
    sfx: { enabled: true, volume: 0.8, combo: true, result: true, haptic: false },
    speech: { accent: 'us', rate: 0.92 },
    notif: {
      enabled: false,
      intervalMin: 30,
      startHour: 9,
      endHour: 22,
      dnd: false,
      pausedToday: false,
      pausedUntil: 0,
      consecutiveIgnore: 0,
      lastPushAt: 0,
      nextAt: 0
    },
    ai: { endpoint: '', enabled: false, provider: 'none', model: '' }
  };
}

function fakeStorage(initialName = '小林') {
  let current = makeSettings(initialName);
  const settings = vi.fn(async () => ok('storage', current));
  const patchSettings = vi.fn(async (patch: Partial<AppSettings>) => {
    current = {
      ...current,
      ...patch,
      profile: { ...current.profile, ...(patch.profile ?? {}) }
    };
    return ok('storage', current);
  });
  const service = { settings, patchSettings } as unknown as StorageService;
  return { service, settings, patchSettings, current: () => current };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createLocalAuthService', () => {
  it('昵称读取 settings，身份标识稳定持久化', async () => {
    const storage = fakeStorage('小林');
    const auth = createLocalAuthService(storage.service);

    const first = await auth.profile();
    expect(first.success).toBe(true);
    if (!first.success) return;
    expect(first.data.displayName).toBe('小林');
    expect(first.data.mode).toBe('local');

    const second = await auth.profile();
    expect(second.success).toBe(true);
    if (!second.success) return;
    expect(second.data.id).toBe(first.data.id);
    expect(second.data.createdAt).toBe(first.data.createdAt);

    const raw = JSON.parse(localStorage.getItem(IDENTITY_KEY) ?? '{}');
    expect(raw.id).toBe(first.data.id);
    expect(raw.displayName).toBeUndefined();
  });

  it('忽略旧版存储中的 displayName，避免双昵称来源', async () => {
    localStorage.setItem(
      IDENTITY_KEY,
      JSON.stringify({ id: 'legacy-id', displayName: '旧昵称', createdAt: 123 })
    );
    const auth = createLocalAuthService(fakeStorage('新昵称').service);

    const result = await auth.profile();
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.id).toBe('legacy-id');
    expect(result.data.createdAt).toBe(123);
    expect(result.data.displayName).toBe('新昵称');
  });

  it('身份标识损坏时回退新标识并标记 health 降级', async () => {
    localStorage.setItem(IDENTITY_KEY, '{broken');
    const auth = createLocalAuthService(fakeStorage('小林').service);

    const profile = await auth.profile();
    expect(profile.success).toBe(true);

    const health = await auth.health();
    expect(health.success).toBe(true);
    if (!health.success) return;
    expect(health.data.state).toBe('degraded');
    expect(health.data.detail).toContain('异常');
  });

  it('localStorage 不可用时档案仍可读，health 明确降级', async () => {
    vi.stubGlobal('localStorage', new BrokenStorage());
    const auth = createLocalAuthService(fakeStorage('小林').service);

    const profile = await auth.profile();
    expect(profile.success).toBe(true);
    if (!profile.success) return;
    expect(profile.data.displayName).toBe('小林');

    const health = await auth.health();
    expect(health.success).toBe(true);
    if (!health.success) return;
    expect(health.data.state).toBe('degraded');
    expect(String(health.data.metrics?.storageIssue)).toContain('storage denied');
  });

  it('改名写入 settings 并沿用同一身份', async () => {
    const storage = fakeStorage('小林');
    const auth = createLocalAuthService(storage.service);
    const before = await auth.profile();

    const result = await auth.rename('  新名字  ');
    expect(result.success).toBe(true);
    expect(storage.patchSettings).toHaveBeenCalledWith({ profile: { name: '新名字' } });
    expect(storage.current().profile.name).toBe('新名字');
    if (!result.success || !before.success) return;
    expect(result.data.displayName).toBe('新名字');
    expect(result.data.id).toBe(before.data.id);
  });

  it('拒绝空昵称与超长昵称，不写数据库', async () => {
    const storage = fakeStorage('小林');
    const auth = createLocalAuthService(storage.service);

    const empty = await auth.rename('   ');
    expect(empty.success).toBe(false);
    if (!empty.success) expect(empty.error.code).toBe('INVALID_DISPLAY_NAME');

    const long = await auth.rename('a'.repeat(ACCOUNT_NAME_MAX + 1));
    expect(long.success).toBe(false);
    if (!long.success) expect(long.error.code).toBe('INVALID_DISPLAY_NAME');

    expect(storage.patchSettings).not.toHaveBeenCalled();
  });

  it('设置写入失败时如实返回错误', async () => {
    const storage = {
      settings: vi.fn(async () => fail('storage', 'DB_CLOSED', '数据库不可用')),
      patchSettings: vi.fn(async () => fail('storage', 'DB_CLOSED', '数据库不可用'))
    } as unknown as StorageService;
    const auth = createLocalAuthService(storage);

    const profile = await auth.profile();
    expect(profile.success).toBe(false);
    if (!profile.success) expect(profile.error.code).toBe('DB_CLOSED');

    const rename = await auth.rename('新名字');
    expect(rename.success).toBe(false);
    if (!rename.success) expect(rename.error.code).toBe('DB_CLOSED');

    const health = await auth.health();
    expect(health.success).toBe(true);
    if (!health.success) return;
    expect(health.data.state).toBe('degraded');
  });

  it('登录在本地模式显式返回 LOCAL_ONLY', async () => {
    const auth = createLocalAuthService(fakeStorage().service);

    const empty = await auth.signIn({ account: '  ', secret: '' });
    expect(empty.success).toBe(false);
    if (!empty.success) expect(empty.error.code).toBe('INVALID_CREDENTIALS');

    const local = await auth.signIn({ account: 'user', secret: 'secret' });
    expect(local.success).toBe(false);
    if (!local.success) {
      expect(local.error.code).toBe('LOCAL_ONLY');
      expect(local.error.details).toEqual({ mode: 'local' });
    }

    const out = await auth.signOut();
    expect(out.success).toBe(true);
    if (out.success) expect(out.data).toEqual({ signedOut: true });
  });
});
