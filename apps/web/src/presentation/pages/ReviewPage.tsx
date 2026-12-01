/**
 * P-08 复习页（B1）。
 * 权重与统计全部留在后台，界面只生成三张计划卡片：复习错题 / 复习单词 / 复习笔记。
 * 会话与学习页完全一致（StudySession），每个关键单词最多换 3 种题型各学一次。
 */

import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useServices } from '../../app/ServicesProvider';
import { unwrap } from '../../shared/api';
import type { ReviewMode, ReviewSessionView } from '../../application/contracts/review';
import { PageShell } from '../components/shell/AppShell';
import { BackButton, ChipGroup, PageHead } from '../components/ui/primitives';
import { StudySession } from '../components/session/StudySession';

type Lang = 'ja' | 'en';

const LANGS = [
  { id: 'ja', label: '日语' },
  { id: 'en', label: '英语' }
];

type PlanMode = Extract<ReviewMode, 'wrong' | 'due' | 'queue'>;

const PLANS: Array<{ mode: PlanMode; title: string; note: string; tone: string }> = [
  { mode: 'wrong', title: '复习错题', note: '重做答错过的关键单词与语法', tone: 'wrong' },
  { mode: 'due', title: '复习单词', note: '按记忆节奏复习到期的关键单词', tone: 'word' },
  { mode: 'queue', title: '复习笔记', note: '复习笔记里加入队列的词条', tone: 'note' }
];

function isPlanMode(value: unknown): value is PlanMode {
  return value === 'wrong' || value === 'due' || value === 'queue';
}

function isLang(value: unknown): value is Lang {
  return value === 'ja' || value === 'en';
}

export function ReviewPage({ embedded = false }: { embedded?: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { services } = useServices();
  const requested = location.state as
    | { mode?: unknown; lang?: unknown; autoStart?: unknown }
    | null;

  const [lang, setLang] = useState<Lang>(isLang(requested?.lang) ? requested.lang : 'ja');
  const [session, setSession] = useState<ReviewSessionView | null>(null);
  const [starting, setStarting] = useState<PlanMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  /* 带 mode 进入即视为要开局（笔记 / 结果页跳转不带 autoStart 标记）。 */
  const [autoStart, setAutoStart] = useState(isPlanMode(requested?.mode));
  const autoMode = isPlanMode(requested?.mode) ? requested.mode : null;
  const consumed = useRef(false);

  /* 清掉 history.state 的自动开局标记，避免刷新 / 后退重复进入会话。 */
  useEffect(() => {
    if (!autoStart) return;
    const state = window.history.state as Record<string, unknown> | null;
    if (state && 'usr' in state) {
      window.history.replaceState({ ...state, usr: null }, '');
    }
  }, [autoStart]);

  const start = async (mode: PlanMode) => {
    if (starting) return;
    setStarting(mode);
    setError(null);
    try {
      const result = unwrap(await services.review.start(lang, { mode }));
      setSession(result.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(null);
    }
  };

  useEffect(() => {
    if (!autoStart || !autoMode || consumed.current) return;
    consumed.current = true;
    setAutoStart(false);
    void (async () => {
      try {
        const active = unwrap(await services.review.active(lang));
        if (active) {
          setSession(active);
          return;
        }
      } catch {
        /* 读取未完成会话失败时继续按所选计划组题。 */
      }
      await start(autoMode);
    })();
    // start 每次渲染重建，用 consumed 保证只执行一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, autoMode]);

  const choosePlan = (mode: PlanMode) => {
    /* 抽屉宽度放不下沉浸式学习界面：离开抽屉、以学习页同款界面全屏复习。 */
    if (embedded) {
      navigate('/review', { state: { mode, lang, autoStart: true } });
      return;
    }
    void start(mode);
  };

  if (session) {
    return (
      <StudySession
        key={session.id}
        initialSession={session}
        onExit={() => setSession(null)}
        onFinished={(view) => navigate(`/result/${view.id}`)}
      />
    );
  }

  return (
    <PageShell
      skeleton="S1"
      head={embedded ? undefined : <PageHead title="复习" back={<BackButton to="/home" />} />}
    >
      <ChipGroup
        ariaLabel="复习语言"
        value={lang}
        options={LANGS}
        onChange={(id) => setLang(id as Lang)}
      />

      <div className="review-plans">
        {PLANS.map((plan) => (
          <button
            key={plan.mode}
            type="button"
            className="review-plan"
            data-tone={plan.tone}
            onClick={() => choosePlan(plan.mode)}
            disabled={starting !== null}
          >
            <span className="review-plan__bar" aria-hidden="true" />
            <span className="review-plan__text">
              <span className="review-plan__title">{plan.title}</span>
              <span className="review-plan__note">{plan.note}</span>
            </span>
            <span className="review-plan__go" aria-hidden="true">
              {starting === plan.mode ? '组题中…' : '开始 →'}
            </span>
          </button>
        ))}
      </div>

      {error ? <p className="quiz-error">{error}</p> : null}
    </PageShell>
  );
}
