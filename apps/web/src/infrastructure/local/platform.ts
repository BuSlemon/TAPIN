/* 平台服务本地适配器：浏览器只用真实 Notification API + Service Worker；
 * 原生壳改用 Capacitor 通知桥与系统通知队列，能力展示必须与真实投递链路一致。
 * 权限未授予或环境不支持时明确失败，不做页内伪通知。
 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type {
  NotificationCapability,
  NotificationDelivery,
  NotificationPayload,
  NotificationPermissionState,
  PlatformService,
  ScheduledNotification,
  ScheduleSyncResult
} from '../../application/contracts/platform';
import type { ServiceHealth } from '../../application/contracts/health';
import { errorMessage } from './guard';
import { isNative } from '../native/shell';
import { getNativePlugin, type NativeNotificationStatus } from '../native/notifications';

const MODULE = 'platform';

interface ExtraNotificationOptions extends NotificationOptions {
  actions?: Array<{ action: string; title: string }>;
}

function supported(): boolean {
  return typeof window !== 'undefined' && typeof window.Notification !== 'undefined';
}

function permissionState(): NotificationPermissionState {
  if (!supported()) return 'unsupported';
  const state = window.Notification.permission;
  if (state === 'granted' || state === 'denied' || state === 'default') return state;
  return 'default';
}

function workerContainer(): ServiceWorkerContainer | null {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker;
}

async function activeWorker(): Promise<ServiceWorkerRegistration | null> {
  const container = workerContainer();
  if (!container || typeof container.getRegistration !== 'function') return null;
  try {
    const registration = await container.getRegistration();
    return registration && registration.active ? registration : null;
  } catch {
    return null;
  }
}

async function capability(): Promise<NotificationCapability> {
  if (isNative()) return nativeCapability();
  const state = permissionState();
  const registration = await activeWorker();
  const hasWorker = registration !== null;
  let reason = '';
  if (state === 'unsupported') {
    reason = '当前环境没有 Notification API，无法产生系统通知';
  } else if (state === 'denied') {
    reason = '用户已拒绝通知权限，需要在浏览器设置中恢复';
  } else if (state === 'default') {
    reason = '尚未请求通知权限，请在通知中心开启';
  } else {
    reason = hasWorker
      ? '系统通知可用；页面关闭后不会继续定时，这是浏览器限制'
      : '系统通知可用；Service Worker 未启用，后台限制相同';
  }
  return {
    supported: state !== 'unsupported',
    permission: state,
    serviceWorker: hasWorker,
    background: false,
    exactAlarm: false,
    reason
  };
}

/** 原生壳的真实能力：后台由系统通知队列保证，页面文案不得再显示浏览器限制。 */
async function nativeCapability(): Promise<NotificationCapability> {
  let native: NativeNotificationStatus | null = null;
  try {
    native = await getNativePlugin().status();
  } catch {
    native = null;
  }
  if (!native) {
    return {
      supported: true,
      permission: 'default',
      serviceWorker: false,
      background: true,
      exactAlarm: false,
      reason: '原生通知桥暂不可用，请稍后重试'
    };
  }
  const permission: NotificationPermissionState =
    native.permission === 'unsupported' ? 'unsupported' : native.permission;
  let reason = '尚未授予通知权限，请在通知中心开启';
  if (permission === 'granted') {
    reason = native.pausedToday
      ? '通知已暂停至今日结束，恢复后由系统继续推送'
      : 'Android 系统通知与日程闹钟均可用；退出应用后仍会按日程触发';
  } else if (permission === 'denied') {
    reason = '系统通知已关闭，请在系统设置中重新允许';
  }
  return {
    supported: true,
    permission,
    serviceWorker: false,
    background: native.background,
    exactAlarm: native.exactAlarm === true,
    reason
  };
}

export function createLocalPlatformService(): PlatformService {
  return {
    name: 'platform',

    async capability(): Promise<ApiResponse<NotificationCapability>> {
      return ok(MODULE, await capability());
    },

    async requestPermission(): Promise<ApiResponse<NotificationCapability>> {
      if (isNative()) {
        try {
          await getNativePlugin().requestPermission();
        } catch (err) {
          return fail(MODULE, 'NOTIFICATION_REQUEST_FAILED', errorMessage(err), await capability());
        }
        return ok(MODULE, await capability());
      }
      if (!supported()) {
        return fail(MODULE, 'NOTIFICATION_UNSUPPORTED', '当前环境不支持系统通知', await capability());
      }
      try {
        await window.Notification.requestPermission();
        return ok(MODULE, await capability());
      } catch (err) {
        return fail(MODULE, 'NOTIFICATION_REQUEST_FAILED', errorMessage(err));
      }
    },

    async notify(payload: NotificationPayload): Promise<ApiResponse<NotificationDelivery>> {
      if (isNative()) {
        try {
          /* 直发任意内容：不再依赖微学习队列是否还有任务。 */
          const { shown } = await getNativePlugin().showNow({
            title: payload.title,
            body: payload.body,
            notificationId: payload.notificationId,
            route: payload.url ? payload.url.replace(/^\.\/?/, '#') : undefined
          });
          if (!shown) {
            return fail(MODULE, 'NOTIFICATION_FAILED', '系统通知未发出，请检查通知权限', await capability());
          }
          return ok<NotificationDelivery>(MODULE, { shown: true, via: 'notification' });
        } catch (err) {
          return fail(MODULE, 'NOTIFICATION_FAILED', errorMessage(err), await capability());
        }
      }
      if (!supported()) {
        return fail(MODULE, 'NOTIFICATION_UNSUPPORTED', '当前环境不支持系统通知');
      }
      if (permissionState() !== 'granted') {
        return fail(MODULE, 'NOTIFICATION_PERMISSION_DENIED', '通知权限尚未授予', await capability());
      }

      const options: ExtraNotificationOptions = {
        body: payload.body,
        tag: payload.tag,
        silent: payload.silent === true,
        data: { url: payload.url || './#/notifications' },
        actions: payload.actions
      };

      const registration = await activeWorker();
      if (registration) {
        try {
          await registration.showNotification(payload.title, options);
          return ok<NotificationDelivery>(MODULE, { shown: true, via: 'service-worker' });
        } catch {
          /* Service Worker 投递失败时退回页面通知，不把失败伪装成成功。 */
        }
      }

      try {
        new window.Notification(payload.title, options);
        return ok<NotificationDelivery>(MODULE, { shown: true, via: 'notification' });
      } catch (err) {
        return fail(MODULE, 'NOTIFICATION_FAILED', errorMessage(err));
      }
    },

    async syncSchedules(items: ScheduledNotification[]): Promise<ApiResponse<ScheduleSyncResult>> {
      if (isNative()) {
        try {
          const result = await getNativePlugin().syncSchedules({ items });
          return ok<ScheduleSyncResult>(MODULE, {
            platform: 'android',
            synced: result.synced,
            exactAlarm: result.exactAlarm,
            note: result.exactAlarm
              ? '已注册 Android 精确闹钟，退出应用后仍会按日程触发'
              : '已注册 Android 系统闹钟（非精确模式，可能延迟几分钟）'
          });
        } catch (err) {
          return fail(MODULE, 'SCHEDULE_SYNC_FAILED', errorMessage(err));
        }
      }
      if (!items.length) {
        return ok<ScheduleSyncResult>(MODULE, {
          platform: 'web',
          synced: 0,
          exactAlarm: false,
          note: '暂无启用的日程提醒'
        });
      }
      return ok<ScheduleSyncResult>(MODULE, {
        platform: 'web',
        synced: items.length,
        exactAlarm: false,
        note: 'Web 端日程提醒仅在页面存活期间触发；关闭浏览器后的推送需要 Service Worker + Web Push 与服务器调度，当前仓库没有推送服务端'
      });
    },

    async health(): Promise<ApiResponse<ServiceHealth>> {
      if (isNative()) {
        const nativeFacts = await capability();
        const nativeHealthy = nativeFacts.permission === 'granted';
        return ok<ServiceHealth>(MODULE, {
          service: MODULE,
          state:
            nativeFacts.permission === 'unsupported'
              ? 'unavailable'
              : nativeHealthy
                ? 'ok'
                : 'degraded',
          mode: 'local',
          detail: nativeFacts.reason,
          checkedAt: new Date().toISOString(),
          metrics: {
            permission: nativeFacts.permission,
            serviceWorker: false,
            background: nativeFacts.background
          }
        });
      }
      const state = permissionState();
      const facts = await capability();
      const checkedAt = new Date().toISOString();
      const healthy = state === 'granted';
      return ok<ServiceHealth>(MODULE, {
        service: MODULE,
        state: state === 'unsupported' ? 'unavailable' : healthy ? 'ok' : 'degraded',
        mode: 'local',
        detail: facts.reason,
        checkedAt,
        metrics: {
          permission: state,
          serviceWorker: facts.serviceWorker,
          background: false
        }
      });
    }
  };
}
