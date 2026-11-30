/* P-13 统计页测试（B4）：今日口径、趋势、评级 / 题型分布、结算与语言切换。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type { StatsOverview } from '../../application/contracts/stats';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { StatsPage } from './StatsPage';

afterEach(cleanup);

function overview(overrides: Partial<StatsOverview> = {}): StatsOverview {
  return {
    lang: 'ja',
    dayKey: '2026-11-21',
    streak: 3,
    exp: 420,
    rank: { name: '进阶', color: 'violet', exp: 420, nextAt: 600, pct: 0.55 },
    learnedCount: 40,
    masteredCount: 12,
    totalWords: 120,
    learningDays: 9,
    today: { total: 7, correct: 6, wrong: 1, newWords: 4, reviewWords: 3, accuracy: 86 },
    week: [
      { key: '2026-11-15', label: '11/15', count: 10, today: false },
      { key: '2026-11-16', label: '11/16', count: 5, today: false },
      { key: '2026-11-17', label: '11/17', count: 0, today: false },
      { key: '2026-11-18', label: '11/18', count: 8, today: false },
      { key: '2026-11-19', label: '11/19', count: 12, today: false },
      { key: '2026-11-20', label: '11/20', count: 4, today: false },
      { key: '2026-11-21', label: '11/21', count: 7, today: true }
    ],
    grades: [
      { grade: 'SSS+', count: 0, tone: 'rainbow' },
      { grade: 'SSS', count: 1, tone: 'gold' },
      { grade: 'S', count: 2, tone: 'cyan' },
      { grade: 'A', count: 3, tone: 'violet' },
      { grade: 'D', count: 1, tone: 'dim' }
    ],
    types: [
      { type: 'meaning', label: '单词选释义', total: 20, correct: 18, accuracy: 90 },
      { type: 'spelling', label: '拼写挑战', total: 6, correct: 3, accuracy: 50 }
    ],
    dicts: [
      { id: 'jlpt-n5', name: 'JLPT N5 核心', kind: '分级', total: 100, learned: 40, mastered: 12, rate: 12 }
    ],
    settlements: [
      {
        id: 'st-1',
        date: '2026-11-21',
        kind: 'new',
        score: 91.2,
        grade: 'A+',
        tone: 'violet',
        maxCombo: 8,
        totalCount: 10,
        correctCount: 9,
        fullCombo: false,
        createdAt: 1
      }
    ],
    maxCombo: 8,
    fullCombos: 0,
    extraSuccess: 0,
    notif: {
      todayPushed: 2,
      todayAnswered: 1,
      allPushed: 20,
      allAnswered: 12,
      timeMs: 0,
      contacted: 10,
      converted: 4,
      rate: 40,
      accuracy: 75
    },
    ...overrides
  };
}

function renderPage(data: StatsOverview = overview()) {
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
    overview: vi.fn(async (lang: string) =>
      ok('stats', lang === 'ja' ? data : overview({ ...overview(), lang: 'en', learnedCount: 3 }))
    ),
    profile: vi.fn(),
    health: vi.fn()
  };
  const services = { library, stats } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/stats']}>
        <OverlayHost>
          <StatsPage />
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { library, stats };
}

describe('StatsPage', () => {
  it('展示今日正确率、累计学习与四格概览', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: '统计' })).not.toBeNull();
    expect(screen.getByText('正式正确率 · 6 / 7')).not.toBeNull();
    expect(screen.getByText('累计学习 · 进阶')).not.toBeNull();
    expect(screen.getByText('已学词 / 总量')).not.toBeNull();
    expect(screen.getByText('今日新词答对')).not.toBeNull();
    expect(screen.getByText('今日复习答对')).not.toBeNull();
  });

  it('按真实数据渲染词库分布、近 7 日、评级与题型', async () => {
    renderPage();

    expect(await screen.findByText('近 7 日')).not.toBeNull();
    expect(screen.getByText('JLPT N5 核心')).not.toBeNull();
    expect(screen.getByText('40/100')).not.toBeNull();
    expect(screen.getByText('峰值 12 题 · 今日 7 题')).not.toBeNull();
    expect(screen.getByText('单词选释义')).not.toBeNull();
    expect(screen.getByText('90%')).not.toBeNull();
    expect(screen.getByText('拼写挑战')).not.toBeNull();
    // 评级分布只展示出现过的档位。
    expect(screen.queryByText('SSS+')).toBeNull();
    expect(screen.getByText('SSS')).not.toBeNull();
    expect(screen.getByText('91.2% · 正式')).not.toBeNull();
  });

  it('切换语言会写入全局语言并重新查询', async () => {
    const { library, stats } = renderPage();
    await screen.findByText('JLPT N5 核心');

    const group = screen.getByRole('group', { name: '选择统计语言' });
    fireEvent.click(within(group).getByRole('button', { name: '英语' }));

    expect(library.setActiveLang).toHaveBeenCalledWith('en');
    await waitFor(() => expect(stats.overview).toHaveBeenCalledWith('en'));
  });

  it('没有结算与题型记录时展示空态', async () => {
    renderPage(
      overview({
        grades: [{ grade: 'SSS', count: 0, tone: 'gold' }],
        types: [],
        settlements: [],
        dicts: []
      })
    );

    expect(await screen.findByText('还没有结算成绩')).not.toBeNull();
    expect(screen.getByText('还没有答题记录')).not.toBeNull();
    expect(screen.getByText('词库索引为空')).not.toBeNull();
    expect(screen.getByText('还没有结算记录')).not.toBeNull();
  });
});
