/* 同步服务本地实现：未配置同步端点时明确报告，不伪造同步成功。 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type { SyncService, SyncStatus } from '../../application/contracts/account';
import type { ServiceHealth } from '../../application/contracts/health';

const MODULE = 'sync';
const REASON = '未配置同步端点；本地数据暂不离开本设备';

export function createLocalSyncService(): SyncService {
  return {
    name: 'sync',

    status(): Promise<ApiResponse<SyncStatus>> {
      return Promise.resolve(ok<SyncStatus>(MODULE, {
        configured: false,
        pendingWrites: 0,
        lastSyncAt: null,
        reason: REASON
      }));
    },

    push(): Promise<ApiResponse<never>> {
      return Promise.resolve(fail(MODULE, 'SYNC_NOT_CONFIGURED', REASON, { configured: false }));
    },

    pull(): Promise<ApiResponse<never>> {
      return Promise.resolve(fail(MODULE, 'SYNC_NOT_CONFIGURED', REASON, { configured: false }));
    },

    health(): Promise<ApiResponse<ServiceHealth>> {
      return Promise.resolve(ok<ServiceHealth>(MODULE, {
        service: MODULE,
        state: 'unavailable',
        mode: 'local',
        detail: REASON,
        checkedAt: new Date().toISOString(),
        metrics: { configured: false, pendingWrites: 0 }
      }));
    }
  };
}
