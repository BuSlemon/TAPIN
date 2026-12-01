/* 平台适配契约：通知能力、权限与本地推送。
 * 浏览器、PWA、未来原生壳各自实现同一契约；不支持的能力必须显式报告，不得伪装成功。
 */

import type { ApiResponse } from '../../shared/api';
import type { ServiceHealth } from './health';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotificationCapability {
  supported: boolean;
  permission: NotificationPermissionState;
  serviceWorker: boolean;
  /** 浏览器无法在页面关闭后保证分钟级定时；Android 原生闹钟为 true。 */
  background: boolean;
  /** Android 精确闹钟权限（SCHEDULE_EXACT_ALARM）；浏览器恒为 false。 */
  exactAlarm?: boolean;
  reason: string;
}

export interface NotificationPayload {
  title: string;
  body: string;
  tag?: string;
  /** 点击通知后切回的站内地址（HashRouter 路径）。 */
  url?: string;
  silent?: boolean;
  actions?: Array<{ action: string; title: string }>;
  /** 原生系统的通知 id：用于更新/覆盖同一条通知；Web 端忽略。 */
  notificationId?: number;
}

/** 下发给原生系统的日程提醒；Web 端仅用于展示，不依赖页面存活以外的调度。 */
export interface ScheduledNotification {
  scheduleId: string;
  notificationId: number;
  notificationType: string;
  title: string;
  body: string;
  /** 点击通知打开的路由，如 `#/study`、`#/review`。 */
  route: string;
  /** 下一次触发时间（毫秒时间戳）。 */
  triggerTime: number;
  repeat: 'daily' | 'weekly' | 'once';
  hour: number;
  minute: number;
  /** 仅 weekly：0=周日 … 6=周六。 */
  weekdays: number[];
  /** 提前提醒分钟数；原生端 daily/weekly 续排时按计划时间前移。 */
  advanceMin?: number;
}

export interface ScheduleSyncResult {
  platform: 'web' | 'android';
  synced: number;
  exactAlarm: boolean;
  note: string;
}

export interface NotificationDelivery {
  shown: boolean;
  via: 'notification' | 'service-worker' | 'none';
}

export interface PlatformService {
  readonly name: 'platform';
  capability(): Promise<ApiResponse<NotificationCapability>>;
  requestPermission(): Promise<ApiResponse<NotificationCapability>>;
  notify(payload: NotificationPayload): Promise<ApiResponse<NotificationDelivery>>;
  /** 全量镜像：原生端先清除再注册，保证删除/修改日程不会遗留旧闹钟。 */
  syncSchedules(items: ScheduledNotification[]): Promise<ApiResponse<ScheduleSyncResult>>;
  health(): Promise<ApiResponse<ServiceHealth>>;
}
