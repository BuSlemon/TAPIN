/* 复习页测试（P-08）：权重与统计全部留在后台，界面只生成三张计划卡片；
 * location.state 负责选中语言与计划，带 mode 进入时会先探查未完成会话再自动开局。
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type { ReviewSessionView } from '../../application/contracts/review';
import { ok } from '../../shared/api';
import { ReviewPage } from './ReviewPage';

/* 会话界面由 StudySession 自己的测试覆盖，这里只关心入口契约。 */
vi.mock('../components/session/StudySession', () => ({
  StudySession: () => <div data-testid="study-session" />
}));

afterEach(cleanup);

const session: ReviewSessionView = {
  id: 's-en',
  lang: 'en',
  kind: 'review',
  mode: 'queue',
  dictId: 'cefr-b1',
  startAt: 1_700_000_000_000,
  finishedAt: null,
  index: 0,
  total: 0,
  correctCount: 0,
  wrongCount: 0,
  skipCount: 0,
  hintCount: 0,
  combo: 0,
  maxCombo: 0,
  items: [],
  settlement: null
};

function renderPage(options: { state?: Record<string, unknown> } = {}) {
  const review = {
    name: 'review' as const,
    active: vi.fn(async () => ok('review', null)),
    start: vi.fn(async () => ok('review', { session, resumed: false }))
  };
  const services = { review } as unknown as Services;
  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter
        initialEntries={[
          { pathname: '/review', state: options.state ?? { lang: 'ja' } }
        ]}
      >
        <ReviewPage />
      </MemoryRouter>
    </ServicesProvider>
  );
  return review;
}

describe('ReviewPage 三张计划卡片', () => {
  it('只生成复习错题 / 复习单词 / 复习笔记，不显示权重与统计', async () => {
    renderPage();

    expect(await screen.findByText('复习错题')).not.toBeNull();
    expect(screen.getByText('复习单词')).not.toBeNull();
    expect(screen.getByText('复习笔记')).not.toBeNull();
    expect(screen.getAllByRole('button')).toHaveLength(5); /* 3 张计划卡 + 2 个语言 */
    expect(screen.queryByText(/权重/)).toBeNull();
    expect(screen.queryByText(/统计/)).toBeNull();
  });

  it('点击计划卡片时按当前语言开始对应模式', async () => {
    const review = renderPage();

    const card = (await screen.findByText('复习笔记')).closest('button');
    expect(card).not.toBeNull();
    fireEvent.click(card as HTMLButtonElement);

    await waitFor(() =>
      expect(review.start).toHaveBeenCalledWith('ja', { mode: 'queue' })
    );
    expect(await screen.findByTestId('study-session')).not.toBeNull();
  });

  it('location.state 的 queue 模式按英语先探查未完成会话再自动开局', async () => {
    const review = renderPage({ state: { mode: 'queue', lang: 'en' } });

    await waitFor(() => expect(review.start).toHaveBeenCalledWith('en', { mode: 'queue' }));
    expect(review.active).toHaveBeenCalledWith('en');
    expect(await screen.findByTestId('study-session')).not.toBeNull();
  });
});
