/* 日程提醒本地适配器（共享业务层）。
 * 统一维护 study / review / custom 三类日程的：时间计算、启停、去重与生命周期；
 * 系统层调度交给平台适配层（Android 走原生闹钟，Web 只在前台存活期间触发）。
 */

import { fail, ok, type ApiResponse } from '../../shared/api';
import type { PlatformService } from '../../application/contracts/platform';
import type {
  ReminderFired,
  ReminderInput,
  ReminderRule,
  ReminderService,
  ReminderTickResult,
  ReminderView
} from '../../application/contracts/reminder';
import type { PlanService } from '../../application/contracts/plan';
import type { ReviewService } from '../../application/contracts/review';
import type { StorageService } from '../../application/contracts/storage';
import { isNative } from '../native/shell';
import { ensureLocalDatabase } from './db/ready';
import { getTapinDatabase } from './db/database';
import { getActiveLang, getPlan, getState, setState, STATE_KEYS } from './db/state-repository';
import { dueTriggerAt, nextTriggerAt, notificationIdOf } from './reminder-schedule';

const MODULE = 'reminder';
const WEEKDAYS = [1, 2, 3, 4, 5];
const CAPABILITY_TTL = 30_000;

const TITLE: Record<string, string> = {
  study: 'TAPIN · 学习计划提醒',
  review: 'TAPIN · 复习提醒',
  custom: 'TAPIN · 日程提醒'
};

interface ReminderDeps {
  platform: PlatformService;
  storage: StorageService;
  plan: PlanService;
  review: ReviewService;
}

function clampClock(hour: number, minute: number): { hour: number; minute: number } {
  return {
    hour: Math.max(0, Math.min(23, Math.floor(Number(hour) || 0))),
    minute: Math.max(0, Math.min(59, Math.floor(Number(minute) || 0)))
  };
}

function normalizeWeekdays(input: unknown, fallback: number[]): number[] {
  if (!Array.isArray(input)) return fallback;
  const list = input
    .map((day) => Math.floor(Number(day)))
    .filter((day) => Number.isFinite(day) && day >= 0 && day <= 6);
  return list.length ? Array.from(new Set(list)).sort() : fallback;
}

function sortRules(rules: ReminderRule[]): ReminderRule[] {
  const order: Record<string, number> = { study: 0, review: 1, custom: 2 };
  return [...rules].sort(
    (a, b) =>
      (order[a.notificationType] ?? 9) - (order[b.notificationType] ?? 9) ||
      a.hour - b.hour ||
      a.minute - b.minute
  );
}

export function createLocalReminderService(deps: ReminderDeps): ReminderService {
  let capabilityCache: { at: number; background: boolean; exactAlarm: boolean; note: string } | null =
    null;

  async function loadRules(): Promise<ReminderRule[]> {
    await ensureLocalDatabase();
    const db = getTapinDatabase();
    const stored = await getState<ReminderRule[]>(db, STATE_KEYS.reminders);
    if (Array.isArray(stored) && stored.length) {
      return stored.map((rule) => ({
        ...rule,
        notificationId: rule.notificationId || notificationIdOf(rule.scheduleId),
        lastTriggeredAt: Number(rule.lastTriggeredAt) || 0,
        updatedAt: Number(rule.updatedAt) || Date.now()
      }));
    }

    const plan = await getPlan(db, await getActiveLang(db));
    const weekdays = normalizeWeekdays(plan?.weekdays, WEEKDAYS);
    const now = Date.now();
    const defaults: ReminderRule[] = [
      {
        scheduleId: 'study-daily',
        notificationId: notificationIdOf('study-daily'),
        notificationType: 'study',
        label: '每日学习提醒',
        enabled: true,
        hour: 20,
        minute: 0,
        repeat: 'weekly',
        weekdays,
        advanceMin: 0,
        route: '/study',
        platform: 'web',
        status: 'scheduled',
        lastTriggeredAt: 0,
        updatedAt: now
      },
      {
        scheduleId: 'review-daily',
        notificationId: notificationIdOf('review-daily'),
        notificationType: 'review',
        label: '每日复习提醒',
        enabled: true,
        hour: 8,
        minute: 30,
        repeat: 'daily',
        weekdays: [],
        advanceMin: 0,
        route: '/review',
        platform: 'web',
        status: 'scheduled',
        lastTriggeredAt: 0,
        updatedAt: now
      }
    ];
    await setState(db, STATE_KEYS.reminders, defaults);
    return defaults;
  }

  async function saveRules(rules: ReminderRule[]): Promise<void> {
    const native = isNative();
    await setState(
      getTapinDatabase(),
      STATE_KEYS.reminders,
      rules.map((rule) => ({ ...rule, platform: native ? 'android' : 'web' }))
    );
  }

  async function capability(force = false): Promise<{
    background: boolean;
    exactAlarm: boolean;
    note: string;
  }> {
    const now = Date.now();
    if (!force && capabilityCache && now - capabilityCache.at < CAPABILITY_TTL) {
      return capabilityCache;
    }
    const response = await deps.platform.capability();
    const background = response.success ? response.data.background : false;
    const exactAlarm = response.success ? response.data.exactAlarm === true : false;
    const note = response.success ? response.data.reason : '通知能力读取失败';
    const value = { background, exactAlarm, note };
    capabilityCache = { at: now, ...value };
    return value;
  }

  async function composeBody(rule: ReminderRule, dynamic: boolean): Promise<string> {
    if (!dynamic) {
      if (rule.notificationType === 'study') return '点按直接开始今日学习';
      if (rule.notificationType === 'review') return '点按查看到期复习与复习安排';
      return `${rule.label} · 点按打开 TAPIN`;
    }

    const lang = await getActiveLang(getTapinDatabase());
    if (rule.notificationType === 'study') {
      const view = await deps.plan.view(lang);
      if (view.success) {
        const { today } = view.data;
        if (today.paused) return '今日学习已暂停 · 点按查看计划';
        const remain = Math.max(0, today.target - today.done);
        return remain > 0 ? `今日还需 ${remain} 词 · 点按直接开始学习` : '今日目标已完成 · 点按查看学习数据';
      }
      return '点按直接开始今日学习';
    }
    if (rule.notificationType === 'review') {
      const list = await deps.review.list(lang, 'due');
      if (list.success) {
        const due = list.data.stats.due;
        return due > 0 ? `待复习 ${due} 词 · 点按立即开始复习` : '今天没有到期复习 · 点按查看复习安排';
      }
      return '点按查看到期复习';
    }
    return `${rule.label} · 点按打开 TAPIN`;
  }

  async function buildView(rules: ReminderRule[]): Promise<ReminderView> {
    const native = isNative();
    const facts = await capability();
    const now = Date.now();
    let next: ReminderView['next'] = null;
    for (const rule of rules) {
      if (!rule.enabled || rule.status !== 'scheduled') continue;
      const triggerTime = nextTriggerAt(rule, now);
      if (!triggerTime) continue;
      if (!next || triggerTime < next.triggerTime) {
        next = {
          scheduleId: rule.scheduleId,
          label: rule.label,
          triggerTime,
          route: rule.route
        };
      }
    }
    return {
      rules: sortRules(rules).map((rule) => ({ ...rule, platform: native ? 'android' : 'web' })),
      next,
      platform: native ? 'android' : 'web',
      background: facts.background,
      exactAlarm: facts.exactAlarm,
      note: facts.note
    };
  }

  async function pushToPlatform(rules: ReminderRule[], bodyOf: (rule: ReminderRule) => string) {
    const now = Date.now();
    const items = rules
      .filter((rule) => rule.enabled && rule.status === 'scheduled')
      .map((rule) => ({
        scheduleId: rule.scheduleId,
        notificationId: rule.notificationId,
        notificationType: rule.notificationType,
        title: TITLE[rule.notificationType] ?? TITLE.custom,
        body: bodyOf(rule),
        route: `#${rule.route}`,
        triggerTime: nextTriggerAt(rule, now),
        repeat: rule.repeat,
        hour: rule.hour,
        minute: rule.minute,
        weekdays: rule.weekdays,
        advanceMin: rule.advanceMin
      }))
      .filter((item) => item.triggerTime > 0);
    const response = await deps.platform.syncSchedules(items);
    if (response.success) {
      capabilityCache = {
        at: Date.now(),
        background: isNative(),
        exactAlarm: response.data.exactAlarm,
        note: response.data.note
      };
    }
  }

  async function syncInternal(): Promise<ReminderView> {
    const rules = await loadRules();
    await pushToPlatform(rules, (rule) =>
      rule.notificationType === 'study'
        ? '点按直接开始今日学习'
        : rule.notificationType === 'review'
          ? '点按查看到期复习与复习安排'
          : `${rule.label} · 点按打开 TAPIN`
    );
    return buildView(rules);
  }

  return {
    name: 'reminder',

    async view() {
      try {
        await ensureLocalDatabase();
        return ok(MODULE, await buildView(await loadRules()));
      } catch (error) {
        return fail(MODULE, 'REMINDER_VIEW_FAILED', error instanceof Error ? error.message : String(error));
      }
    },

    async save(input: ReminderInput) {
      try {
        await ensureLocalDatabase();
        const rules = await loadRules();
        const now = Date.now();
        const clock = clampClock(input.hour, input.minute);
        const repeat = input.repeat === 'weekly' || input.repeat === 'once' ? input.repeat : 'daily';
        const scheduleId =
          input.scheduleId?.trim() ||
          `${input.notificationType}-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const existing = rules.find((rule) => rule.scheduleId === scheduleId);
        const date = repeat === 'once' ? input.date || existing?.date : undefined;
        // 修改时间或日期视为新日程，重置触发记录；仅切换开关时保留，避免同一提醒重复弹窗。
        const timeChanged =
          existing !== undefined &&
          (existing.hour !== clock.hour ||
            existing.minute !== clock.minute ||
            existing.repeat !== repeat ||
            (repeat === 'once' && existing.date !== date));
        const next: ReminderRule = {
          scheduleId,
          notificationId: existing?.notificationId ?? notificationIdOf(scheduleId),
          notificationType: input.notificationType,
          label: input.label.trim() || (input.notificationType === 'study' ? '学习提醒' : '日程提醒'),
          enabled: input.enabled ?? existing?.enabled ?? true,
          hour: clock.hour,
          minute: clock.minute,
          repeat,
          weekdays: repeat === 'weekly' ? normalizeWeekdays(input.weekdays ?? existing?.weekdays, WEEKDAYS) : [],
          date,
          advanceMin: Math.max(0, Math.min(180, Math.floor(Number(input.advanceMin ?? existing?.advanceMin) || 0))),
          route: input.route || existing?.route || '/notifications',
          platform: isNative() ? 'android' : 'web',
          status: 'scheduled',
          lastTriggeredAt: timeChanged ? 0 : (existing?.lastTriggeredAt ?? 0),
          updatedAt: now
        };
        if (repeat === 'once' && !next.date) {
          return fail(MODULE, 'REMINDER_DATE_REQUIRED', '一次性提醒必须选择日期');
        }
        if (!existing && next.repeat === 'once' && nextTriggerAt(next, now) === 0) {
          return fail(MODULE, 'REMINDER_TIME_PAST', '一次性提醒时间必须晚于当前时间');
        }
        const merged = existing
          ? rules.map((rule) => (rule.scheduleId === scheduleId ? next : rule))
          : [...rules, next];
        await saveRules(merged);
        return ok(MODULE, await syncInternal());
      } catch (error) {
        return fail(MODULE, 'REMINDER_SAVE_FAILED', error instanceof Error ? error.message : String(error));
      }
    },

    async remove(scheduleId: string) {
      try {
        await ensureLocalDatabase();
        const rules = await loadRules();
        const merged = rules.filter((rule) => rule.scheduleId !== scheduleId);
        if (merged.length === rules.length) {
          return fail(MODULE, 'REMINDER_NOT_FOUND', '未找到该日程提醒');
        }
        await saveRules(merged);
        return ok(MODULE, await syncInternal());
      } catch (error) {
        return fail(MODULE, 'REMINDER_REMOVE_FAILED', error instanceof Error ? error.message : String(error));
      }
    },

    async sync() {
      try {
        await ensureLocalDatabase();
        capabilityCache = null;
        const view = await syncInternal();
        return ok(MODULE, view);
      } catch (error) {
        return fail(MODULE, 'REMINDER_SYNC_FAILED', error instanceof Error ? error.message : String(error));
      }
    },

    async tick(now = Date.now()): Promise<ApiResponse<ReminderTickResult>> {
      try {
        await ensureLocalDatabase();
        const rules = await loadRules();
        const native = isNative();
        const due: ReminderFired[] = [];
        let changed = false;
        /* 原生端由系统闹钟自行投递；Web 端才需要页面存活期内的到期检查。 */
        if (!native) {
          for (const rule of rules) {
            const triggerTime = dueTriggerAt(rule, now);
            if (!triggerTime) continue;
            rule.lastTriggeredAt = triggerTime;
            rule.updatedAt = now;
            changed = true;
            due.push({
              scheduleId: rule.scheduleId,
              notificationId: rule.notificationId,
              title: TITLE[rule.notificationType] ?? TITLE.custom,
              body: await composeBody(rule, true),
              route: rule.route,
              triggerTime
            });
          }
        }
        if (changed) await saveRules(rules);
        return ok(MODULE, { view: await buildView(rules), due });
      } catch (error) {
        return fail(MODULE, 'REMINDER_TICK_FAILED', error instanceof Error ? error.message : String(error));
      }
    }
  };
}
