/* 本地同步服务：未配置端点时必须如实报告，不伪造同步成功。 */

import { describe, expect, it } from 'vitest';
import { createLocalSyncService } from './sync';

const REASON = '未配置同步端点；本地数据暂不离开本设备';

describe('createLocalSyncService', () => {
  it('status 报告未配置与零待同步写入', async () => {
    const sync = createLocalSyncService();
    const result = await sync.status();

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      configured: false,
      pendingWrites: 0,
      lastSyncAt: null,
      reason: REASON
    });
  });

  it('push / pull 返回 SYNC_NOT_CONFIGURED', async () => {
    const sync = createLocalSyncService();

    const push = await sync.push();
    expect(push.success).toBe(false);
    if (!push.success) {
      expect(push.error.code).toBe('SYNC_NOT_CONFIGURED');
      expect(push.error.details).toEqual({ configured: false });
    }

    const pull = await sync.pull();
    expect(pull.success).toBe(false);
    if (!pull.success) expect(pull.error.message).toBe(REASON);
  });

  it('health 标记 unavailable 且不声称远端模式', async () => {
    const sync = createLocalSyncService();
    const health = await sync.health();

    expect(health.success).toBe(true);
    if (!health.success) return;
    expect(health.data).toMatchObject({
      service: 'sync',
      state: 'unavailable',
      mode: 'local',
      detail: REASON,
      metrics: { configured: false, pendingWrites: 0 }
    });
  });
});
