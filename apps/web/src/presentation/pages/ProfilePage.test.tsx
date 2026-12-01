/* P-15 我的测试（B4）：资料、段位 / EXP、统计摘要、入口与成就状态。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type { ProfileView } from '../../application/contracts/stats';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { ProfilePage } from './ProfilePage';

afterEach(cleanup);

const profile: ProfileView = {
  name: '小林',
  lang: 'ja',
  exp: 420,
  rank: { name: '进阶', color: 'violet', exp: 420, nextAt: 600, pct: 0.55 },
  streak: 3,
  learnedCount: 40,
  masteredCount: 12,
  learningDays: 9,
  todayAccuracy: 86,
  todayTotal: 7,
  week: [
    { key: '2026-11-17', label: '一', count: 4, today: false },
    { key: '2026-11-18', label: '二', count: 0, today: false },
    { key: '2026-11-19', label: '三', count: 6, today: false },
    { key: '2026-11-20', label: '四', count: 2, today: false },
    { key: '2026-11-21', label: '五', count: 7, today: true }
  ],
  grades: [
    { grade: 'SSS', count: 1, tone: 'gold' },
    { grade: 'A', count: 2, tone: 'violet' }
  ],
  achievements: [
    { id: 'first-session', name: '第一课', desc: '完成第一次正式学习', icon: '★', unlocked: true },
    { id: 'streak-7', name: '一周不辍', desc: '连续学习 7 天', icon: 'Ⅶ', unlocked: false }
  ]
};

function renderPage(data: ProfileView = profile) {
  let currentLang = 'ja';
  const library = {
    name: 'library',
    activeLang: vi.fn(async () => ok('library', { lang: currentLang })),
    setActiveLang: vi.fn(async (lang: string) => {
      currentLang = lang;
      return ok('library', { lang });
    })
  };
  const stats = {
    name: 'stats',
    overview: vi.fn(),
    profile: vi.fn(async (lang: string) =>
      ok('stats', lang === 'ja' ? data : { ...data, lang: 'en', learnedCount: 5 })
    ),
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
  const services = { library, stats, platform } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/profile']}>
        <OverlayHost>
          <ProfilePage />
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { library, stats };
}

describe('ProfilePage', () => {
  it('展示昵称、段位、EXP 与今日正确率', async () => {
    renderPage();

    expect(await screen.findByText('小林')).not.toBeNull();
    expect(screen.getByText('进阶 · 420 EXP')).not.toBeNull();
    expect(screen.getByText('距离下一段位 180 EXP')).not.toBeNull();
    expect(screen.getByText('今日正确率 · 7 题')).not.toBeNull();
    expect(screen.getByText('连续天数')).not.toBeNull();
    expect(screen.getByText('正式掌握')).not.toBeNull();
    expect(screen.getByText('SSS ×1 · A ×2')).not.toBeNull();
  });

  it('入口指向统计、计划与设置', async () => {
    renderPage();
    await screen.findByText('小林');

    expect(screen.getByRole('link', { name: /详细统计/ }).getAttribute('href')).toBe('/stats');
    expect(screen.getByRole('link', { name: /学习计划/ }).getAttribute('href')).toBe('/plan');
    expect(
      screen.getByText('资料 · 音效 · 视觉 · 数据').closest('a')?.getAttribute('href')
    ).toBe('/settings');
  });

  it('成就按本地解锁状态区分', async () => {
    renderPage();
    await screen.findByText('小林');

    const unlocked = screen.getByTitle('完成第一次正式学习');
    expect(unlocked.getAttribute('data-unlocked')).toBe('true');
    const locked = screen.getByTitle('连续学习 7 天');
    expect(locked.getAttribute('data-unlocked')).toBeNull();
  });

  it('切换语言调用 setActiveLang 并重新读取档案', async () => {
    const { library, stats } = renderPage();
    await screen.findByText('小林');

    const group = screen.getByRole('group', { name: '选择学习语言' });
    fireEvent.click(screen.getByRole('button', { name: '英语' }));
    expect(group).not.toBeNull();

    expect(library.setActiveLang).toHaveBeenCalledWith('en');
    await waitFor(() => expect(stats.profile).toHaveBeenCalledWith('en'));
  });
});
