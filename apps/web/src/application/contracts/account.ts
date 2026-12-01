/* 账号与同步契约。
 * 现阶段只提供本地档案；登录与云同步必须显式返回 LOCAL_ONLY，
 * 不允许用假登录、假同步冒充可用能力。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export interface AccountProfile {
  id: string;
  displayName: string;
  mode: 'local';
  createdAt: number;
}

export interface SignInRequest {
  account: string;
  secret: string;
}

export interface AuthService {
  readonly name: 'auth';
  profile(): Promise<ApiResponse<AccountProfile>>;
  rename(displayName: string): Promise<ApiResponse<AccountProfile>>;
  signIn(request: SignInRequest): Promise<ApiResponse<never>>;
  signOut(): Promise<ApiResponse<{ signedOut: true }>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}

export interface SyncStatus {
  configured: boolean;
  pendingWrites: number;
  lastSyncAt: number | null;
  reason: string;
}

export interface SyncService {
  readonly name: 'sync';
  status(): Promise<ApiResponse<SyncStatus>>;
  push(): Promise<ApiResponse<never>>;
  pull(): Promise<ApiResponse<never>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
