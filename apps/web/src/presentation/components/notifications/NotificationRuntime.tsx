/* 通知运行时（阶段 5 / O4）。
 * 只负责应用存活时的到期检查、系统通知投递与提示消息；
 * 即时通知在前台也走真实系统通知通道，不再用页内浮卡冒充系统通知。
 * 调度规则在 reminder-schedule 与 notification 服务，数据判分也在服务层。
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useServices } from '../../../app/ServicesProvider';
import { unwrap } from '../../../shared/api';
import { consumeNativeLaunchRoute } from '../../../infrastructure/native/notifications';
import type {
  NotificationAnswerResult,
  NotificationHistoryItem,
  NotificationSettings,
  NotificationStatusView,
  NotificationTaskView
} from '../../../application/contracts/notification';
import type { ReminderInput, ReminderView } from '../../../application/contracts/reminder';

const TICK_MS = 15_000;
const REMINDER_TICK_MS = 30_000;

export interface NotificationFlash {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

export interface NotificationRuntimeValue {
  status: NotificationStatusView | null;
  history: NotificationHistoryItem[];
  loading: boolean;
  error: string | null;
  /** 提示消息由外壳转成 Toast，避免运行时依赖 OverlayHost 的上下文。 */
  flash: NotificationFlash | null;
  /** Service Worker 通知点击后递增；外壳据此跳转通知中心。 */
  drawerRequest: number;
  reminders: ReminderView | null;
  refresh: () => Promise<void>;
  pushNow: () => Promise<void>;
  /** 立即发一条真实的系统通知（用于验证设备通知链路）。 */
  testNotification: () => Promise<void>;
  answer: (optionId: string) => Promise<NotificationAnswerResult | null>;
  next: () => Promise<void>;
  snooze: (minutes?: number) => Promise<void>;
  pauseToday: () => Promise<void>;
  resume: () => Promise<void>;
  requestPermission: () => Promise<void>;
  updateSettings: (patch: Partial<NotificationSettings>) => Promise<void>;
  saveReminder: (input: ReminderInput) => Promise<void>;
  removeReminder: (scheduleId: string) => Promise<void>;
}

const NotificationRuntimeContext = createContext<NotificationRuntimeValue | null>(null);

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** 从通知携带的 URL 中提取站内路由（如 './#/study' → '/study'）。 */
function hashRouteOf(url: string): string {
  const at = url.indexOf('#');
  if (at < 0) return '';
  const route = url.slice(at + 1);
  return route.startsWith('/') ? route : '';
}

export function NotificationRuntimeProvider({ children }: { children: ReactNode }) {
  const { services } = useServices();
  const navigate = useNavigate();
  const [status, setStatus] = useState<NotificationStatusView | null>(null);
  const [history, setHistory] = useState<NotificationHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<NotificationFlash | null>(null);
  const [drawerRequest, setDrawerRequest] = useState(0);
  const [reminders, setReminders] = useState<ReminderView | null>(null);
  const flashId = useRef(0);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    flashId.current += 1;
    setFlash({ id: flashId.current, message, tone });
  }, []);

  const alive = useRef(true);
  const statusRef = useRef<NotificationStatusView | null>(null);

  const commit = useCallback((next: NotificationStatusView) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [nextStatus, nextHistory, nextReminders] = await Promise.all([
        services.notification.status().then(unwrap),
        services.notification.history(20).then(unwrap),
        services.reminder.view().then(unwrap)
      ]);
      if (!alive.current) return;
      commit(nextStatus);
      setHistory(nextHistory);
      setReminders(nextReminders);
      setError(null);
    } catch (err) {
      if (alive.current) setError(errorText(err));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [services, commit]);

  /** 投递真实系统通知；失败不伪造成功。返回是否发出。 */
  const deliverSystem = useCallback(
    async (task: NotificationTaskView): Promise<boolean> => {
      const capability = statusRef.current?.capability;
      if (!capability || capability.permission !== 'granted') return false;
      const body = [task.word.spelling, task.word.kana || task.word.romaji, task.question.question]
        .filter(Boolean)
        .join(' · ');
      try {
        const result = unwrap(
          await services.platform.notify({
            title: `TAPIN · ${task.question.typeLabel}`,
            body,
            tag: `tapin-${task.id}`,
            url: './#/notifications',
            silent: true
          })
        );
        return result.shown;
      } catch {
        return false;
      }
    },
    [services]
  );

  const runTick = useCallback(async () => {
    try {
      const result = unwrap(await services.notification.tick());
      if (!alive.current) return;
      commit(result.status);
      if (result.pushed && result.current) {
        services.audio.play('notif');
        /* 前台同样投递系统通知，保证通知入口在任何窗口状态下都真实生效。 */
        await deliverSystem(result.current);
        const nextHistory = unwrap(await services.notification.history(20));
        if (alive.current) setHistory(nextHistory);
      }
    } catch (err) {
      if (alive.current) setError(errorText(err));
    }
  }, [services, commit, deliverSystem]);

  const runReminderTick = useCallback(async () => {
    /* 没有系统通知权限时不推进触发时间：否则当日提醒会被静默消耗，
     * 用户授权后也收不到。原生端 due 恒为空，权限判断不影响闹钟。 */
    if (statusRef.current?.capability.permission !== 'granted') {
      try {
        const view = unwrap(await services.reminder.view());
        if (alive.current) setReminders(view);
      } catch {
        /* 读取失败不阻断通知主流程 */
      }
      return;
    }
    try {
      const result = unwrap(await services.reminder.tick());
      if (!alive.current) return;
      setReminders(result.view);
      for (const item of result.due) {
        try {
          unwrap(
            await services.platform.notify({
              title: item.title,
              body: item.body,
              tag: item.scheduleId,
              notificationId: item.notificationId,
              url: `./#${item.route}`
            })
          );
          services.audio.play('notif');
        } catch {
          /* 单条提醒失败不影响其他日程；下次 tick 会重新判定 */
        }
      }
    } catch {
      /* 提醒检查失败不阻断通知主流程 */
    }
  }, [services]);

  const pushNow = useCallback(async () => {
    try {
      const result = unwrap(await services.notification.push('manual'));
      if (!alive.current) return;
      commit(result.status);
      if (!result.pushed) {
        if (result.reason === 'existing') {
          notify('已有一条待答通知');
          if (result.current) await deliverSystem(result.current);
        } else if (result.reason === 'no-candidate') notify('暂无可出题的真实词条', 'error');
        else if (result.reason === 'blocked') notify('系统通知未发出：请检查通知权限或今日暂停状态', 'error');
        else if (result.reason === 'native-managed') notify('已发送到系统通知栏，下拉查看');
        else notify('系统通知未发出，请稍后重试', 'error');
      } else {
        services.audio.play('notif');
        const shown = result.current ? await deliverSystem(result.current) : false;
        if (result.current) {
          notify(
            shown
              ? '已发送真实系统通知，请查看系统通知栏'
              : '通知已生成，但系统未允许展示：请开启通知权限',
            shown ? 'info' : 'error'
          );
        } else if (result.reason === 'native-managed') {
          // 原生壳由系统队列投递，Web 无站内任务可展示，如实提示去系统通知栏查看。
          notify('已发送到系统通知栏，下拉查看', 'info');
        }
      }
      setHistory(unwrap(await services.notification.history(20)));
    } catch (err) {
      if (alive.current) setError(errorText(err));
    }
  }, [services, commit, notify, deliverSystem]);

  const testNotification = useCallback(async () => {
    try {
      const result = unwrap(
        await services.platform.notify({
          title: 'TAPIN · 通知测试',
          body: '这是一条真实的系统通知。若你在系统通知栏看到它，说明通知链路正常。',
          tag: 'tapin-test',
          url: './#/notifications'
        })
      );
      notify(
        result.shown
          ? result.via === 'service-worker'
            ? '已通过 Service Worker 发送系统通知'
            : '已发送系统通知，请查看系统通知栏'
          : '系统通知未发出，请检查通知权限',
        result.shown ? 'info' : 'error'
      );
    } catch (err) {
      notify(errorText(err), 'error');
    }
  }, [services, notify]);

  const answer = useCallback(
    async (optionId: string): Promise<NotificationAnswerResult | null> => {
      try {
        const result = unwrap(await services.notification.answer(optionId));
        if (!alive.current) return result;
        commit(result.status);
        services.audio.play(result.correct ? 'tap' : 'wrong');
        notify(
          result.correct
            ? result.expGained
              ? `回答正确 · +${result.expGained} EXP`
              : '回答正确'
            : '回答错误 · 已记录到通知统计'
        );
        setHistory(unwrap(await services.notification.history(20)));
        return result;
      } catch (err) {
        if (alive.current) {
          setError(errorText(err));
          notify(errorText(err), 'error');
          await refresh();
        }
        return null;
      }
    },
    [services, commit, notify, refresh]
  );

  const next = useCallback(async () => {
    try {
      const result = unwrap(await services.notification.next());
      if (!alive.current) return;
      commit(result.status);
      if (result.pushed) {
        services.audio.play('notif');
        if (result.current) await deliverSystem(result.current);
      }
      if (!result.pushed && result.reason === 'no-candidate') notify('暂无可出题的真实词条');
      setHistory(unwrap(await services.notification.history(20)));
    } catch (err) {
      if (alive.current) setError(errorText(err));
    }
  }, [services, commit, notify, deliverSystem]);

  const snooze = useCallback(
    async (minutes = 10) => {
      try {
        const result = unwrap(await services.notification.snooze(minutes));
        if (!alive.current) return;
        commit(result);
        notify(`${minutes} 分钟后提醒你`);
      } catch (err) {
        if (alive.current) setError(errorText(err));
      }
    },
    [services, commit, notify]
  );

  const pauseToday = useCallback(async () => {
    try {
      const result = unwrap(await services.notification.pauseToday());
      if (!alive.current) return;
      commit(result);
      notify('今日通知已暂停');
    } catch (err) {
      if (alive.current) setError(errorText(err));
    }
  }, [services, commit, notify]);

  const resume = useCallback(async () => {
    try {
      const result = unwrap(await services.notification.resume());
      if (!alive.current) return;
      commit(result);
      notify('通知已恢复');
    } catch (err) {
      if (alive.current) setError(errorText(err));
    }
  }, [services, commit, notify]);

  const requestPermission = useCallback(async () => {
    try {
      const result = unwrap(await services.notification.requestPermission());
      if (!alive.current) return;
      commit(result);
      const permission = result.capability.permission;
      notify(
        permission === 'granted'
          ? '系统通知已开启'
          : permission === 'denied'
            ? '未获得通知权限，请在系统设置中恢复'
            : permission === 'unsupported'
              ? '当前环境不支持系统通知'
              : '尚未授予通知权限'
      );
    } catch (err) {
      if (alive.current) setError(errorText(err));
    }
  }, [services, commit, notify]);

  const updateSettings = useCallback(
    async (patch: Partial<NotificationSettings>) => {
      try {
        const result = unwrap(await services.notification.patchSettings(patch));
        if (!alive.current) return;
        commit(result);
      } catch (err) {
        if (alive.current) {
          setError(errorText(err));
          notify(errorText(err), 'error');
        }
      }
    },
    [services, commit, notify]
  );

  const saveReminder = useCallback(
    async (input: ReminderInput) => {
      try {
        const view = unwrap(await services.reminder.save(input));
        if (!alive.current) return;
        setReminders(view);
        notify('日程提醒已保存');
      } catch (err) {
        if (alive.current) notify(errorText(err), 'error');
      }
    },
    [services, notify]
  );

  const removeReminder = useCallback(
    async (scheduleId: string) => {
      try {
        const view = unwrap(await services.reminder.remove(scheduleId));
        if (!alive.current) return;
        setReminders(view);
        notify('日程提醒已删除');
      } catch (err) {
        if (alive.current) notify(errorText(err), 'error');
      }
    },
    [services, notify]
  );

  useEffect(() => {
    alive.current = true;
    void refresh();
    void runTick();
    void runReminderTick();
    void services.reminder.sync().then((response) => {
      if (alive.current && response.success) setReminders(response.data);
    });

    /* 原生端首次进入时请求系统通知权限，避免日程闹钟因缺权限静默失效；
     * 浏览器不在页面加载时弹权限框（Chrome 要求用户手势，且突然弹窗打扰）。 */
    void services.platform.capability().then((response) => {
      if (!response.success || !response.data.background) return;
      if (response.data.permission !== 'default') return;
      void services.notification.requestPermission().then((result) => {
        if (alive.current && result.success) commit(result.data);
      });
    });

    /* 原生通知被点按后启动 App：读取一次性路由，直接进入学习或复习。 */
    void consumeNativeLaunchRoute().then((route) => {
      const target = hashRouteOf(route);
      if (alive.current && target) navigate(target, { replace: true });
    });

    const timer = window.setInterval(() => {
      void runTick();
    }, TICK_MS);
    const reminderTimer = window.setInterval(() => {
      void runReminderTick();
    }, REMINDER_TICK_MS);

    const onVisibility = () => {
      if (document.hidden) return;
      void refresh();
      void runTick();
      void runReminderTick();
    };
    document.addEventListener('visibilitychange', onVisibility);

    const container =
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; action?: string; url?: string } | null;
      if (!data || data.type !== 'tapin-notification-click') return;
      if (data.action === 'snooze') {
        void snooze(10);
        return;
      }
      void refresh();
      /* 日程通知携带目标路由（学习/复习），直接进入对应流程；
       * 微学习通知没有具体路由时回到通知中心。 */
      const target = hashRouteOf(data.url || '');
      if (target) navigate(target);
      else setDrawerRequest((value) => value + 1);
    };
    container?.addEventListener?.('message', onMessage);

    return () => {
      alive.current = false;
      window.clearInterval(timer);
      window.clearInterval(reminderTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      container?.removeEventListener?.('message', onMessage);
    };
  }, [refresh, runTick, runReminderTick, snooze, services, commit, navigate]);

  const value = useMemo<NotificationRuntimeValue>(
    () => ({
      status,
      history,
      loading,
      error,
      flash,
      drawerRequest,
      reminders,
      refresh,
      pushNow,
      testNotification,
      answer,
      next,
      snooze,
      pauseToday,
      resume,
      requestPermission,
      updateSettings,
      saveReminder,
      removeReminder
    }),
    [
      status,
      history,
      loading,
      error,
      flash,
      drawerRequest,
      reminders,
      refresh,
      pushNow,
      testNotification,
      answer,
      next,
      snooze,
      pauseToday,
      resume,
      requestPermission,
      updateSettings,
      saveReminder,
      removeReminder
    ]
  );

  return (
    <NotificationRuntimeContext.Provider value={value}>{children}</NotificationRuntimeContext.Provider>
  );
}

export function useNotificationRuntime(): NotificationRuntimeValue {
  const value = useContext(NotificationRuntimeContext);
  if (!value) throw new Error('useNotificationRuntime 必须在 NotificationRuntimeProvider 内使用');
  return value;
}
