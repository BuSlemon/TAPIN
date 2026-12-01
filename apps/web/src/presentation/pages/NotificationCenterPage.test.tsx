/* P-12 通知中心测试（O4）：真实调度状态、真实题目、真实按钮接线。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type {
  NotificationStatusView,
  NotificationTaskView
} from '../../application/contracts/notification';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { NotificationRuntimeProvider } from '../components/notifications/NotificationRuntime';
import { NotificationCenterPage } from './NotificationCenterPage';

afterEach(cleanup);

const settings = {
  enabled: true,
  intervalMin: 60,
  startHour: 9,
  endHour: 22,
  dnd: false,
  pausedToday: false,
  pausedUntil: 0,
  consecutiveIgnore: 0,
  lastPushAt: 0,
  nextAt: Date.now() + 60_000
};

const task: NotificationTaskView = {
  id: 'ntf-test',
  wordId: 'ja-1',
  lang: 'ja',
  status: 'pending',
  createdAt: Date.now(),
  answeredAt: 0,
  question: {
    id: 'q-test',
    type: 'meaning',
    typeLabel: '看义选词',
    promptKind: 'word',
    prompt: '',
    promptSub: '',
    question: '选择正确的中文释义',
    options: [
      { id: 'a', text: '水' },
      { id: 'b', text: '火' },
      { id: 'c', text: '山' },
      { id: 'd', text: '川' }
    ],
    hint: null
  },
  word: {
    wordId: 'ja-1',
    spelling: '水',
    kana: 'みず',
    romaji: 'mizu',
    lang: 'ja',
    definition: '水',
    exampleText: '水を飲む',
    exampleTrans: '喝水'
  },
  answerText: '',
  correctOptionId: '',
  answerOptionId: '',
  correct: null
};

function makeHarness(initialPermission: 'default' | 'granted' = 'default') {
  let current: NotificationTaskView | null = null;
  let permission = initialPermission;
  let answered = false;

  const baseStatus = (): NotificationStatusView => ({
    capability: {
      supported: true,
      permission,
      serviceWorker: false,
      background: false,
      reason:
        permission === 'default'
          ? '尚未请求通知权限；开启后可收到系统通知'
          : '系统通知可用；页面关闭后不会继续定时，这是浏览器限制'
    },
    settings,
    pause: '',
    resumeAt: 0,
    nextAt: Date.now() + 60_000,
    inWindow: true,
    pending: current?.status === 'pending',
    unread: current?.status === 'pending' ? 1 : 0,
    current,
    today: {
      pushed: current ? 1 : 0,
      answered: answered ? 1 : 0,
      correct: answered ? 1 : 0,
      accuracy: answered ? 100 : 0,
      timeMs: 0,
      words: current ? 1 : 0
    }
  });

  const service = {
    name: 'notification',
    status: vi.fn(async () => ok('notification', baseStatus())),
    tick: vi.fn(async () =>
      ok('notification', {
        pushed: false,
        reason: 'wait' as const,
        current,
        status: baseStatus()
      })
    ),
    push: vi.fn(async () => {
      current = task;
      return ok('notification', {
        pushed: true,
        reason: 'manual' as const,
        current,
        status: baseStatus()
      });
    }),
    answer: vi.fn(async (optionId: string) => {
      answered = true;
      current = {
        ...task,
        status: 'answered',
        answerOptionId: optionId,
        correct: optionId === 'a',
        answerText: '水',
        correctOptionId: 'a'
      };
      return ok('notification', {
        correct: optionId === 'a',
        correctOptionId: 'a',
        answerText: '水',
        expGained: 2,
        task: current,
        status: baseStatus()
      });
    }),
    next: vi.fn(async () => {
      current = task;
      return ok('notification', {
        pushed: true,
        reason: 'manual' as const,
        current,
        status: baseStatus()
      });
    }),
    ignore: vi.fn(async () => {
      current = null;
      return ok('notification', {
        expired: true,
        ignored: 1,
        message: null,
        status: baseStatus()
      });
    }),
    snooze: vi.fn(async () => ok('notification', baseStatus())),
    pauseToday: vi.fn(async () => ok('notification', baseStatus())),
    resume: vi.fn(async () => ok('notification', baseStatus())),
    patchSettings: vi.fn(async () => ok('notification', baseStatus())),
    requestPermission: vi.fn(async () => {
      permission = 'granted';
      return ok('notification', baseStatus());
    }),
    history: vi.fn(async () => ok('notification', [])),
    health: vi.fn()
  };

  const reminderView = {
    rules: [],
    next: null,
    platform: 'web' as const,
    background: false,
    exactAlarm: false,
    note: '浏览器测试环境'
  };

  const services = {
    notification: service,
    reminder: {
      name: 'reminder',
      view: vi.fn(async () => ok('reminder', reminderView)),
      save: vi.fn(async () => ok('reminder', reminderView)),
      remove: vi.fn(async () => ok('reminder', reminderView)),
      sync: vi.fn(async () => ok('reminder', reminderView)),
      tick: vi.fn(async () => ok('reminder', { view: reminderView, due: [] }))
    },
    audio: {
      name: 'audio',
      configure: vi.fn(),
      unlock: vi.fn(),
      play: vi.fn(),
      haptic: vi.fn(),
      status: () => ({ supported: false, unlocked: false, state: 'unavailable' }),
      health: vi.fn()
    },
    platform: {
      name: 'platform',
      capability: vi.fn(async () => ok('platform', baseStatus().capability)),
      requestPermission: vi.fn(async () => ok('platform', baseStatus().capability)),
      notify: vi.fn(async () => ok('platform', { shown: true, via: 'none' as const })),
      syncSchedules: vi.fn(async (_items: unknown[]) =>
        ok('platform', { platform: 'web' as const, synced: 0, exactAlarm: false, note: '' })
      ),
      health: vi.fn()
    }
  } as unknown as Services;

  return { service, services };
}

function renderCenter(initialPermission: 'default' | 'granted' = 'default') {
  const harness = makeHarness(initialPermission);
  render(
    <ServicesProvider value={{ services: harness.services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/notifications']}>
        <OverlayHost>
          <NotificationRuntimeProvider>
            <NotificationCenterPage />
          </NotificationRuntimeProvider>
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return harness;
}

describe('NotificationCenterPage', () => {
  it('展示真实能力、前台调度说明与空状态', async () => {
    const { service, services } = renderCenter();

    expect(await screen.findByText('系统通知')).not.toBeNull();
    expect(screen.getByText('未请求')).not.toBeNull();
    expect(screen.getByText('前台调度中')).not.toBeNull();
    expect(screen.getByText('不支持（浏览器限制）')).not.toBeNull();
    expect(screen.getByText('今日统计')).not.toBeNull();
    expect(screen.getByText('暂无记录')).not.toBeNull();

    expect(service.status).toHaveBeenCalled();
    expect(service.tick).toHaveBeenCalled();
    expect(service.requestPermission).not.toHaveBeenCalled();
    expect(services.platform.notify).not.toHaveBeenCalled();
  });

  it('提供返回入口与整行可点的开关', async () => {
    const { service } = renderCenter();

    const back = await screen.findByRole('link', { name: /我的/ });
    expect(back.getAttribute('href')).toBe('/profile');

    const toggle = await screen.findByRole('switch', { name: '通知栏快速学习' });
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(toggle);
    expect(service.patchSettings).toHaveBeenCalledWith({ enabled: false });

    const dnd = screen.getByRole('switch', { name: '免打扰' });
    fireEvent.click(dnd);
    expect(service.patchSettings).toHaveBeenCalledWith({ dnd: true });
  });

  it('开启系统通知会调用真实权限请求并刷新能力', async () => {
    const { service } = renderCenter();

    const button = await screen.findByRole('button', { name: '开启系统通知' });
    fireEvent.click(button);

    expect(service.requestPermission).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('已授权')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '开启系统通知' })).toBeNull();
  });

  it('立即来一条生成真实题目，仅展示只读状态，不模拟通知栏', async () => {
    const { service } = renderCenter();

    const buttons = await screen.findAllByRole('button', { name: '立即来一条' });
    fireEvent.click(buttons[0]);

    expect(service.push).toHaveBeenCalledWith('manual');
    expect(
      await screen.findByText(
        '题目已在系统通知中展示。请直接点击通知栏中的 A/B/C/D 作答，本页不再模拟通知栏。'
      )
    ).not.toBeNull();
    expect(screen.getByText('看义选词 · 水')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '水' })).toBeNull();
    expect(service.answer).not.toHaveBeenCalled();
  });
});
