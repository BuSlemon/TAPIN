/**
 * P-12 通知中心（O4）。
 * 真实展示调度状态、真实题目、作答历史与今日统计；
 * 浏览器下页面关闭后不会继续定时，原生壳由系统通知队列在后台推送，
 * 两种能力差异按 capability.background 如实展示。
 */

import { useState, type ReactNode } from 'react';
import { useNotificationRuntime } from '../components/notifications/NotificationRuntime';
import { NotificationCapabilityFacts } from '../components/notifications/NotificationCapabilityFacts';
import { PageShell } from '../components/shell/AppShell';
import {
  BackButton,
  Button,
  EmptyState,
  PageHead,
  SwitchRow,
  cx
} from '../components/ui/primitives';

const PAUSE_LABEL = {
  off: '通知已关闭',
  dnd: '免打扰已开启',
  today: '今日已暂停',
  snooze: '稍后提醒中',
  window: '当前不在推送时段',
  '': '前台调度中'
} as const;

const INTERVAL_OPTIONS = [5, 10, 15, 30, 60, 120, 240];
const ADVANCE_OPTIONS = [0, 5, 10, 30];
const WEEK_LABEL = ['日', '一', '二', '三', '四', '五', '六'];
const REPEAT_LABEL = { daily: '每日', weekly: '每周', once: '一次性' } as const;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function clockValue(hour: number, minute: number): string {
  return `${pad(hour)}:${pad(minute)}`;
}

function clock(at: number): string {
  if (!at) return '—';
  return new Date(at).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

function stamp(at: number): string {
  if (!at) return '—';
  return new Date(at).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

function Row({ label, hint, children }: { label: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="settings-row">
      <span className="settings-row__main">
        <span>{label}</span>
        {hint ? <span className="settings-row__hint">{hint}</span> : null}
      </span>
      {children}
    </div>
  );
}

export function NotificationCenterPage() {
  const runtime = useNotificationRuntime();
  const { status, history, loading, error, reminders } = runtime;
  const [busy, setBusy] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customAt, setCustomAt] = useState('');

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } finally {
      setBusy(false);
    }
  };

  const settings = status?.settings;
  const pause = status?.pause ?? '';
  const nextLabel = pause ? '已暂停' : clock(status?.nextAt ?? 0);

  return (
    <PageShell
      skeleton="S1"
      head={
        <PageHead
          title="通知中心"
          back={<BackButton to="/profile" label="我的" />}
          action={
            <span className="notif-status__actions">
              <Button size="sm" variant="ghost" loading={busy} onClick={() => run(runtime.testNotification)}>
                通知测试
              </Button>
              <Button size="sm" variant="primary" loading={busy} onClick={() => run(runtime.pushNow)}>
                立即来一条
              </Button>
            </span>
          }
        />
      }
    >
      {loading && !status ? (
        <section className="panel panel--muted">
          <p className="state-line">正在读取通知调度状态…</p>
        </section>
      ) : null}

      {error ? (
        <section className="panel panel--error">
          <p className="state-line">通知服务读取失败：{error}</p>
          <Button size="sm" onClick={() => run(runtime.refresh)}>
            重试
          </Button>
        </section>
      ) : null}

      {status && settings ? (
        <>
          <section className="panel notif-status">
            <div className="notif-status__head">
              <span className={cx('badge', settings.enabled ? 'badge--brand' : 'badge--warn')}>
                {settings.enabled
                  ? pause === '' && status.capability.background
                    ? '后台推送中'
                    : PAUSE_LABEL[pause]
                  : '已关闭'}
              </span>
              <h2 className="panel__title">下次推送 {nextLabel}</h2>
            </div>
            <SwitchRow
              className="notif-hero__switch"
              label="通知栏快速学习"
              checked={settings.enabled}
              onChange={(next) => void run(() => runtime.updateSettings({ enabled: next }))}
            />
            <NotificationCapabilityFacts capability={status.capability} />
            {status.capability.permission === 'default' && status.capability.supported ? (
              <div className="notif-status__actions">
                <Button
                  size="sm"
                  variant="primary"
                  loading={busy}
                  onClick={() => run(runtime.requestPermission)}
                >
                  开启系统通知
                </Button>
              </div>
            ) : null}
            {status.capability.permission === 'denied' ? (
              <p className="stat-note">
                {status.capability.background
                  ? '系统通知已关闭；需要在系统设置中重新允许，站内功能不受影响。'
                  : '系统通知已被拒绝；需要在浏览器站点设置中恢复，站内功能不受影响。'}
              </p>
            ) : null}
          </section>

          <div className="notif-layout">
            <div className="notif-main">
          <section className="panel">
            <h2 className="panel__title">调度设置</h2>
            <Row label="推送间隔" hint="连续忽略会自动降频，最多 3 倍">
              <select
                className="settings-input"
                aria-label="推送间隔"
                value={settings.intervalMin}
                onChange={(event) =>
                  void run(() => runtime.updateSettings({ intervalMin: Number(event.target.value) }))
                }
              >
                {INTERVAL_OPTIONS.map((minute) => (
                  <option key={minute} value={minute}>
                    {minute} 分钟
                  </option>
                ))}
              </select>
            </Row>
            <Row label="推送时段" hint="跨午夜时段同样生效">
              <span className="notif-hours">
                <select
                  className="settings-input"
                  aria-label="开始小时"
                  value={settings.startHour}
                  onChange={(event) =>
                    void run(() => runtime.updateSettings({ startHour: Number(event.target.value) }))
                  }
                >
                  {Array.from({ length: 24 }, (_, hour) => (
                    <option key={hour} value={hour}>
                      {String(hour).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
                <span>至</span>
                <select
                  className="settings-input"
                  aria-label="结束小时"
                  value={settings.endHour}
                  onChange={(event) =>
                    void run(() => runtime.updateSettings({ endHour: Number(event.target.value) }))
                  }
                >
                  {Array.from({ length: 24 }, (_, hour) => (
                    <option key={hour} value={hour}>
                      {String(hour).padStart(2, '0')}:00
                    </option>
                  ))}
                </select>
              </span>
            </Row>
            <SwitchRow
              label="免打扰"
              checked={settings.dnd}
              onChange={(next) => void run(() => runtime.updateSettings({ dnd: next }))}
            />
            <div className="notif-status__actions">
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(runtime.pauseToday)}>
                今日暂停
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(runtime.resume)}>
                恢复通知
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => runtime.snooze(10))}>
                稍后 10 分钟
              </Button>
            </div>
          </section>

          <section className="panel">
            <div className="notif-status__head">
              <h2 className="panel__title">学习与复习提醒</h2>
              <span className="panel__note">
                {reminders?.background ? '系统级闹钟' : '页面存活期间生效'}
              </span>
            </div>
            <p className="panel__note">
              {reminders?.background
                ? reminders.exactAlarm
                  ? '已注册 Android 精确闹钟：应用被划掉、进程被回收或设备重启后，未过期的日程仍会触发。'
                  : '已注册 Android 系统闹钟；精确闹钟权限未开启，触发时间可能被系统延后几分钟。'
                : '浏览器无法在页面关闭后继续定时，以下提醒只在 TAPIN 页面打开时触发。关闭浏览器后仍要推送，需要 Service Worker + Web Push 与服务器调度，当前仓库没有推送服务端。'}
            </p>
            {reminders ? (
              <>
                <ul className="reminder-list">
                  {reminders.rules.map((rule) => (
                    <li className="reminder-row" key={rule.scheduleId}>
                      <div className="reminder-row__main">
                        <span className="reminder-row__label">{rule.label}</span>
                        <span className="reminder-row__meta">
                          {REPEAT_LABEL[rule.repeat]} · {clockValue(rule.hour, rule.minute)}
                          {rule.repeat === 'weekly'
                            ? ` · ${rule.weekdays.map((day) => WEEK_LABEL[day]).join(' ')}`
                            : ''}
                          {rule.advanceMin ? ` · 提前 ${rule.advanceMin} 分钟` : ''}
                          {rule.notificationType === 'study'
                            ? ' · 点按进入学习'
                            : rule.notificationType === 'review'
                              ? ' · 点按进入复习'
                              : ''}
                        </span>
                      </div>
                      <span className="reminder-row__actions">
                        <input
                          className="settings-input"
                          type="time"
                          aria-label={`${rule.label} 提醒时间`}
                          value={clockValue(rule.hour, rule.minute)}
                          onChange={(event) => {
                            const [hour, minute] = event.target.value.split(':').map(Number);
                            if (!Number.isFinite(hour) || !Number.isFinite(minute)) return;
                            void run(() =>
                              runtime.saveReminder({
                                scheduleId: rule.scheduleId,
                                notificationType: rule.notificationType,
                                label: rule.label,
                                hour,
                                minute,
                                repeat: rule.repeat,
                                weekdays: rule.weekdays,
                                date: rule.date,
                                advanceMin: rule.advanceMin,
                                route: rule.route,
                                enabled: rule.enabled
                              })
                            );
                          }}
                        />
                        <select
                          className="settings-input"
                          aria-label={`${rule.label} 提前提醒`}
                          value={rule.advanceMin}
                          onChange={(event) =>
                            void run(() =>
                              runtime.saveReminder({
                                scheduleId: rule.scheduleId,
                                notificationType: rule.notificationType,
                                label: rule.label,
                                hour: rule.hour,
                                minute: rule.minute,
                                repeat: rule.repeat,
                                weekdays: rule.weekdays,
                                date: rule.date,
                                advanceMin: Number(event.target.value),
                                route: rule.route,
                                enabled: rule.enabled
                              })
                            )
                          }
                        >
                          {ADVANCE_OPTIONS.map((minute) => (
                            <option key={minute} value={minute}>
                              {minute === 0 ? '准点' : `提前 ${minute} 分`}
                            </option>
                          ))}
                        </select>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() =>
                            void run(() =>
                              runtime.saveReminder({
                                scheduleId: rule.scheduleId,
                                notificationType: rule.notificationType,
                                label: rule.label,
                                hour: rule.hour,
                                minute: rule.minute,
                                repeat: rule.repeat,
                                weekdays: rule.weekdays,
                                date: rule.date,
                                advanceMin: rule.advanceMin,
                                route: rule.route,
                                enabled: !rule.enabled
                              })
                            )
                          }
                        >
                          {rule.enabled ? '已开启' : '已暂停'}
                        </Button>
                        {rule.notificationType === 'custom' ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => run(() => runtime.removeReminder(rule.scheduleId))}
                          >
                            删除
                          </Button>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="reminder-form">
                  <input
                    className="settings-input"
                    placeholder="自定义日程名称"
                    aria-label="自定义日程名称"
                    value={customLabel}
                    onChange={(event) => setCustomLabel(event.target.value)}
                  />
                  <input
                    className="settings-input"
                    type="datetime-local"
                    aria-label="自定义日程时间"
                    value={customAt}
                    onChange={(event) => setCustomAt(event.target.value)}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={busy || !customLabel.trim() || !customAt}
                    onClick={() => {
                      const at = new Date(customAt);
                      if (Number.isNaN(at.getTime())) return;
                      void run(async () => {
                        await runtime.saveReminder({
                          notificationType: 'custom',
                          label: customLabel.trim(),
                          hour: at.getHours(),
                          minute: at.getMinutes(),
                          repeat: 'once',
                          date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
                          route: '/notifications'
                        });
                        setCustomLabel('');
                        setCustomAt('');
                      });
                    }}
                  >
                    添加一次性日程
                  </Button>
                </div>
                <p className="stat-note">
                  下一次日程提醒：
                  {reminders.next
                    ? `${stamp(reminders.next.triggerTime)} · ${reminders.next.label}`
                    : '暂无启用中的日程'}
                </p>
              </>
            ) : (
              <p className="state-line">正在读取日程提醒…</p>
            )}
          </section>

          <section className="panel">
            <div className="notif-status__head">
              <h2 className="panel__title">当前通知</h2>
              <span className="panel__note">
                {status.pending ? '待作答' : status.current ? '已作答' : '暂无'}
              </span>
            </div>
            {status.current ? (
              <div>
                <p className="state-line">
                  {status.current.question.typeLabel} · {status.current.word.spelling}
                </p>
                <p className="stat-note">
                  {status.current.status === 'answered'
                    ? `系统通知已作答：${status.current.correct ? '正确' : '错误'}${
                        status.current.answerText ? ` · ${status.current.answerText}` : ''
                      }`
                    : '题目已在系统通知中展示。请直接点击通知栏中的 A/B/C/D 作答，本页不再模拟通知栏。'}
                </p>
              </div>
            ) : (
              <EmptyState
                title="暂时没有待答通知"
                hint="调度会在应用打开时按设置运行；也可以立即生成一条真实题目。"
                action={
                  <Button size="sm" variant="primary" loading={busy} onClick={() => run(runtime.pushNow)}>
                    立即来一条
                  </Button>
                }
              />
            )}
          </section>
            </div>

            <aside className="notif-aside">
          <section className="panel">
            <h2 className="panel__title">今日统计</h2>
            <dl className="notif-stats">
              <div>
                <dt>推送</dt>
                <dd>{status.today.pushed}</dd>
              </div>
              <div>
                <dt>作答</dt>
                <dd>{status.today.answered}</dd>
              </div>
              <div>
                <dt>正确</dt>
                <dd>{status.today.correct}</dd>
              </div>
              <div>
                <dt>正确率</dt>
                <dd>{status.today.accuracy}%</dd>
              </div>
              <div>
                <dt>停留时长</dt>
                <dd>{Math.round(status.today.timeMs / 1000)}s</dd>
              </div>
              <div>
                <dt>涉及词数</dt>
                <dd>{status.today.words}</dd>
              </div>
            </dl>
            <p className="stat-note">通知作答只计入通知统计与低权重进度，不改变正式掌握度与复习排期。</p>
          </section>

          <section className="panel">
            <h2 className="panel__title">历史记录</h2>
            {history.length === 0 ? (
              <EmptyState title="暂无记录" hint="通知推送与作答会在调度运行后写入真实历史。" />
            ) : (
              <ul className="notif-history">
                {history.map((item) => (
                  <li key={item.id} className="notif-history__row">
                    <span className="notif-history__word">{item.spelling || item.wordId}</span>
                    <span className="notif-history__meta">{stamp(item.at)}</span>
                    <span
                      className={cx(
                        'badge',
                        item.answered && item.correct
                          ? 'badge--brand'
                          : item.answered
                            ? 'badge--warn'
                            : undefined
                      )}
                    >
                      {item.answered ? (item.correct ? '正确' : '错误') : '未作答'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
            </aside>
          </div>
        </>
      ) : null}
    </PageShell>
  );
}
