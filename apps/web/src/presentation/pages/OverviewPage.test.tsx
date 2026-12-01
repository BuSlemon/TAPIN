/* 首页测试：桌面 Sketch 画板为唯一 UI，保留数据读取与启动页门控。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import { ThemeProvider } from '../theme/ThemeProvider';
import type { Services } from '../../application/contracts';
import type { LibraryHome } from '../../application/contracts/library';
import { fail, ok } from '../../shared/api';
import { OverviewPage } from './OverviewPage';

afterEach(cleanup);

const home: LibraryHome = {
  lang: 'ja',
  streak: 12,
  learned: 320,
  mastered: 210,
  totalWords: 1200,
  days: 5,
  maxCombo: 42,
  due: 7,
  today: { answered: 24, correct: 20, words: 20, newWords: 8, goal: 40 },
  recent: [],
  plan: {
    dictId: 'jlpt-n5',
    dictName: 'JLPT N5 核心',
    dailyNew: 10,
    dailyReview: 30,
    paused: false
  }
};

function renderPage(overrides?: { home?: () => Promise<unknown> }) {
  const library = {
    name: 'library',
    activeLang: vi.fn(async () => ok('library', { lang: 'ja' })),
    home: vi.fn(overrides?.home ?? (async () => ok('library', home))),
    health: vi.fn()
  };
  const services = { library } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <ThemeProvider>
        <MemoryRouter initialEntries={['/home']}>
          <OverviewPage />
        </MemoryRouter>
      </ThemeProvider>
    </ServicesProvider>
  );
  return { library };
}

describe('OverviewPage', () => {
  it('渲染桌面首页四入口并保留真实路由', async () => {
    const { library } = renderPage();

    expect(await screen.findByText('TAPIN')).not.toBeNull();

    expect(screen.getByRole('link', { name: /计划/ }).getAttribute('href')).toBe('/plan');
    expect(screen.getByRole('link', { name: /笔记/ }).getAttribute('href')).toBe('/notes');
    expect(screen.getByRole('link', { name: /复习/ }).getAttribute('href')).toBe('/review');
    expect(screen.getByRole('link', { name: '开始学习' }).getAttribute('href')).toBe('/study');

    expect(library.activeLang).toHaveBeenCalled();
    expect(library.home).toHaveBeenCalledWith('ja');
  });

  it('读取失败时展示错误与重试按钮', async () => {
    renderPage({
      home: async () => fail('library', 'E_HOME', '本地学习数据不可用')
    });

    expect(
      await screen.findByText('读取失败：E_HOME：本地学习数据不可用')
    ).not.toBeNull();
    expect(screen.getByRole('button', { name: '重试' })).not.toBeNull();
  });
});
