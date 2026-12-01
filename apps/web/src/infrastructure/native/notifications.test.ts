/* 原生通知桥在浏览器环境必须完全空操作，不能因缺少 Capacitor 抛错或改状态。 */

import { describe, expect, it } from 'vitest';
import type { Services } from '../../application/contracts';
import { consumeNativeReplies, refillNativeQueue, startNativeNotifications } from './notifications';

function stubServices(): Services {
  return {
    notification: {
      applyNativeReply: async () => {
        throw new Error('浏览器环境不应调用原生合并');
      }
    }
  } as unknown as Services;
}

describe('通知桥（非原生环境）', () => {
  it('合并没有回复返回 0 且不调用合并实现', async () => {
    await expect(consumeNativeReplies(stubServices())).resolves.toBe(0);
  });

  it('补充队列安全跳过', async () => {
    await expect(refillNativeQueue(stubServices(), true)).resolves.toBeUndefined();
  });

  it('启动桥接不抛错', () => {
    expect(() => startNativeNotifications(stubServices())).not.toThrow();
  });
});
