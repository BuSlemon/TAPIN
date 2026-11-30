/* 学习 / 复习 / 自定义日程提醒契约（P-12 扩展）。
 * 时间计算、去重与生命周期属于共享业务层；
 * Web 与 Android 各自实现系统调度，不共用同一套底层通知实现。
 */

import type { ApiResponse } from '../../shared/api';

export type ReminderKind = 'study' | 'review' | 'custom';
export type ReminderRepeat = 'daily' | 'weekly' | 'once';
export type ReminderStatus = 'scheduled' | 'paused';
export type ReminderPlatform = 'web' | 'android';

/** 单个日程的完整状态；notificationId 为原生系统通知 / 闹钟的稳定 id。 */
export interface ReminderRule {
  scheduleId: string;
  notificationId: number;
  notificationType: ReminderKind;
  label: string;
  enabled: boolean;
  hour: number;
  minute: number;
  repeat: ReminderRepeat;
  /** 仅 weekly：0=周日 … 6=周六。 */
  weekdays: number[];
  /** 仅 once：YYYY-MM-DD。 */
  date?: string;
  /** 提前提醒分钟数，0 表示准点。 */
  advanceMin: number;
  route: string;
  platform: ReminderPlatform;
  status: ReminderStatus;
  lastTriggeredAt: number;
  updatedAt: number;
}

export interface ReminderInput {
  scheduleId?: string;
  notificationType: ReminderKind;
  label: string;
  hour: number;
  minute: number;
  repeat: ReminderRepeat;
  weekdays?: number[];
  date?: string;
  advanceMin?: number;
  route?: string;
  enabled?: boolean;
}

export interface ReminderNextItem {
  scheduleId: string;
  label: string;
  triggerTime: number;
  route: string;
}

export interface ReminderView {
  rules: ReminderRule[];
  next: ReminderNextItem | null;
  platform: ReminderPlatform;
  /** 平台是否能在应用退出后继续触发（Android 为 true，浏览器为 false）。 */
  background: boolean;
  /** Android 精确闹钟权限；Web 恒为 false。 */
  exactAlarm: boolean;
  note: string;
}

export interface ReminderFired {
  scheduleId: string;
  notificationId: number;
  title: string;
  body: string;
  route: string;
  triggerTime: number;
}

export interface ReminderTickResult {
  view: ReminderView;
  /** 需要由当前平台立即投递的到期提醒；Android 由原生自行触发，此数组为空。 */
  due: ReminderFired[];
}

export interface ReminderService {
  readonly name: 'reminder';
  view(): Promise<ApiResponse<ReminderView>>;
  save(input: ReminderInput): Promise<ApiResponse<ReminderView>>;
  remove(scheduleId: string): Promise<ApiResponse<ReminderView>>;
  /** 重新计算并全量下发到平台调度器。 */
  sync(): Promise<ApiResponse<ReminderView>>;
  /** 应用存活期间的到期检查；返回需要立即投递的提醒并推进生命周期。 */
  tick(now?: number): Promise<ApiResponse<ReminderTickResult>>;
}
