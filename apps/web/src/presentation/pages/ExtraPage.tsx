/* P-10 EXTRA STAGE（B1 补充）：1 道高难度追加题。
 * 选词与题面来自 review.prepareExtra()（域层 pickExtraWord 选出），
 * 判分、101% 上限、SSS+ 与 EXP 由 review.submitExtra() 统一处理；页面不重算评级。
 */

import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type {
  ReviewExtraResult,
  ReviewExtraView
} from '../../application/contracts/review';
import { PageState } from '../components/PageState';
import { QuizScreen } from '../components/session/QuizScreen';
import { HighlightedText } from '../components/sentence/HighlightedText';
import { useOverlay } from '../components/overlays/OverlayHost';
import { Button } from '../components/ui/primitives';
import { PageShell } from '../components/shell/AppShell';
import { useAsync } from '../hooks/useAsync';
import { useSfx } from '../hooks/useSfx';

function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

function ExtraBody({
  data,
  onActiveChange
}: {
  data: ReviewExtraView;
  /** 答题态切换到固定骨架；结算态恢复普通滚动页面。 */
  onActiveChange?: (active: boolean) => void;
}) {
  const { services } = useServices();
  const navigate = useNavigate();
  const overlay = useOverlay();
  const sfx = useSfx();
  const startedAt = useRef(Date.now());
  const entered = useRef(false);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<ReviewExtraResult | null>(null);
  const [busy, setBusy] = useState(false);

  const question = data.question;
  const choice = question.mode === 'choice';
  const doneStatus =
    data.status === 'success' || data.status === 'failed' || data.status === 'skipped';
  const finished = result !== null || doneStatus || data.settled;

  /* 进入追加题时播放一次启动音；已结算的回访不重复播放。 */
  useEffect(() => {
    if (entered.current || finished) return;
    entered.current = true;
    sfx?.play('extra');
  }, [finished, sfx]);

  useEffect(() => {
    onActiveChange?.(!finished);
  }, [finished, onActiveChange]);

  async function send(skipped: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const payload = skipped
        ? { skipped: true, timeMs: Date.now() - startedAt.current }
        : choice
          ? { optionId: answer, timeMs: Date.now() - startedAt.current }
          : { text: answer.trim(), timeMs: Date.now() - startedAt.current };
      const next = unwrap(await services.review.submitExtra(data.settlementId, payload));
      setResult(next);
      if (next.correct === true) {
        sfx?.play('fullCombo');
        sfx?.haptic([14, 30, 14, 30, 22]);
      } else if (next.correct === false) {
        sfx?.play('wrong');
        sfx?.haptic([20, 50, 20]);
      }
    } catch (err) {
      overlay.open(
        'extra-error',
        <p className="extra__message">{err instanceof Error ? err.message : '提交失败'}</p>,
        { title: 'EXTRA STAGE' }
      );
    } finally {
      setBusy(false);
    }
  }

  function confirmSkip() {
    overlay.open(
      'extra-skip',
      <div className="extra__confirm">
        <p>放弃后保留本次正式成绩，不再获得追加分。</p>
        <div className="extra__confirm-actions">
          <Button variant="ghost" onClick={overlay.close}>
            继续挑战
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              overlay.close();
              send(true);
            }}
          >
            放弃
          </Button>
        </div>
      </div>,
      { title: '放弃 EXTRA STAGE？' }
    );
  }

  const finalScore = result?.finalScore ?? data.finalScore;
  const finalGrade = result?.finalGrade ?? data.finalGrade;
  const status = result?.status ?? data.status;

  if (finished) {
    return (
      <div className="extra">
        <div className="extra__bar">
          <Link className="extra__back" to={`/result/${data.sessionId}`}>
            ← 返回结算
          </Link>
          <span className="extra__tag">EXTRA STAGE</span>
          <span className="extra__diff">{data.difficulty}</span>
        </div>

        <section
          className="extra__result"
          data-status={status}
          aria-label="EXTRA STAGE 结果"
        >
          <span className="badge badge--brand">EXTRA STAGE</span>
          <p className="extra__result-title">
            {status === 'success'
              ? '追加题通过'
              : status === 'skipped'
                ? '已放弃追加挑战'
                : '追加题未通过'}
          </p>
          <p className="extra__result-score">
            {formatScore(finalScore)}
            <i>%</i>
            <b>{finalGrade}</b>
          </p>
          <p className="extra__result-note">
            {status === 'success'
              ? '已突破 100% 上限，评级更新为 SSS+。'
              : `保留正式成绩 ${formatScore(finalScore)}% ${finalGrade}，不产生追加分。`}
          </p>
          <p className="extra__result-word">
            追加词：{data.spelling}
            {data.kana ? `（${data.kana}）` : ''}
            {data.primaryZh ? ` · ${data.primaryZh}` : ''}
          </p>
          {result && result.correct !== null ? (
            <p className="extra__result-answer">
              {result.correct ? '回答正确' : `正确答案：${result.answerText || '—'}`}
            </p>
          ) : null}
          {result && result.expGained > 0 ? (
            <p className="extra__result-exp">+{result.expGained} EXP</p>
          ) : null}
        </section>

        <div className="extra__actions">
          <Button block onClick={() => navigate(`/result/${data.sessionId}`)}>
            查看结算
          </Button>
          <Button block variant="ghost" onClick={() => navigate('/home')}>
            返回首页
          </Button>
        </div>
      </div>
    );
  }

  return (
    <QuizScreen
      head={
        <div className="extra__bar">
          <Link className="extra__back" to={`/result/${data.sessionId}`}>
            ← 返回结算
          </Link>
          <span className="extra__tag">EXTRA STAGE</span>
          <span className="extra__diff">{data.difficulty}</span>
        </div>
      }
      dock={
        <>
          {choice ? (
            <div className="extra__options" role="group" aria-label="追加题选项">
              {question.options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className="extra__option"
                  aria-pressed={answer === option.id}
                  onClick={() => setAnswer(option.id)}
                >
                  {option.text}
                </button>
              ))}
            </div>
          ) : (
            <input
              className="extra__input"
              value={answer}
              autoComplete="off"
              spellCheck={false}
              aria-label="追加题答案"
              placeholder="输入答案"
              onChange={(event) => setAnswer(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && answer.trim()) send(false);
              }}
            />
          )}

          <div className="extra__actions">
            <Button
              block
              variant="primary"
              loading={busy}
              disabled={!answer.trim()}
              onClick={() => send(false)}
            >
              提交作答
            </Button>
            <Button block variant="ghost" disabled={busy} onClick={confirmSkip}>
              放弃挑战
            </Button>
          </div>
        </>
      }
    >
      <section className="extra__hero">
        <p className="extra__kicker">{question.typeLabel}</p>
        <h1 className="extra__word">{data.spelling}</h1>
        <p className="extra__meta">
          {data.kana ? <span>{data.kana}</span> : null}
          {data.pos ? <span>{data.pos}</span> : null}
        </p>
        {/* 语境题的正确答案就是该词释义，追加题页不能提前展示 */}
        {question.type === 'context' ? null : <p className="extra__def">{data.primaryZh}</p>}
      </section>

      <section className="extra__question">
        {question.promptKind === 'text' ? (
          <p className="extra__sentence">{question.prompt}</p>
        ) : null}
        {question.promptKind === 'sentence' || question.promptKind === 'cloze' ? (
          <p className="extra__sentence">
            <HighlightedText text={question.prompt} highlight={question.highlight} />
          </p>
        ) : null}
        <p className="extra__prompt">{question.question || question.prompt}</p>
        {question.promptSub ? <p className="extra__prompt-sub">{question.promptSub}</p> : null}
      </section>

      <p className="extra__note">
        追加题只有一次机会，答对可把本次成绩提升到 101% 并解锁 SSS+；答错或放弃保留正式成绩。
      </p>
    </QuizScreen>
  );
}

export function ExtraPage() {
  const { id } = useParams<{ id: string }>();
  const { services } = useServices();
  const [quizActive, setQuizActive] = useState(false);

  const { state, reload } = useAsync(async () => {
    if (!id) throw new Error('缺少结算标识');
    return unwrap(await services.review.prepareExtra(id));
  });

  return (
    <PageShell skeleton="S2" fixed={quizActive}>
      <PageState state={state} onRetry={reload} loadingText="正在准备追加题…">
        {(data) => <ExtraBody data={data} onActiveChange={setQuizActive} />}
      </PageState>
    </PageShell>
  );
}
