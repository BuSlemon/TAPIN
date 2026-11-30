/* 账号服务本地实现：只维护本地身份标识，昵称以 settings.profile.name 为唯一来源。
 * 登录能力在本地模式下显式不可用（LOCAL_ONLY），不允许伪登录。
 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type {
  AccountProfile,
  AuthService,
  SignInRequest
} from '../../application/contracts/account';
import type { StorageService } from '../../application/contracts/storage';
import type { ServiceHealth } from '../../application/contracts/health';
import {
  DEFAULT_DISPLAY_NAME,
  normalizeDisplayName
} from '@tapin/core/account';
import { errorMessage } from './guard';
import { createLocalStorageService } from './storage';

const MODULE = 'auth';
const IDENTITY_KEY = 'tapin.account.v1';

interface LocalIdentity {
  id: string;
  createdAt: number;
}

export function createLocalAuthService(
  storage: StorageService = createLocalStorageService()
): AuthService {
  let storageIssue: string | null = null;

  function writeIdentity(identity: LocalIdentity): void {
    try {
      localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
    } catch (err) {
      storageIssue = errorMessage(err);
    }
  }

  function readIdentity(): LocalIdentity {
    try {
      const raw = localStorage.getItem(IDENTITY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalIdentity>;
        if (
          typeof parsed.id === 'string' &&
          parsed.id &&
          typeof parsed.createdAt === 'number'
        ) {
          return { id: parsed.id, createdAt: parsed.createdAt };
        }
      }
    } catch (err) {
      storageIssue = errorMessage(err);
    }
    const created: LocalIdentity = {
      id: 'local-' + Date.now().toString(36),
      createdAt: Date.now()
    };
    writeIdentity(created);
    return created;
  }

  async function currentName(): Promise<{ name: string; issue: string | null }> {
    const result = await storage.settings();
    if (!result.success) {
      return {
        name: DEFAULT_DISPLAY_NAME,
        issue: `${result.error.code}：${result.error.message}`
      };
    }
    return {
      name: result.data.profile.name || DEFAULT_DISPLAY_NAME,
      issue: null
    };
  }

  return {
    name: 'auth',

    async profile(): Promise<ApiResponse<AccountProfile>> {
      const settings = await storage.settings();
      if (!settings.success) {
        return fail(MODULE, settings.error.code, settings.error.message, settings.error.details);
      }
      const identity = readIdentity();
      return ok<AccountProfile>(MODULE, {
        id: identity.id,
        displayName: settings.data.profile.name || DEFAULT_DISPLAY_NAME,
        mode: 'local',
        createdAt: identity.createdAt
      });
    },

    async rename(displayName: string): Promise<ApiResponse<AccountProfile>> {
      const check = normalizeDisplayName(displayName);
      if (!check.ok) {
        return fail(MODULE, check.code, check.message);
      }
      const result = await storage.patchSettings({ profile: { name: check.name } });
      if (!result.success) {
        return fail(MODULE, result.error.code, result.error.message, result.error.details);
      }
      const identity = readIdentity();
      return ok<AccountProfile>(MODULE, {
        id: identity.id,
        displayName: result.data.profile.name || DEFAULT_DISPLAY_NAME,
        mode: 'local',
        createdAt: identity.createdAt
      });
    },

    signIn(request: SignInRequest): Promise<ApiResponse<never>> {
      if (!request.account.trim() || !request.secret) {
        return Promise.resolve(fail(MODULE, 'INVALID_CREDENTIALS', '请输入账号与密码'));
      }
      return Promise.resolve(
        fail(MODULE, 'LOCAL_ONLY', '当前为本地模式，账号登录尚未启用', { mode: 'local' })
      );
    },

    signOut(): Promise<ApiResponse<{ signedOut: true }>> {
      return Promise.resolve(ok(MODULE, { signedOut: true }));
    },

    async health(): Promise<ApiResponse<ServiceHealth>> {
      const identity = readIdentity();
      const { name, issue } = await currentName();
      const issues = [storageIssue, issue].filter((item): item is string => Boolean(item));
      return ok<ServiceHealth>(MODULE, {
        service: MODULE,
        state: issues.length ? 'degraded' : 'ok',
        mode: 'local',
        detail: issues.length
          ? `本地档案可用，但存在异常：${issues.join('；')}`
          : `本地档案：${name}（${identity.id}）；未接入账号体系`,
        checkedAt: new Date().toISOString(),
        metrics: { mode: 'local', displayName: name, storageIssue: storageIssue ?? null }
      });
    }
  };
}
