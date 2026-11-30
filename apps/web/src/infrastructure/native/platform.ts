/* 原生平台能力：即时通知由 NotificationManager 直发，
 * 日程提醒由 AlarmManager 闹钟承接，页面关闭或退出编辑后仍可触发。 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type {
  NotificationCapability,
  NotificationDelivery,
  NotificationPayload,
  PlatformService,
  ScheduledNotification,
  ScheduleSyncResult
} from '../../application/contracts/platform';
import type { ServiceHealth } from '../../application/contracts/health';
import { getNativePlugin, type NativeNotificationStatus } from './notifications';

function capabilityOf(status: NativeNotificationStatus): NotificationCapability {
  const granted = status.permission === 'granted';
  return {
    supported: true,
    permission: status.permission,
    serviceWorker: false,
    background: status.background === true,
    exactAlarm: status.exactAlarm === true,
    reason: granted
      ? status.exactAlarm
        ? `原生通知已授权；精确日程闹钟可用，应用退出后仍会触发（队列剩余 ${status.queued} 条）`
        : `原生通知已授权；精确闹钟权限未开启，日程会以系统允许的精度触发（队列剩余 ${status.queued} 条）`
      : '需要通知权限才能提醒；请在系统设置中授予后重试'
  };
}

export function createNativePlatformService(): PlatformService {
  return {
    name: 'platform',

    async capability(): Promise<ApiResponse<NotificationCapability>> {
      try {
        return ok('platform', capabilityOf(await getNativePlugin().status()));
      } catch (err) {
        return fail('platform', 'PLATFORM_NATIVE_UNAVAILABLE', `原生通知不可用：${err instanceof Error ? err.message : String(err)}`);
      }
    },

    async requestPermission(): Promise<ApiResponse<NotificationCapability>> {
      try {
        return ok('platform', capabilityOf(await getNativePlugin().requestPermission()));
      } catch (err) {
        return fail('platform', 'PLATFORM_PERMISSION_FAILED', `通知授权失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },

    async notify(payload: NotificationPayload): Promise<ApiResponse<NotificationDelivery>> {
      try {
        const plugin = getNativePlugin();
        const status = await plugin.status();
        if (status.permission !== 'granted') {
          return fail('platform', 'NOTIFICATION_PERMISSION_REQUIRED', '尚未获得通知权限，请先在设置中授权');
        }
        const result = await plugin.showNow({
          title: payload.title,
          body: payload.body,
          notificationId: payload.notificationId,
          route: payload.url ? payload.url.replace(/^\.\/?/, '#') : undefined
        });
        if (!result.shown) {
          return fail('platform', 'NOTIFICATION_NOT_SHOWN', '系统未允许展示通知，请检查通知权限与勿扰模式');
        }
        return ok('platform', { shown: true, via: 'notification' });
      } catch (err) {
        return fail('platform', 'PLATFORM_NOTIFY_FAILED', `通知发送失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },

    async syncSchedules(items: ScheduledNotification[]): Promise<ApiResponse<ScheduleSyncResult>> {
      try {
        const result = await getNativePlugin().syncSchedules({ items });
        return ok<ScheduleSyncResult>('platform', {
          platform: 'android',
          synced: result.synced,
          exactAlarm: result.exactAlarm,
          note: result.exactAlarm
            ? '已注册 Android 精确闹钟，退出应用后仍会按日程触发'
            : '已注册 Android 系统闹钟（非精确模式，可能延迟几分钟）'
        });
      } catch (err) {
        return fail('platform', 'SCHEDULE_SYNC_FAILED', `日程同步失败：${err instanceof Error ? err.message : String(err)}`);
      }
    },

    async health(): Promise<ApiResponse<ServiceHealth>> {
      const checkedAt = new Date().toISOString();
      try {
        const status = await getNativePlugin().status();
        return ok<ServiceHealth>('platform', {
          service: 'platform',
          state: status.permission === 'granted' ? 'ok' : 'degraded',
          mode: 'local',
          detail: status.permission === 'granted'
            ? `原生通知队列 ${status.queued} 条，日程闹钟由系统接管`
            : '通知权限未授予，原生提醒不会展示',
          checkedAt,
          metrics: {
            queued: status.queued,
            background: true,
            exactAlarm: status.exactAlarm,
            pausedToday: status.pausedToday
          }
        });
      } catch (err) {
        return ok<ServiceHealth>('platform', {
          service: 'platform',
          state: 'unavailable',
          mode: 'local',
          detail: `原生通知状态读取失败：${err instanceof Error ? err.message : String(err)}`,
          checkedAt,
          metrics: {}
        });
      }
    }
  };
}
