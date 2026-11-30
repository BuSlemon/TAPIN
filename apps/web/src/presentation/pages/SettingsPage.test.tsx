/* P-16 设置测试（B4）：分区渲染、开关写回、昵称保存、同步状态、导出与重置确认。 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type { AppSettings, DatabaseStatus } from '../../application/contracts/storage';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { SettingsPage } from './SettingsPage';

afterEach(cleanup);

beforeEach(() => {
  Object.assign(URL, {
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn()
  });
});

function makeSettings(): AppSettings {
  return {
    dailyNew: 10,
    dailyReview: 5,
    order: 'sequential',
    extraStageEnabled: true,
    animation: 'full',
    backgroundFx: true,
    fontScale: 1,
    profile: { name: 'TAPIN 学习者' },
    questionRatio: {},
    sfx: { enabled: true, volume: 0.8, combo: true, result: true, haptic: false },
    speech: { accent: 'us', rate: 0.92 },
    notif: {
      enabled: false,
      intervalMin: 30,
      startHour: 9,
      endHour: 22,
      dnd: false,
      pausedToday: false,
      pausedUntil: 0,
      consecutiveIgnore: 0,
      lastPushAt: 0,
      nextAt: 0
    },
    ai: { endpoint: '', enabled: false, provider: 'none', model: '' }
  };
}

const db: DatabaseStatus = {
  backend: 'dexie',
  name: 'tapin.db',
  schemaVersion: 3,
  ready: true,
  sourceKey: 'legacy-v1',
  legacyAvailable: true,
  legacyBytes: 2048,
  migrationStatus: 'migrated',
  migratedAt: 1,
  counts: {
    progress: 3,
    sessions: 3,
    settlements: 3,
    events: 8,
    customWords: 1,
    kbWords: 0,
    state: 12
  }
};

function renderPage() {
  let current = makeSettings();
  const storage = {
    name: 'storage',
    database: vi.fn(async () => ok('storage', db)),
    settings: vi.fn(async () => ok('storage', current)),
    patchSettings: vi.fn(async (patch: Partial<AppSettings>) => {
      current = { ...current, ...patch } as AppSettings;
      return ok('storage', current);
    }),
    backup: vi.fn(async () => ok('storage', { payload: '{"version":1}', bytes: 13 })),
    restore: vi.fn(),
    reset: vi.fn(async () => ok('storage', { reset: true as const })),
    migrateLegacy: vi.fn(),
    overview: vi.fn(),
    exportData: vi.fn(),
    flush: vi.fn(),
    health: vi.fn()
  };
  const library = {
    name: 'library',
    activeLang: vi.fn(async () => ok('library', { lang: 'ja' })),
    setActiveLang: vi.fn(async (lang: string) => ok('library', { lang }))
  };
  const auth = {
    name: 'auth',
    profile: vi.fn(async () =>
      ok('auth', { id: 'local-test', displayName: current.profile.name, mode: 'local' as const, createdAt: 1 })
    ),
    rename: vi.fn(async (displayName: string) => {
      current = { ...current, profile: { name: displayName } };
      return ok('auth', {
        id: 'local-test',
        displayName,
        mode: 'local' as const,
        createdAt: 1
      });
    }),
    signIn: vi.fn(),
    signOut: vi.fn(),
    health: vi.fn()
  };
  const sync = {
    name: 'sync',
    status: vi.fn(async () =>
      ok('sync', {
        configured: false,
        pendingWrites: 0,
        lastSyncAt: null,
        reason: '未配置同步端点；本地数据暂不离开本设备'
      })
    ),
    push: vi.fn(),
    pull: vi.fn(),
    health: vi.fn()
  };
  const platform = {
    name: 'platform',
    capability: vi.fn(async () =>
      ok('platform', {
        supported: true,
        permission: 'granted',
        serviceWorker: true,
        background: false,
        reason: '系统通知可用；页面关闭后不会继续定时，这是浏览器限制'
      })
    )
  };
  const speech = {
    name: 'speech',
    configure: vi.fn(),
    settings: vi.fn(() => current.speech),
    status: vi.fn(() => ({
      supported: true,
      speaking: false,
      paused: false,
      voiceCount: 2,
      english: { us: true, uk: true },
      japanese: true,
      reason: ''
    })),
    speak: vi.fn(),
    stop: vi.fn(),
    health: vi.fn()
  };
  const services = { storage, library, auth, sync, platform, speech } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/settings']}>
        <OverlayHost>
          <SettingsPage />
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { storage, library, auth, sync, speech, settings: () => current };
}

describe('SettingsPage', () => {
  it('渲染八类分区与真实数据计数', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: '设置' })).not.toBeNull();
    expect(screen.getByText('账号与资料')).not.toBeNull();
    expect(screen.getByText('跨设备同步')).not.toBeNull();
    expect(screen.getByText('学习系统')).not.toBeNull();
    expect(screen.getByText('声音与音效')).not.toBeNull();
    expect(screen.getByText('视觉与个性化')).not.toBeNull();
    expect(screen.getByText('通知')).not.toBeNull();
    expect(screen.getByText('其他功能')).not.toBeNull();
    expect(screen.getByRole('heading', { name: '数据管理' })).not.toBeNull();
    expect(screen.getByText('本地档案')).not.toBeNull();
    expect(screen.getByText('未启用')).not.toBeNull();
    expect(screen.getByText('未配置')).not.toBeNull();
    expect(screen.getByText('从未同步')).not.toBeNull();
    expect(screen.getByText('数据库 tapin.db · 迁移已迁移')).not.toBeNull();
    expect(screen.getByText('3 次结算')).not.toBeNull();
    expect(screen.getByText('3 组会话')).not.toBeNull();
    expect(screen.getAllByRole('link', { name: '查看' }).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('JLPT 专项')).toBeNull();
    expect(screen.queryByText('语言知识库')).toBeNull();
  });

  it('开关与动效设置写回 storage.patchSettings', async () => {
    const { storage } = renderPage();
    await screen.findByText('声音与音效');

    fireEvent.click(screen.getByRole('switch', { name: '音效' }));
    await waitFor(() =>
      expect(storage.patchSettings).toHaveBeenCalledWith({
        sfx: expect.objectContaining({ enabled: false })
      })
    );

    fireEvent.click(screen.getByRole('button', { name: '精简' }));
    await waitFor(() => expect(storage.patchSettings).toHaveBeenCalledWith({ animation: 'reduced' }));
    expect(document.documentElement.dataset.motion).toBe('reduced');
  });

  it('昵称失焦后经 auth 服务保存并限制为空时的默认值', async () => {
    const { auth } = renderPage();
    const input = await screen.findByRole('textbox', { name: '昵称' });

    fireEvent.change(input, { target: { value: '小林' } });
    fireEvent.blur(input);
    await waitFor(() => expect(auth.rename).toHaveBeenCalledWith('小林'));

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.blur(input);
    await waitFor(() => expect(auth.rename).toHaveBeenCalledWith('TAPIN 学习者'));
  });

  it('导出调用整包备份', async () => {
    const { storage } = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '导出' }));

    await waitFor(() => expect(storage.backup).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('备份已导出')).not.toBeNull();
  });

  it('导入整包备份时可选覆盖或合并模式', async () => {
    const { storage } = renderPage();
    storage.restore.mockImplementation(async (_payload: string, mode: string) =>
      ok('storage', {
        sourceKind: 'legacy-export' as const,
        restoredAt: 1,
        mode: mode === 'merge' ? ('merge' as const) : ('overwrite' as const),
        counts: {
          progress: 1,
          sessions: 1,
          settlements: 1,
          events: 2,
          customWords: 0,
          kbWords: 0,
          state: 1
        }
      })
    );

    await screen.findByRole('button', { name: '导出' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = { text: async () => '{"schemaVersion":2}' } as unknown as File;
    fireEvent.change(input, { target: { files: [file] } });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/校验失败时不会改动现有数据/)).not.toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: '合并导入' }));

    await waitFor(() =>
      expect(storage.restore).toHaveBeenCalledWith('{"schemaVersion":2}', 'merge')
    );
    expect(await screen.findByText('已合并导入：2 条答题记录')).not.toBeNull();
  });

  it('重置学习数据需要确认', async () => {
    const { storage } = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '重置' }));

    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '重置' }));

    await waitFor(() => expect(storage.reset).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('学习数据已重置')).not.toBeNull();
  });

  it('朗读口音与语速写回设置并同步语音服务', async () => {
    const { storage, speech } = renderPage();

    const group = await screen.findByRole('group', { name: '发音口音' });
    expect(within(group).getByRole('button', { name: '美音' }).getAttribute('aria-pressed')).toBe(
      'true'
    );

    fireEvent.click(within(group).getByRole('button', { name: '英音' }));
    await waitFor(() =>
      expect(storage.patchSettings).toHaveBeenCalledWith({
        speech: { accent: 'uk', rate: 0.92 }
      })
    );
    await waitFor(() =>
      expect(speech.configure).toHaveBeenCalledWith({ accent: 'uk', rate: 0.92 })
    );
    expect(await screen.findByText('已切换为英音')).not.toBeNull();
    expect(
      within(group).getByRole('button', { name: '英音' }).getAttribute('aria-pressed')
    ).toBe('true');

    const range = screen.getByRole('slider', { name: '朗读语速' });
    fireEvent.change(range, { target: { value: '120' } });
    fireEvent.pointerUp(range);
    await waitFor(() =>
      expect(storage.patchSettings).toHaveBeenCalledWith({
        speech: { accent: 'uk', rate: 1.2 }
      })
    );
  });
});
