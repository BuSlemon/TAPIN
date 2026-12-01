/**
 * 通用学习会话运行器（B1）。
 * 题目、判分、Combo、掌握度与调度全部来自 ReviewService；本组件只负责交互编排。
 * 退出时已答记录已写入 Dexie，再次进入会由服务层恢复同一会话。
 */

import { useRef, useState } from 'react';
import { useServices } from '../../../app/ServicesProvider';
import { unwrap } from '../../../shared/api';
import { useSfx } from '../../hooks/useSfx';
import type {
  ReviewAnswerInput,
  ReviewAnswerResult,
  ReviewSessionItemView,
  ReviewSessionView
} from '../../../application/contracts/review';
import {
  AnswerFeedback,
  AnswerInput,
  AnswerOption,
  REVIEW_MODE_LABEL,
  SessionProgress,
  SessionTopBar,
  WordStage,
  type AnswerOptionState
} from './SessionParts';
import { QuizScreen } from './QuizScreen';

export interface SessionRunnerProps {
  initialSession: ReviewSessionView;
  onExit: () => void;
  /** 完成或提前结束时由页面跳转结算，不在会话内自行计算评级。 */
  onFinished: (session: ReviewSessionView) => void;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function SessionRunner({ initialSession, onExit, onFinished }: SessionRunnerProps) {
  const { services } = useServices();
  const sfx = useSfx();
  const [session, setSession] = useState(initialSession);
  const [answered, setAnswered] = useState<ReviewSessionItemView | null>(null);
  const [feedback, setFeedback] = useState<ReviewAnswerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [choiceId, setChoiceId] = useState<string | null>(null);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [stageSeq, setStageSeq] = useState(0);
  const startedAt = useRef(Date.now());

  const current = session.items[session.index];
  const shown = feedback && answered ? answered : current;
  const finished = session.finishedAt !== null;

  const resetForNext = () => {
    setFeedback(null);
    setAnswered(null);
    setChoiceId(null);
    setInputText('');
    setHintOpen(false);
    setError(null);
    setConfirmFinish(false);
    setStageSeq((value) => value + 1);
    startedAt.current = Date.now();
  };

  const submit = async (input: ReviewAnswerInput) => {
    if (!current || busy || feedback || finished) return;
    setBusy(true);
    setError(null);
    setAnswered(current);
    try {
      const result = unwrap(
        await services.review.answer(session.id, session.index, {
          ...input,
          hintUsed: hintOpen || input.hintUsed === true,
          timeMs: Date.now() - startedAt.current
        })
      );
      setFeedback(result);
      setSession(result.session);
      if (result.correct) {
        sfx?.play('combo', result.session.combo);
        sfx?.haptic([10]);
      } else {
        sfx?.play('wrong');
        sfx?.haptic([16, 40, 16]);
      }
    } catch (err) {
      setAnswered(null);
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  };

  const finishEarly = async () => {
    if (busy || feedback || finished) return;
    if (!confirmFinish) {
      setConfirmFinish(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const view = unwrap(await services.review.finish(session.id));
      setSession(view);
      setAnswered(null);
      setFeedback(null);
      if (view.settlement) {
        onFinished(view);
      } else {
        setError('结算尚未生成，请继续完成作答。');
      }
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
      setConfirmFinish(false);
    }
  };

  const next = () => {
    if (!feedback) return;
    if (feedback.finished) {
      onFinished(feedback.session);
      return;
    }
    resetForNext();
  };

  if (!feedback && session.settlement) {
    return (
      <section className="panel panel--muted">
        <p className="state-line">本组会话已经完成，结算由学习引擎生成。</p>
        <button type="button" className="btn btn--primary" onClick={() => onFinished(session)}>
          查看结算
        </button>
      </section>
    );
  }

  if (!shown) {
    return (
      <section className="panel panel--muted">
        <p className="state-line">本次会话没有可作答的题目。</p>
        <button type="button" className="btn" onClick={onExit}>
          返回
        </button>
      </section>
    );
  }

  const question = shown.question;
  const answeredCount = feedback ? feedback.index + 1 : session.index;
  const position = Math.min(answeredCount + (feedback ? 0 : 1), session.total);

  const optionState = (optionId: string, optionText: string): AnswerOptionState => {
    if (!feedback) return 'idle';
    if (optionText === feedback.correctAnswer) return 'correct';
    if (optionId === choiceId) return 'wrong';
    return 'dim';
  };

  return (
    <QuizScreen
      head={
        <>
          <SessionTopBar
            label={REVIEW_MODE_LABEL[session.mode]}
            combo={session.combo}
            onExit={onExit}
          />
          <SessionProgress
            value={answeredCount}
            max={session.total}
            position={position}
            total={session.total}
          />
        </>
      }
      dock={
        question.mode === 'choice' ? (
          <ul className="quiz__options" key={stageSeq}>
            {question.options.map((option, index) => (
              <AnswerOption
                key={option.id}
                option={option}
                index={index}
                state={optionState(option.id, option.text)}
                disabled={busy || !!feedback}
                onSelect={(optionId) => {
                  setChoiceId(optionId);
                  void submit({ optionId });
                }}
              />
            ))}
          </ul>
        ) : (
          <AnswerInput
            value={inputText}
            disabled={busy || !!feedback}
            onChange={setInputText}
            onSubmit={() => void submit({ text: inputText })}
          />
        )
      }
    >
      <WordStage key={stageSeq} item={shown}>
        {!feedback ? (
          <div className="quiz__actions">
            <button
              type="button"
              className="btn"
              onClick={() => setHintOpen(true)}
              disabled={!question.hint || hintOpen || busy}
            >
              {hintOpen ? '提示已展开' : '提示'}
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => void submit({ skipped: true })}
              disabled={busy}
            >
              跳过
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => void finishEarly()}
              disabled={busy}
            >
              {confirmFinish ? '确认结束？' : '提前结束'}
            </button>
          </div>
        ) : null}

        {hintOpen && question.hint ? <p className="quiz__hint">提示：{question.hint}</p> : null}
      </WordStage>

      {feedback ? (
        <AnswerFeedback
          result={feedback}
          exampleText={question.exampleText}
          highlight={question.highlight}
          onNext={next}
        />
      ) : null}

      {error ? <p className="quiz-error">{error}</p> : null}
    </QuizScreen>
  );
}
