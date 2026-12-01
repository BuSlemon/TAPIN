/* P-09 结算面板测试（B1）：只读引擎结算、评级 / 三栏 / 判定、时间轴解锁与错词列表。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type {
  ReviewSessionItemView,
  ReviewSessionView,
  ReviewSettlementView
} from '../../../application/contracts/review';
import { ResultPanel } from './ResultPanel';

afterEach(cleanup);

function makeItem(overrides: Partial<ReviewSessionItemView>): ReviewSessionItemView {
  return {
    wordId: 'w1',
    spelling: '勉強',
    kana: 'べんきょう',
    romaji: 'benkyou',
    level: 'N5',
    pos: '名詞',
    primaryZh: '学习',
    kind: 'review',
    submitted: true,
    correct: true,
    skipped: false,
    hintUsed: false,
    answerText: '',
    question: {
      id: 'q1',
      type: 'meaning',
      typeLabel: '释义选择',
      mode: 'choice',
      promptKind: 'word',
      prompt: '勉強',
      promptSub: 'べんきょう',
      question: '请选择正确释义',
      options: [],
      audio: false,
      audioText: null,
      hint: null,
      exampleText: ''
    },
    ...overrides
  };
}

const session: ReviewSessionView = {
  id: 's1',
  lang: 'jp',
  kind: 'review',
  mode: 'due',
  dictId: 'd1',
  startAt: 0,
  finishedAt: 95_000,
  index: 3,
  total: 3,
  correctCount: 1,
  wrongCount: 1,
  skipCount: 0,
  hintCount: 1,
  combo: 0,
  maxCombo: 2,
  items: [
    makeItem({ wordId: 'w1', spelling: '勉強', correct: true }),
    makeItem({ wordId: 'w2', spelling: '運動', kana: 'うんどう', primaryZh: '运动', correct: false, answerText: '学习' }),
    makeItem({ wordId: 'w3', spelling: '旅行', submitted: false, correct: null, answerText: '' })
  ],
  settlement: null
};

const settlement: ReviewSettlementView = {
  id: 'st1',
  sessionId: 's1',
  score: 97.5,
  grade: 'S',
  tone: 'blue',
  note: '引擎结算说明',
  correctCount: 1,
  totalCount: 3,
  wrongCount: 1,
  skipped: 1,
  hintCount: 1,
  maxCombo: 2,
  accuracy: 97.5,
  fullCombo: true,
  expGained: 18,
  createdAt: 95_000,
  extraEligible: false,
  extraStatus: 'locked',
  extraBonus: 0,
  extraWordId: ''
};

function renderPanel(overrides?: { session?: ReviewSessionView; settlement?: ReviewSettlementView }) {
  const onAgain = vi.fn();
  const onWrongReview = vi.fn();
  const onExit = vi.fn();
  const onExtra = vi.fn();
  render(
    <ResultPanel
      session={overrides?.session ?? session}
      settlement={overrides?.settlement ?? settlement}
      onAgain={onAgain}
      onWrongReview={onWrongReview}
      onExit={onExit}
      onExtra={onExtra}
    />
  );
  return { onAgain, onWrongReview, onExit, onExtra };
}

describe('ResultPanel', () => {
  it('评级、三栏指标与说明全部只读引擎结算', () => {
    renderPanel();

    const grade = screen.getByText('S');
    expect(grade.getAttribute('data-tone')).toBe('blue');

    const trio = document.querySelector('.result__trio') as HTMLElement;
    expect(within(trio).getByText('正确率')).not.toBeNull();
    expect(within(trio).getByText('最大 Combo')).not.toBeNull();
    expect(within(trio).getByText('总分')).not.toBeNull();
    expect(trio.textContent).toContain('98');
    expect(trio.textContent).toContain('2');
    expect(trio.textContent).toContain('97.5');

    expect(screen.getByText('引擎结算说明')).not.toBeNull();
    expect(screen.getByText('FULL COMBO')).not.toBeNull();
    expect(screen.getByText('REVIEW')).not.toBeNull();
    expect(screen.getByText('到期复习')).not.toBeNull();
  });

  it('判定统计按题目结果区分 PERFECT / GREAT / GOOD / MISS', () => {
    renderPanel();

    const judge = document.querySelector('.result__judge') as HTMLElement;
    const rows = Array.from(judge.querySelectorAll('.result__judge-row')).map((row) =>
      (row.textContent || '').replace(/\s+/g, '')
    );
    expect(rows).toEqual(['PERFECT1', 'GREAT0', 'GOOD0', 'MISS1']);
  });

  it('时间轴未完成时锁定操作，跳过动画后解锁', () => {
    renderPanel();

    const again = screen.getByRole('button', { name: '再学一组' }) as HTMLButtonElement;
    const exit = screen.getByRole('button', { name: '返回复习列表' }) as HTMLButtonElement;
    expect(again.disabled).toBe(true);
    expect(exit.disabled).toBe(true);

    fireEvent.keyDown(window);

    expect(screen.queryByRole('button', { name: '跳过动画' })).toBeNull();
    expect((screen.getByRole('button', { name: '再学一组' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: '返回复习列表' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('错词列表只展示已提交且未判对的词，并可进入错词复习', () => {
    const { onWrongReview } = renderPanel();

    expect(screen.getByText('運動')).not.toBeNull();
    expect(screen.getByText('你的答案：学习')).not.toBeNull();
    expect(screen.queryByText('旅行')).toBeNull();

    fireEvent.keyDown(window);
    fireEvent.click(screen.getByRole('button', { name: '错词复习' }));
    expect(onWrongReview).toHaveBeenCalledTimes(1);
  });

  it('全部答对时不显示错词复习入口', () => {
    renderPanel({ session: { ...session, items: [makeItem({ wordId: 'w1', spelling: '勉強', correct: true })] } });

    expect(screen.queryByRole('button', { name: '错词复习' })).toBeNull();
    expect(screen.getByText('本组没有错词或跳过题。')).not.toBeNull();
  });

  it('统计项按引擎结算展示', () => {
    renderPanel();

    const stats = document.querySelector('.result__stats') as HTMLElement;
    expect(within(stats).getByText('最大连击')).not.toBeNull();
    expect(within(stats).getByText('2')).not.toBeNull();
    expect(within(stats).getByText('提示')).not.toBeNull();
    expect(within(stats).getByText('1')).not.toBeNull();
    expect(within(stats).getByText('用时')).not.toBeNull();
    expect(within(stats).getByText('1:35')).not.toBeNull();
    expect(within(stats).getByText('+18')).not.toBeNull();
  });

  it('满分且获得资格时提供 EXTRA STAGE 入口', () => {
    const { onExtra } = renderPanel({
      settlement: {
        ...settlement,
        score: 100,
        grade: 'SSS',
        extraEligible: true,
        extraStatus: 'available'
      }
    });

    expect(screen.getByText('今日目标达成 · 追加挑战')).not.toBeNull();
    expect(screen.getByText(/不计入今日基础词数/)).not.toBeNull();

    fireEvent.keyDown(window);
    const button = screen.getByRole('button', { name: '挑战 EXTRA' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(onExtra).toHaveBeenCalledTimes(1);
  });

  it('EXTRA 挑战成功后展示 101% 突破结果', () => {
    renderPanel({
      settlement: {
        ...settlement,
        score: 101,
        grade: 'SSS+',
        extraEligible: true,
        extraStatus: 'success',
        extraBonus: 1
      }
    });

    expect(screen.getByText('追加题通过')).not.toBeNull();
    expect(document.querySelector('.result__extra--done')?.textContent).toContain('101');
    expect(screen.queryByRole('button', { name: '挑战 EXTRA' })).toBeNull();
  });
});
