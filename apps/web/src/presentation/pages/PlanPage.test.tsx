/* P-14 学习计划测试（B4）：目标步进、保存、暂停 / 重置与学习日约束。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type { PlanSaveInput, PlanView } from '../../application/contracts/plan';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { PlanPage } from './PlanPage';

afterEach(cleanup);

function planView(overrides: Partial<PlanView> = {}): PlanView {
  return {
    lang: 'ja',
    plan: {
      dictId: 'jlpt-n5',
      order: 'sequential',
      dailyNew: 10,
      dailyReview: 5,
      startDate: '2026-11-01',
      endDate: '2027-01-30',
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      paused: false
    },
    dicts: [
      { id: 'jlpt-n5', name: 'JLPT N5 核心', total: 120 },
      { id: 'jlpt-n4', name: 'JLPT N4 进阶', total: 80 }
    ],
    today: { done: 8, target: 15, pct: 53, paused: false },
    week: { days: [], target: 7, hit: 4 },
    recent: [
      {
        id: 'st-1',
        date: '2026-11-21',
        totalCount: 10,
        correctCount: 9,
        accuracy: 90,
        grade: 'A+',
        tone: 'violet'
      }
    ],
    recommendation: {
      mood: '',
      forecast: {
        total: 8,
        newCount: 3,
        reviewCount: 3,
        wrongCount: 2,
        eta: 2,
        basis: ['还没有固定习惯，先从少量开始']
      },
      primary: {
        id: 'mixed',
        title: '混合训练',
        reason: '新词、复习和错词按当前状态混合',
        why: '还没有固定习惯，先从少量开始',
        count: 8,
        eta: 2,
        difficulty: '适中',
        comp: { new: 3, review: 3, wrong: 2 }
      },
      alternates: [
        {
          id: 'consolidate',
          title: '记忆巩固',
          reason: '复习最近学过、还没稳固的词',
          why: '复习间隔按每个词自己的掌握度计算',
          count: 8,
          eta: 2,
          difficulty: '适中',
          comp: { new: 0, review: 8, wrong: 0 }
        }
      ]
    },
    ...overrides
  };
}

function englishView(): PlanView {
  return planView({
    lang: 'en',
    plan: {
      dictId: 'cefr-b1',
      order: 'random',
      dailyNew: 20,
      dailyReview: 8,
      startDate: '2026-12-01',
      endDate: '2027-03-01',
      weekdays: [1, 2, 3, 4, 5],
      paused: false
    },
    dicts: [{ id: 'cefr-b1', name: 'CEFR B1 核心', total: 200 }],
    today: { done: 2, target: 28, pct: 7, paused: false }
  });
}

function renderPage(initial: PlanView = planView()) {
  let activeLang = initial.lang;
  const views: Record<string, PlanView> = {
    ja: initial.lang === 'ja' ? initial : planView(),
    en: initial.lang === 'en' ? initial : englishView()
  };
  const library = {
    name: 'library',
    activeLang: vi.fn(async () => ok('library', { lang: activeLang })),
    setActiveLang: vi.fn(async (lang: string) => {
      activeLang = lang;
      return ok('library', { lang });
    })
  };
  const plan = {
    name: 'plan',
    view: vi.fn(async (lang: string) => ok('plan', views[lang] ?? initial)),
    save: vi.fn(async (lang: string, input: PlanSaveInput) => {
      const current = views[lang] ?? initial;
      const next = planView({
        ...current,
        plan: { ...current.plan, ...input }
      });
      views[lang] = next;
      return ok('plan', next);
    }),
    setPaused: vi.fn(async (lang: string, paused: boolean) => {
      const current = views[lang] ?? initial;
      const next = planView({ ...current, plan: { ...current.plan, paused } });
      views[lang] = next;
      return ok('plan', next);
    }),
    reset: vi.fn(async (lang: string) => {
      const next = lang === 'en' ? englishView() : planView();
      views[lang] = next;
      return ok('plan', next);
    }),
    health: vi.fn()
  };
  const services = { library, plan } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/plan']}>
        <OverlayHost>
          <PlanPage />
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { library, plan };
}

describe('PlanPage', () => {
  it('展示真实计划、今日进度与完成记录', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: '学习计划' })).not.toBeNull();
    /* 标题先于数据渲染，数据区需等待异步加载完成（全量并行时避免时序竞争）。 */
    expect(await screen.findByText('今日 8 / 15')).not.toBeNull();
    expect(screen.getByText('完成 53%')).not.toBeNull();
    expect(screen.getByText(/本周达标/)).not.toBeNull();
    expect(screen.getByText('JLPT N5 核心')).not.toBeNull();
    expect(screen.getByText('11-21')).not.toBeNull();
    expect(screen.getByText('10 题 · 正确 90%')).not.toBeNull();
  });

  it('步进目标并保存时提交当前草稿', async () => {
    const { plan } = renderPage();
    await screen.findByText('今日 8 / 15');

    fireEvent.click(screen.getByRole('button', { name: '增加新词' }));
    expect(screen.getByText('11')).not.toBeNull();
    expect(screen.getByText('5 分钟')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '保存计划' }));

    await waitFor(() =>
      expect(plan.save).toHaveBeenCalledWith(
        'ja',
        expect.objectContaining({ dailyNew: 11, dailyReview: 5, dictId: 'jlpt-n5', order: 'sequential' })
      )
    );
    expect(await screen.findByText('计划已保存，下次开始学习生效')).not.toBeNull();
  });

  it('切换语言会应用当前学习语言并展示新语言计划', async () => {
    const { library, plan } = renderPage();
    await screen.findByText('今日 8 / 15');

    fireEvent.click(screen.getByRole('button', { name: '英语' }));

    await waitFor(() => expect(library.setActiveLang).toHaveBeenCalledWith('en'));
    await waitFor(() => expect(plan.view).toHaveBeenCalledWith('en'));
    /* 语言变化后草稿应重置为英语计划，而不是保留日语目标。 */
    expect(await screen.findByText('今日 2 / 28')).not.toBeNull();
    expect(screen.getByText('CEFR B1 核心')).not.toBeNull();
    expect(screen.getByText('20')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '保存计划' }));
    await waitFor(() =>
      expect(plan.save).toHaveBeenCalledWith(
        'en',
        expect.objectContaining({ dictId: 'cefr-b1', dailyNew: 20 })
      )
    );
    expect(library.setActiveLang).toHaveBeenLastCalledWith('en');
  });

  it('采用建议数量只填入草稿，确认保存后才提交', async () => {
    const { plan } = renderPage();
    await screen.findByText('今日 8 / 15');

    expect(screen.getByText('混合训练 · 8 词 · 约 2 分钟 · 适中')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '采用建议数量' }));
    expect(await screen.findByText('已填入今日目标，确认后点击保存计划')).not.toBeNull();
    expect(plan.save).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '保存计划' }));
    await waitFor(() =>
      expect(plan.save).toHaveBeenCalledWith(
        'ja',
        expect.objectContaining({ dailyNew: 3, dailyReview: 3 })
      )
    );
  });

  it('暂停与恢复调用计划服务', async () => {
    const { plan } = renderPage();
    await screen.findByText('今日 8 / 15');

    fireEvent.click(screen.getByRole('button', { name: '暂停计划' }));
    await waitFor(() => expect(plan.setPaused).toHaveBeenCalledWith('ja', true));
    expect(await screen.findByText('计划已暂停')).not.toBeNull();
  });

  it('最后一个学习日不能被移除', async () => {
    renderPage(planView({ plan: { ...planView().plan, weekdays: [1] } }));
    await screen.findByText('今日 8 / 15');

    const day = screen.getByRole('button', { name: '一' });
    fireEvent.click(day);

    expect(await screen.findByText('至少保留一个学习日')).not.toBeNull();
    expect(day.getAttribute('aria-pressed')).toBe('true');
  });

  it('重置计划需要确认后调用服务', async () => {
    const { plan } = renderPage();
    await screen.findByText('今日 8 / 15');

    fireEvent.click(screen.getByRole('button', { name: '重置计划设置' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '重置' }));

    await waitFor(() => expect(plan.reset).toHaveBeenCalledWith('ja'));
    expect(await screen.findByText('计划已重置')).not.toBeNull();
  });
});
