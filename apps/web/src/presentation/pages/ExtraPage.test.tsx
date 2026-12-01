/* P-10 EXTRA STAGE 页面测试：题面、提交、放弃与已完成状态。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ServicesProvider } from '../../app/ServicesProvider';
import type { Services } from '../../application/contracts';
import type {
  ReviewExtraResult,
  ReviewExtraView,
  ReviewSettlementView
} from '../../application/contracts/review';
import { ok } from '../../shared/api';
import { OverlayHost } from '../components/overlays/OverlayHost';
import { ExtraPage } from './ExtraPage';

afterEach(cleanup);

const settlement: ReviewSettlementView = {
  id: 'st-1',
  sessionId: 's-1',
  score: 100,
  grade: 'SSS',
  tone: 'gold',
  note: '满分',
  correctCount: 10,
  totalCount: 10,
  wrongCount: 0,
  skipped: 0,
  hintCount: 0,
  maxCombo: 10,
  accuracy: 100,
  fullCombo: true,
  expGained: 60,
  createdAt: 1,
  extraEligible: true,
  extraStatus: 'success',
  extraBonus: 1,
  extraWordId: 'ja-1'
};

function extraView(overrides: Partial<ReviewExtraView> = {}): ReviewExtraView {
  return {
    settlementId: 'st-1',
    sessionId: 's-1',
    status: 'ready',
    settled: false,
    wordId: 'ja-1',
    spelling: '挑戦',
    kana: 'ちょうせん',
    romaji: 'chousen',
    level: 'N1',
    difficulty: 'N1',
    pos: '名詞',
    primaryZh: '挑战',
    question: {
      id: 'q-extra',
      type: 'confusable',
      typeLabel: '近义辨析',
      mode: 'choice',
      promptKind: 'word',
      prompt: '挑戦',
      promptSub: '选择最接近的表达',
      question: '「挑戦」的近义表达是？',
      options: [
        { id: 'a', text: 'チャレンジ' },
        { id: 'b', text: '試験' }
      ],
      audio: false,
      audioText: null,
      hint: null,
      exampleText: ''
    },
    answerText: 'チャレンジ',
    finalScore: 100,
    finalGrade: 'SSS',
    ...overrides
  };
}

const successResult: ReviewExtraResult = {
  correct: true,
  skipped: false,
  status: 'success',
  bonus: 1,
  finalScore: 101,
  finalGrade: 'SSS+',
  answerText: 'チャレンジ',
  expGained: 60,
  wordId: 'ja-1',
  settlement: { ...settlement, score: 101, grade: 'SSS+' }
};

const skippedResult: ReviewExtraResult = {
  correct: null,
  skipped: true,
  status: 'skipped',
  bonus: 0,
  finalScore: 100,
  finalGrade: 'SSS',
  answerText: 'チャレンジ',
  expGained: 0,
  wordId: 'ja-1',
  settlement: { ...settlement, score: 100, grade: 'SSS', extraStatus: 'skipped', extraBonus: 0 }
};

function renderPage(view: ReviewExtraView = extraView()) {
  const review = {
    name: 'review',
    prepareExtra: vi.fn(async () => ok('review', view)),
    submitExtra: vi.fn(async (_id: string, input: { skipped?: boolean }) =>
      ok('review', input.skipped ? skippedResult : successResult)
    )
  };
  const services = { review } as unknown as Services;

  render(
    <ServicesProvider value={{ services, info: { scripts: 1, entries: 1, initMs: 1 } }}>
      <MemoryRouter initialEntries={['/extra/st-1']}>
        <OverlayHost>
          <Routes>
            <Route path="/extra/:id" element={<ExtraPage />} />
          </Routes>
        </OverlayHost>
      </MemoryRouter>
    </ServicesProvider>
  );
  return { review };
}

describe('ExtraPage', () => {
  it('展示追加词与单选题，提交后显示 101% / SSS+', async () => {
    const { review } = renderPage();

    expect(await screen.findByText('挑戦')).not.toBeNull();
    expect(screen.getByText('「挑戦」的近义表达是？')).not.toBeNull();
    expect(screen.getByText('N1')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'チャレンジ' }));
    fireEvent.click(screen.getByRole('button', { name: '提交作答' }));

    await waitFor(() =>
      expect(review.submitExtra).toHaveBeenCalledWith(
        'st-1',
        expect.objectContaining({ optionId: 'a', timeMs: expect.any(Number) })
      )
    );
    expect(await screen.findByText('追加题通过')).not.toBeNull();
    expect(screen.getByText('SSS+')).not.toBeNull();
    expect(screen.getByText('+60 EXP')).not.toBeNull();
  });

  it('放弃挑战需要确认并提交 skipped', async () => {
    const { review } = renderPage();
    await screen.findByText('挑戦');

    fireEvent.click(screen.getByRole('button', { name: '放弃挑战' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '放弃' }));

    await waitFor(() =>
      expect(review.submitExtra).toHaveBeenCalledWith(
        'st-1',
        expect.objectContaining({ skipped: true })
      )
    );
    expect(await screen.findByText('已放弃追加挑战')).not.toBeNull();
  });

  it('已完成的结算直接展示结果，不再提供作答', async () => {
    renderPage(
      extraView({
        status: 'success',
        settled: true,
        finalScore: 101,
        finalGrade: 'SSS+'
      })
    );

    expect(await screen.findByText('追加题通过')).not.toBeNull();
    expect(screen.getByText('SSS+')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '提交作答' })).toBeNull();
    expect(screen.getByRole('button', { name: '查看结算' })).not.toBeNull();
  });

  it('语境追加题展示带高亮的语境句，且不提前展示释义', async () => {
    const base = extraView();
    renderPage(
      extraView({
        question: {
          ...base.question,
          id: 'q-ctx',
          type: 'context',
          typeLabel: '语境理解',
          promptKind: 'sentence',
          prompt: '新しいことに挑戦する。',
          highlight: '挑戦',
          promptSub: '根据语境选择最接近的含义',
          question: '根据语境，划线部分最接近的含义是？',
          options: [
            { id: 'a', text: '挑战' },
            { id: 'b', text: '考试' }
          ],
          exampleText: '新しいことに挑戦する。'
        }
      })
    );

    expect(await screen.findByText('根据语境，划线部分最接近的含义是？')).not.toBeNull();
    expect(document.querySelector('.extra__sentence')?.textContent).toBe('新しいことに挑戦する。');
    expect(document.querySelector('mark.hl-mark')?.textContent).toBe('挑戦');
    expect(document.querySelector('.extra__def')).toBeNull();
  });

  it('未获得资格时展示错误并可重试', async () => {
    const review = {
      name: 'review',
      prepareExtra: vi.fn(async () => ({
        success: false as const,
        data: null,
        error: { code: 'EXTRA_NOT_ELIGIBLE', message: '本次成绩未获得 EXTRA STAGE 资格' },
        meta: { service: 'review', requestId: 'r1', at: 1 }
      })),
      submitExtra: vi.fn()
    };
    render(
      <ServicesProvider
        value={{ services: { review } as unknown as Services, info: { scripts: 1, entries: 1, initMs: 1 } }}
      >
        <MemoryRouter initialEntries={['/extra/st-1']}>
          <OverlayHost>
            <Routes>
              <Route path="/extra/:id" element={<ExtraPage />} />
            </Routes>
          </OverlayHost>
        </MemoryRouter>
      </ServicesProvider>
    );

    expect(await screen.findByText(/EXTRA STAGE 资格/)).not.toBeNull();
  });
});
