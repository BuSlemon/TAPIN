/**
 * P-07 学习页（B1）。
 * 新词会话由 ReviewService 按学习计划组题；作答、判分、Combo 与结算全部由引擎产生。
 * 页面只负责语言选择、续答与页面级跳转，不实现任何评分或调度规则。
 */

import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { ReviewListResult, ReviewSessionView } from '../../application/contracts/review';
import { PageShell } from '../components/shell/AppShell';
import { BackButton, Button, Card, ChipGroup, PageHead } from '../components/ui/primitives';
import { PageState } from '../components/PageState';
import { StudySession } from '../components/session/StudySession';
import { REVIEW_MODE_LABEL } from '../components/session/SessionParts';
import { useAsync } from '../hooks/useAsync';

type Lang = 'ja' | 'en';

const LANGS = [
  { id: 'ja', label: '日语' },
  { id: 'en', label: '英语' }
];

const fmt = (value: number): string => value.toLocaleString('zh-CN');

interface StudyBoardData {
  list: ReviewListResult;
  active: ReviewSessionView | null;
}

function StudyBoard({
  lang,
  autoStart,
  onLangChange,
  onSession,
  onAutoStartConsumed,
  onBootCancel,
}: {
  lang: Lang;
  autoStart: boolean;
  onLangChange: (lang: Lang) => void;
  onSession: (session: ReviewSessionView) => void;
  onAutoStartConsumed: () => void;
  onBootCancel: () => void;
}) {
  const { services } = useServices();
  const [starting, setStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const consumed = useRef(false);

  const { state, reload } = useAsync<StudyBoardData>(async () => {
    const [list, active] = await Promise.all([
      services.review.list(lang, 'new'),
      services.review.active(lang)
    ]);
    return { list: unwrap(list), active: unwrap(active) };
  });

  const start = async () => {
    if (starting) return;
    setStarting(true);
    setActionError(null);
    try {
      const result = unwrap(await services.review.start(lang, { mode: 'new' }));
      onSession(result.session);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
      onBootCancel();
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (!autoStart || consumed.current || state.status !== 'ready') return;
    consumed.current = true;
    onAutoStartConsumed();
    if (state.data.active) {
      onSession(state.data.active);
      return;
    }
    if (state.data.list.words.length > 0) void start();
    else onBootCancel();
    // start 每次渲染重建，用 consumed 保证只执行一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, state, onAutoStartConsumed, onSession, onBootCancel]);

  return (
    <PageState state={state} onRetry={reload} loadingText="正在按学习计划组题…">
      {(data) => {
        const { list, active } = data;
        const empty = list.words.length === 0;
        return (
          <>
            <ChipGroup
              ariaLabel="学习语言"
              value={lang}
              options={LANGS}
              onChange={(id) => onLangChange(id as Lang)}
            />

            {active ? (
              <Card tone="accent" className="study-resume">
                <div>
                  <p className="panel__title">有未完成的会话</p>
                  <p className="panel__note">
                    已作答 {active.index} / {active.total} 题 · {REVIEW_MODE_LABEL[active.mode]}
                  </p>
                </div>
                <Button variant="primary" onClick={() => onSession(active)}>
                  继续作答
                </Button>
              </Card>
            ) : null}

            <Card className="study-ready">
              <p className="t-section-title">新词学习</p>

              <div className="review-stats">
                <article className="review-stat">
                  <p className="review-stat__label">新词可用</p>
                  <p className="review-stat__value">{fmt(list.stats.newAvailable)}</p>
                </article>
                <article className="review-stat">
                  <p className="review-stat__label">到期复习</p>
                  <p className="review-stat__value">{fmt(list.stats.due)}</p>
                </article>
                <article className="review-stat">
                  <p className="review-stat__label">薄弱词</p>
                  <p className="review-stat__value">{fmt(list.stats.weak)}</p>
                </article>
                <article className="review-stat">
                  <p className="review-stat__label">已学习</p>
                  <p className="review-stat__value">{fmt(list.stats.learned)}</p>
                </article>
              </div>

              <Button
                variant="primary"
                block
                onClick={() => void start()}
                loading={starting}
                disabled={empty || !!active}
              >
                {starting ? '正在组题…' : empty ? '暂无新词' : `开始${REVIEW_MODE_LABEL.new}`}
              </Button>

              {empty ? (
                <p className="panel__note">当前词书没有未学的新词，可以前往复习到期单词。</p>
              ) : null}
              {active ? (
                <p className="panel__note">先完成上方的未完成会话，再开始新的学习。</p>
              ) : null}
              {actionError ? <p className="quiz-error">{actionError}</p> : null}
            </Card>
          </>
        );
      }}
    </PageState>
  );
}

export function StudyPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [lang, setLang] = useState<Lang>('ja');
  const [session, setSession] = useState<ReviewSessionView | null>(null);
  const [version, setVersion] = useState(0);
  const [autoStart, setAutoStart] = useState(
    Boolean((location.state as { autoStart?: boolean } | null)?.autoStart)
  );
  const [fromHome] = useState(
    Boolean((location.state as { startTransition?: boolean } | null)?.startTransition)
  );
  /* 从首页 Start 进入时保持纯白空场，直到会话就绪，避免学习计划页闪现。 */
  const [booting, setBooting] = useState(fromHome && autoStart);

  /* 兜底：组题异常或超时也回到学习计划页，避免一直停留在空场。 */
  useEffect(() => {
    if (!booting) return;
    const timer = window.setTimeout(() => setBooting(false), 4000);
    return () => window.clearTimeout(timer);
  }, [booting]);

  // 清掉 history.state 里的转场标记，避免刷新/后退重复自动开局。
  // 不能走 navigate：location.key 一变，PageTransition 会重挂整页，自动开局标记随之丢失。
  useEffect(() => {
    if (!autoStart) return;
    const state = window.history.state as Record<string, unknown> | null;
    if (state && 'usr' in state) {
      window.history.replaceState({ ...state, usr: null }, '');
    }
  }, [autoStart]);

  const exitSession = () => {
    setSession(null);
    setVersion((value) => value + 1);
  };

  if (session) {
    return (
      <StudySession
        key={session.id}
        initialSession={session}
        enter={fromHome}
        onExit={exitSession}
        onFinished={(view) => navigate(`/result/${view.id}`)}
      />
    );
  }

  return (
    <>
      {booting ? <div className="ss-boot" aria-hidden="true" /> : null}
      <PageShell
        skeleton="S2"
        head={
          <PageHead
            title="学习"
            back={<BackButton to="/home" />}
          />
        }
      >
        <StudyBoard
          key={`${lang}-${version}`}
          lang={lang}
          autoStart={autoStart}
          onLangChange={setLang}
          onSession={(view) => {
            setBooting(false);
            setSession(view);
          }}
          onAutoStartConsumed={() => setAutoStart(false)}
          onBootCancel={() => setBooting(false)}
        />
      </PageShell>
    </>
  );
}
