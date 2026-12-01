/* 原生通知桥：仅在 Capacitor 壳内生效；浏览器中所有函数安全跳过。
 * 职责：
 * 1. 把 Web 生成的通知任务队列下发给原生；
 * 2. 应用回到前台时取走原生作答回复，幂等合并进本地统计与事件；
 * 3. 提供原生通知状态给平台能力展示。
 */

import { registerPlugin } from '@capacitor/core';
import type { Services } from '../../application/contracts';
import type { ScheduledNotification } from '../../application/contracts/platform';
import type {
  NotificationNativePolicy,
  NotificationNativeReply,
  NotificationQueueTask
} from '../../application/contracts/notification';
import { isNative, onNativeResume } from './shell';

export interface NativeNotificationStatus {
  background: boolean;
  permission: 'granted' | 'denied' | 'default' | 'unsupported';
  exactAlarm: boolean;
  pausedToday: boolean;
  queued: number;
  queuedWordIds?: string[];
  /** 队列尾部任务计划时间；用于把补充任务续排到其后。 */
  lastScheduledAt?: number;
  /** 队列首条任务的计划时间；用于显示真实的「下次推送」。 */
  nextScheduledAt?: number;
}

interface TapinNotificationsPlugin {
  syncQueue(options: {
    tasks: NotificationQueueTask[];
    settings: NotificationNativePolicy;
  }): Promise<{ queued: number }>;
  status(): Promise<NativeNotificationStatus>;
  getReplies(): Promise<{ replies: NotificationNativeReply[] }>;
  ackReplies(options: { taskIds: string[] }): Promise<{ acked: number }>;
  showNextNow(): Promise<{ shown: boolean }>;
  /** 覆盖安装/系统清理会撤销闹钟：前台恢复时确保下一次提醒已重新排程。 */
  ensureScheduled(): Promise<NativeNotificationStatus>;
  /** 直发任意内容的系统通知（不依赖微学习队列）。 */
  showNow(options: {
    title: string;
    body: string;
    notificationId?: number;
    route?: string;
  }): Promise<{ shown: boolean }>;
  /** 全量镜像日程提醒到原生闹钟：先清除后注册。 */
  syncSchedules(options: {
    items: ScheduledNotification[];
  }): Promise<{ synced: number; exactAlarm: boolean }>;
  clearSchedules(): Promise<{ cleared: number }>;
  /** 读取并清除通知点击携带的启动路由。 */
  consumeLaunchRoute(): Promise<{ route: string }>;
  pauseToday(): Promise<{ paused: boolean }>;
  resumeToday(): Promise<NativeNotificationStatus>;
  requestPermission(): Promise<NativeNotificationStatus>;
}

const PLUGIN_NAME = 'TapinNotifications';
/** 队列低于目标深度三分之一时补足，避免每次回到前台都重复下发。 */
const REFILL_FLOOR = 4;
/** 队列目标深度下限：即便间隔很长也保证有足够余量。 */
const QUEUE_MIN = 20;
/** 队列目标深度上限，与 Web 生成端一致。 */
const QUEUE_MAX = 96;
/** 预排天数：两天内无需打开 App 也能持续提醒。 */
const QUEUE_DAYS = 2;

/** 按通知策略估算队列目标深度（活跃时段 ÷ 间隔 × 预排天数）。 */
function queueTarget(policy: NotificationNativePolicy): number {
  const start = Math.max(0, Math.min(23, policy.startHour));
  const end = Math.max(start + 1, Math.min(24, policy.endHour));
  const activeMinutes = (end - start) * 60;
  const perDay = Math.ceil(activeMinutes / Math.max(5, policy.intervalMin));
  return Math.max(QUEUE_MIN, Math.min(QUEUE_MAX, perDay * QUEUE_DAYS));
}

let plugin: TapinNotificationsPlugin | null = null;
let started = false;

export function getNativePlugin(): TapinNotificationsPlugin {
  if (!plugin) plugin = registerPlugin<TapinNotificationsPlugin>(PLUGIN_NAME);
  return plugin;
}

/** 原生壳启动：首次合并回复并补充队列，之后每次回到前台重复该流程。 */
export function startNativeNotifications(services: Services): void {
  if (!isNative() || started) return;
  started = true;
  const run = async (): Promise<void> => {
    // 两个步骤各自隔离：回复合并失败不得阻断队列补充，反之亦然。
    try {
      await consumeNativeReplies(services);
    } catch {
      /* 桥接失败不阻断页面使用；下次前台会重试 */
    }
    try {
      await refillNativeQueue(services);
    } catch {
      /* 队列补充失败同样保留重试机会 */
    }
    try {
      /* 回到前台时对齐日程闹钟：修复时区/时间变化、系统清理后的遗漏。 */
      await services.reminder.sync();
    } catch {
      /* 日程同步失败不阻断通知队列 */
    }
  };
  onNativeResume(() => {
    void run();
  });
  void run();
}

/** 读取并清除原生通知点击携带的启动路由；浏览器返回空串。 */
export async function consumeNativeLaunchRoute(): Promise<string> {
  if (!isNative()) return '';
  try {
    const { route } = await getNativePlugin().consumeLaunchRoute();
    return typeof route === 'string' ? route : '';
  } catch {
    return '';
  }
}

/** 合并原生回复；成功（含此前已合并）的 taskId 会被确认，避免重复读取。 */
export async function consumeNativeReplies(services: Services): Promise<number> {
  if (!isNative()) return 0;
  const apply = services.notification.applyNativeReply;
  if (!apply) return 0;
  const { replies } = await getNativePlugin().getReplies();
  if (!replies.length) return 0;
  const handled: string[] = [];
  for (const reply of replies) {
    const result = await apply(reply);
    if (result.success) handled.push(reply.taskId);
  }
  if (handled.length) {
    await getNativePlugin().ackReplies({ taskIds: handled });
  }
  return handled.length;
}

/** 补充原生通知队列；force 用于设置变更后立即重排。 */
export async function refillNativeQueue(
  services: { notification: Services['notification'] },
  force = false
): Promise<void> {
  if (!isNative()) return;
  const plugin = getNativePlugin();
  const status = await plugin.status();

  const policyResponse = await services.notification.nativePolicy?.();
  if (!policyResponse?.success) return;
  const policy = policyResponse.data;
  if (!policy.enabled) {
    await plugin.syncQueue({ tasks: [], settings: policy });
    return;
  }

  const target = queueTarget(policy);
  if (!force && status.queued >= Math.max(REFILL_FLOOR, Math.ceil(target / 3))) {
    // 队列充足时不必重新下发任务，但必须确保系统闹钟存在：
    // 覆盖安装、强制停止或系统清理都会撤销已注册闹钟，否则队列再满也不会触发。
    await plugin.ensureScheduled();
    return;
  }

  const build = services.notification.buildNativeQueue;
  if (!build) return;
  const count = Math.max(1, target - status.queued);
  const tasksResponse = await build(count, status.queuedWordIds ?? [], status.lastScheduledAt ?? 0);
  if (!tasksResponse.success || !tasksResponse.data.length) return;
  await plugin.syncQueue({ tasks: tasksResponse.data, settings: policy });
}
