/* 学习会话展示组件测试（B1）：Combo、题头、选项状态、输入提交与反馈文案。 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type {
  ReviewAnswerResult,
  ReviewQuestionView,
  ReviewSessionItemView
} from '../../../application/contracts/review';
import {
  AnswerFeedback,
  AnswerInput,
  AnswerOption,
  ComboIndicator,
  PromptBlock,
  SessionProgress,
  SessionTopBar,
  sessionTitle
} from './SessionParts';

afterEach(cleanup);

const question: ReviewQuestionView = {
  id: 'q1',
  type: 'meaning',
  typeLabel: '释义选择',
  mode: 'choice',
  promptKind: 'word',
  prompt: '勉強',
  promptSub: 'べんきょう',
  question: '请选择正确释义',
  options: [
    { id: 'a', text: '学习' },
    { id: 'b', text: '运动' }
  ],
  audio: true,
  audioText: '勉強',
  hint: '与学习相关',
  exampleText: '毎日日本語を勉強します。'
};

const item: ReviewSessionItemView = {
  wordId: 'w1',
  spelling: '勉強',
  kana: 'べんきょう',
  romaji: 'benkyou',
  level: 'N5',
  pos: '名詞',
  primaryZh: '学习',
  kind: 'new',
  submitted: false,
  correct: null,
  skipped: false,
  hintUsed: false,
  answerText: '',
  question
};

function answerResult(overrides: Partial<ReviewAnswerResult>): ReviewAnswerResult {
  return {
    correct: false,
    skipped: false,
    correctAnswer: '学习',
    hintUsed: false,
    combo: 0,
    maxCombo: 0,
    masteryBefore: 1,
    masteryAfter: 2,
    dueAt: 0,
    intervalDays: 1,
    expGained: 6,
    index: 1,
    finished: false,
    analysis: null,
    settlement: null,
    session: {
      id: 's1',
      lang: 'jp',
      kind: 'new',
      mode: 'new',
      dictId: 'd1',
      startAt: 0,
      finishedAt: null,
      index: 1,
      total: 2,
      correctCount: 0,
      wrongCount: 1,
      skipCount: 0,
      hintCount: 0,
      combo: 0,
      maxCombo: 0,
      items: [item],
      settlement: null
    },
    ...overrides
  };
}

describe('ComboIndicator', () => {
  it('展示 Combo 数值并在 0 时标记归零', () => {
    const { rerender } = render(<ComboIndicator combo={0} />);
    expect(screen.getByText('0')).not.toBeNull();
    expect(document.querySelector('.quiz-head__combo')?.getAttribute('data-zero')).toBe('true');

    rerender(<ComboIndicator combo={7} />);
    expect(screen.getByText('7')).not.toBeNull();
    expect(document.querySelector('.quiz-head__combo')?.getAttribute('data-zero')).toBeNull();
  });
});

describe('SessionTopBar', () => {
  it('展示模式标题与 Combo，返回按钮可点击', () => {
    const onExit = vi.fn();
    render(<SessionTopBar label="新词学习" combo={3} onExit={onExit} />);
    expect(screen.getByText('新词学习')).not.toBeNull();
    expect(screen.getByText('3')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '退出学习' }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it('按会话类型拼出标题', () => {
    expect(sessionTitle({ mode: 'new', kind: 'new' })).toBe('新词学习 · 新词');
    expect(sessionTitle({ mode: 'wrong', kind: 'review' })).toBe('错题重练 · 复习');
    expect(sessionTitle({ mode: 'queue', kind: 'review' })).toBe('笔记队列 · 复习');
  });
});

describe('SessionProgress', () => {
  it('按百分比推进进度条并显示题号', () => {
    render(<SessionProgress value={3} max={6} position={4} total={6} />);
    const bar = screen.getByRole('progressbar', { name: '本组进度' });
    expect(bar.getAttribute('aria-valuenow')).toBe('50');
    expect(screen.getByText('第 4 / 6 题')).not.toBeNull();
  });

  it('总量为 0 时不除零', () => {
    render(<SessionProgress value={0} max={0} position={1} total={1} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');
  });
});

describe('PromptBlock', () => {
  it('语境题按引擎给出的词形高亮整句', () => {
    const { container } = render(
      <PromptBlock
        question={{
          ...question,
          promptKind: 'sentence',
          prompt: '毎日日本語を勉強します。',
          highlight: '勉強',
          question: '根据语境，划线部分最接近的含义是？'
        }}
      />
    );
    expect(container.querySelector('.quiz__prompt')?.textContent).toBe('毎日日本語を勉強します。');
    expect(container.querySelector('mark.hl-mark')?.textContent).toBe('勉強');
  });

  it('没有高亮目标时原样输出题干', () => {
    const { container } = render(<PromptBlock question={question} />);
    expect(container.querySelector('mark')).toBeNull();
    expect(container.querySelector('.quiz__prompt')?.textContent).toBe('勉強');
  });
});

describe('AnswerOption', () => {
  it('渲染序号与文本，并按状态附加类名', () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <AnswerOption option={{ id: 'a', text: '学习' }} index={0} state="correct" disabled onSelect={onSelect} />
    );
    const button = screen.getByRole('button', { name: /A学习/ });
    expect(button.className).toContain('is-correct');
    expect((button as HTMLButtonElement).disabled).toBe(true);

    rerender(
      <AnswerOption option={{ id: 'b', text: '运动' }} index={1} state="idle" disabled={false} onSelect={onSelect} />
    );
    const idle = screen.getByRole('button', { name: /B运动/ });
    expect(idle.className).not.toContain('is-');
    fireEvent.click(idle);
    expect(onSelect).toHaveBeenCalledWith('b');
  });
});

describe('AnswerInput', () => {
  it('空输入禁用提交，填写后回车提交', () => {
    const onSubmit = vi.fn();
    const { rerender } = render(<AnswerInput value="  " disabled={false} onChange={() => {}} onSubmit={onSubmit} />);
    expect((screen.getByRole('button', { name: '提交' }) as HTMLButtonElement).disabled).toBe(true);

    rerender(<AnswerInput value="べんきょう" disabled={false} onChange={() => {}} onSubmit={onSubmit} />);
    fireEvent.submit(document.querySelector('form')!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('反馈期间禁用输入与提交', () => {
    render(<AnswerInput value="学习" disabled onChange={() => {}} onSubmit={() => {}} />);
    expect((screen.getByRole('textbox') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '提交' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('AnswerFeedback', () => {
  it('跳过时展示跳过文案与正确答案', () => {
    render(<AnswerFeedback result={answerResult({ skipped: true })} exampleText="" onNext={() => {}} />);
    expect(screen.getByText('已跳过')).not.toBeNull();
    expect(screen.getByText('正确答案：学习')).not.toBeNull();
    expect(screen.getByRole('button', { name: '下一题' })).not.toBeNull();
  });

  it('连击与提示徽标按引擎反馈展示', () => {
    render(
      <AnswerFeedback
        result={answerResult({ correct: true, combo: 4, hintUsed: true, expGained: 12, intervalDays: 3 })}
        exampleText="毎日日本語を勉強します。"
        onNext={() => {}}
      />
    );
    expect(screen.getByText('回答正确')).not.toBeNull();
    expect(screen.getByText('COMBO 4')).not.toBeNull();
    expect(screen.getByText('已用提示')).not.toBeNull();
    expect(screen.getByText('+12')).not.toBeNull();
    expect(screen.getByText('3 天后')).not.toBeNull();
    expect(screen.getByText(/毎日日本語を勉強します。/)).not.toBeNull();
  });

  it('反馈例句按目标词高亮', () => {
    const { container } = render(
      <AnswerFeedback
        result={answerResult({ correct: true })}
        exampleText="毎日日本語を勉強します。"
        highlight="勉強"
        onNext={() => {}}
      />
    );
    expect(container.querySelector('.feedback__example mark.hl-mark')?.textContent).toBe('勉強');
  });

  it('最后一题按钮显示查看结算', () => {
    render(<AnswerFeedback result={answerResult({ correct: true, finished: true })} exampleText="" onNext={() => {}} />);
    expect(screen.getByRole('button', { name: '查看结算' })).not.toBeNull();
  });
});
