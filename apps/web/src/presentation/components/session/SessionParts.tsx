/**
 * 学习会话展示组件（B1）。
 * 对应组件契约：C-30 SessionTopBar / C-31 SessionProgress / C-32 PromptBlock /
 * C-33 WordStage / C-34 AnswerOption / C-35 AnswerInput / C-36 AnswerFeedback / C-37 ComboIndicator。
 * 这些组件只渲染引擎给出的题目、反馈与 Combo，不判断对错、不计算分数与调度。
 */

import type { FormEvent, ReactNode } from 'react';
import type {
  ReviewAnswerResult,
  ReviewMode,
  ReviewQuestionView,
  ReviewSessionItemView
} from '../../../application/contracts/review';
import { SentenceAnalysisPanel } from '../sentence/SentenceAnalysis';
import { HighlightedText } from '../sentence/HighlightedText';
import { cx } from '../ui/primitives';

export const REVIEW_MODE_LABEL: Record<ReviewMode, string> = {
  due: '到期复习',
  new: '新词学习',
  weak: '薄弱强化',
  wrong: '错题重练',
  starred: '收藏复习',
  queue: '笔记队列'
};

export function sessionTitle(session: { mode: ReviewMode; kind: 'new' | 'review' }): string {
  return `${REVIEW_MODE_LABEL[session.mode]} · ${session.kind === 'new' ? '新词' : '复习'}`;
}

/* ---------------- C-37 ComboIndicator ---------------- */

export function ComboIndicator({ combo }: { combo: number }) {
  return (
    <div className="quiz-head__combo" data-zero={combo <= 0 ? 'true' : undefined}>
      <span>COMBO</span>
      <strong key={combo}>{combo}</strong>
    </div>
  );
}

/* ---------------- C-30 SessionTopBar ---------------- */

export function SessionTopBar({
  label,
  combo,
  onExit,
}: {
  label: ReactNode;
  combo: number;
  onExit: () => void;
}) {
  return (
    <div className="quiz-head">
      <button type="button" className="quiz-back" onClick={onExit} aria-label="退出学习">
        <span aria-hidden="true">←</span>
      </button>
      <p className="quiz-head__label">{label}</p>
      <ComboIndicator combo={combo} />
    </div>
  );
}

/* ---------------- C-31 SessionProgress ---------------- */

export function SessionProgress({
  value,
  max,
  position,
  total
}: {
  value: number;
  max: number;
  position: number;
  total: number;
}) {
  const percent = max > 0 ? Math.round((Math.min(value, max) / max) * 100) : 0;
  return (
    <div className="quiz-foot">
      <span className="quiz-foot__count">
        第 {position} / {total} 题
      </span>
      <div
        className="quiz-bar"
        role="progressbar"
        aria-label="本组进度"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/* ---------------- C-32 PromptBlock ---------------- */

export function PromptBlock({ question }: { question: ReviewQuestionView }) {
  return (
    <>
      <p className="quiz__question">{question.question}</p>
      <p className="quiz__prompt" data-kind={question.promptKind}>
        <HighlightedText text={question.prompt} highlight={question.highlight} />
      </p>
      {question.promptSub ? <p className="quiz__prompt-sub">{question.promptSub}</p> : null}
    </>
  );
}

/* ---------------- C-33 WordStage ---------------- */

export function WordStage({
  item,
  children,
}: {
  item: ReviewSessionItemView;
  children: ReactNode;
}) {
  const { question } = item;
  return (
    <section className="quiz-stage">
      <div className="quiz__card">
        <div className="quiz__meta">
          <span className="badge badge--brand">{question.typeLabel}</span>
          <span className="badge">{item.kind === 'new' ? '新词' : '复习'}</span>
          {item.level ? <span className="badge">{item.level}</span> : null}
        </div>
        <PromptBlock question={question} />
      </div>
      {children}
    </section>
  );
}

/* ---------------- C-34 AnswerOption ---------------- */

export type AnswerOptionState = 'idle' | 'correct' | 'wrong' | 'dim';

export function AnswerOption({
  option,
  index,
  state,
  disabled,
  onSelect,
}: {
  option: { id: string; text: string };
  index: number;
  state: AnswerOptionState;
  disabled: boolean;
  onSelect: (optionId: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        className={cx('option', state !== 'idle' && `is-${state}`)}
        data-sfx="none"
        disabled={disabled}
        onClick={() => onSelect(option.id)}
      >
        <span className="option__index">{String.fromCharCode(65 + index)}</span>
        <span className="option__text">{option.text}</span>
      </button>
    </li>
  );
}

/* ---------------- C-35 AnswerInput ---------------- */

export function AnswerInput({
  value,
  disabled,
  onChange,
  onSubmit,
}: {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim() || disabled) return;
    onSubmit();
  };

  return (
    <form className="quiz__input-row" onSubmit={submit}>
      <input
        className="search__input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="输入答案后回车提交"
        disabled={disabled}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <button type="submit" className="btn btn--primary" disabled={disabled || !value.trim()}>
        提交
      </button>
    </form>
  );
}

/* ---------------- C-36 AnswerFeedback ---------------- */

export function AnswerFeedback({
  result,
  exampleText,
  highlight,
  onNext,
}: {
  result: ReviewAnswerResult;
  exampleText: string;
  highlight?: string;
  onNext: () => void;
}) {
  return (
    <section
      className={
        'panel feedback ' +
        (result.skipped ? 'feedback--skip' : result.correct ? 'feedback--correct' : 'feedback--wrong')
      }
      role="status"
    >
      <div className="feedback__head">
        <p className="feedback__verdict">
          {result.skipped ? '已跳过' : result.correct ? '回答正确' : '回答错误'}
        </p>
        {result.hintUsed ? <span className="badge badge--warn">已用提示</span> : null}
        {result.combo > 1 ? <span className="badge badge--brand">COMBO {result.combo}</span> : null}
      </div>

      {!result.correct ? (
        <p className="feedback__answer">正确答案：{result.correctAnswer || '—'}</p>
      ) : null}

      <div className="feedback__stats">
        <span>
          掌握度{' '}
          <strong>
            {result.masteryBefore} → {result.masteryAfter}
          </strong>
        </span>
        <span>
          经验 <strong>+{result.expGained}</strong>
        </span>
        <span>
          下次复习 <strong>{result.intervalDays} 天后</strong>
        </span>
      </div>

      {result.analysis ? (
        <SentenceAnalysisPanel analysis={result.analysis} />
      ) : exampleText ? (
        <p className="feedback__example">
          例句：<HighlightedText text={exampleText} highlight={highlight} />
        </p>
      ) : null}

      <button type="button" className="btn btn--primary" onClick={onNext}>
        {result.finished ? '查看结算' : '下一题'}
      </button>
    </section>
  );
}
