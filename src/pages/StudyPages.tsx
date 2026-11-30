import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Page } from '../components/AppShell';
import { Notice, PageTitle, Progress, Stat } from '../components/ui';
import { useAuth } from '../lib/auth';
import { getEntry, loadDictionary, type DictEntry } from '../lib/dict';
import { GRADE_HINTS, GRADE_LABELS, intervalLabel, schedule, type Grade } from '../lib/srs';
import { supabase } from '../lib/supabase';
import {
  WEEKDAY_LABELS,
  abandonSession,
  buildQueue,
  countStudyState,
  ensurePlan,
  finishSession,
  getDailyStats,
  getPlanDays,
  getSessionResult,
  gradeCard,
  savePlan,
  startSession,
  type DailyStat,
  type QueueCard,
  type StudyPlan,
} from '../lib/study';
import { errorMessage, formatDate, formatDuration, localDateKey, percent } from '../lib/utils';

type Mode = 'new' | 'review' | 'mixed';

const MODE_LABELS: Record<Mode, string> = { new: '学习新词', review: '复习到期', mixed: '混合学习' };

export function StudyPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryMode = params.get('mode') as Mode | null;
  const [mode, setMode] = useState<Mode>(queryMode && ['new', 'review', 'mixed'].includes(queryMode) ? queryMode : 'mixed');
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [counts, setCounts] = useState({ due: 0, newAvailable: 0, learned: 0, hidden: 0 });
  const [phase, setPhase] = useState<'setup' | 'running'>('setup');
  const [cards, setCards] = useState<QueueCard[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionStart, setSessionStart] = useState(0);
  const [cardStart, setCardStart] = useState(0);
  const [tally, setTally] = useState({ correct: 0, wrong: 0, new: 0, review: 0 });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const currentPlan = await ensurePlan();
        const snapshot = await countStudyState(currentPlan);
        if (!active) return;
        setPlan(currentPlan);
        setCounts(snapshot);
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const card = cards[index] ?? null;

  const start = useCallback(async () => {
    if (!plan || starting) return;
    setStarting(true);
    setError('');
    setNotice('');
    try {
      const queue = await buildQueue(mode, plan);
      if (!queue.length) {
        setNotice('当前模式下没有可学习的词条。可以调整计划，或先去辞书挑选词条。');
        setStarting(false);
        return;
      }
      const id = await startSession(mode, plan.id);
      setSessionId(id);
      setCards(queue);
      setIndex(0);
      setRevealed(false);
      setTally({ correct: 0, wrong: 0, new: 0, review: 0 });
      setSessionStart(Date.now());
      setCardStart(Date.now());
      setPhase('running');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  }, [mode, plan, starting]);

  const grade = useCallback(
    async (value: Grade) => {
      if (!revealed || busy || !card || !sessionId) return;
      setBusy(true);
      setError('');
      try {
        await gradeCard(card, value, sessionId, Date.now() - cardStart);
        setTally((prev) => ({
          correct: prev.correct + (value > 0 ? 1 : 0),
          wrong: prev.wrong + (value > 0 ? 0 : 1),
          new: prev.new + (card.mode === 'new' ? 1 : 0),
          review: prev.review + (card.mode === 'review' ? 1 : 0),
        }));
        const next = index + 1;
        if (next >= cards.length) {
          await finishSession(sessionId, Date.now() - sessionStart);
          navigate(`/result/${sessionId}`, { replace: true });
          return;
        }
        setIndex(next);
        setRevealed(false);
        setCardStart(Date.now());
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [busy, card, cardStart, cards.length, index, navigate, revealed, sessionId, sessionStart],
  );

  useEffect(() => {
    if (phase !== 'running') return;
    function onKey(event: KeyboardEvent) {
      if (event.key === ' ' || event.key === 'Enter') {
        if (!revealed) {
          event.preventDefault();
          setRevealed(true);
        }
        return;
      }
      if (revealed && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault();
        void grade((Number(event.key) - 1) as Grade);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [grade, phase, revealed]);

  async function exit() {
    if (!sessionId) {
      setPhase('setup');
      return;
    }
    if (!window.confirm('结束本次学习？已作答的部分会保留在统计中。')) return;
    await abandonSession(sessionId);
    navigate('/home');
  }

  const previews = useMemo(() => {
    if (!card) return [];
    return ([0, 1, 2, 3] as Grade[]).map((value) => {
      const next = schedule(
        {
          state: card.item.state,
          stability: card.item.stability,
          difficulty: card.item.difficulty,
          reps: card.item.reps,
          lapses: card.item.lapses,
        },
        value,
      );
      return { grade: value, interval: intervalLabel(next.stability), state: next.state };
    });
  }, [card]);

  if (phase === 'running' && card) {
    return (
      <Page narrow className="study-runner">
        <div className="row">
          <span className="badge badge-brand">{MODE_LABELS[mode]}</span>
          <span className="small muted">
            {index + 1} / {cards.length}
          </span>
          <span className="spacer" />
          <button className="btn btn-ghost btn-sm" type="button" onClick={exit}>
            结束
          </button>
        </div>
        <Progress value={index} max={cards.length} />
        {error ? <Notice tone="error">{error}</Notice> : null}

        <div className="study-card">
          <div className="row">
            <span className="badge">{card.entry.level || '词条'}</span>
            <span className="badge">{card.entry.pos || '未分类'}</span>
            <span className="spacer" />
            <span className="tiny muted">{card.mode === 'new' ? '新词' : '复习'}</span>
          </div>

          {card.item.direction === 'zh2jp' ? (
            <div className="study-prompt">
              <div className="study-hint">看中文，回忆日语</div>
              <div className="study-meaning-xl">{card.entry.meanings.join('；')}</div>
              {revealed ? (
                <div className="study-answer">
                  <div className="study-term">{card.entry.term}</div>
                  <div className="study-reading">
                    {card.entry.reading} · {card.entry.romaji}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="study-prompt">
              <div className="study-hint">看日语，回忆含义</div>
              <div className="study-term">{card.entry.term}</div>
              {revealed ? (
                <div className="study-answer">
                  <div className="study-reading">
                    {card.entry.reading} · {card.entry.romaji}
                  </div>
                  <div className="study-meaning">{card.entry.meanings.join('；')}</div>
                </div>
              ) : null}
            </div>
          )}

          {revealed ? (
            <div className="stack-sm">
              {card.entry.examples?.length ? (
                <div className="example-box">
                  {card.entry.examples.slice(0, 2).map((example) => (
                    <div key={example.jp} className="example-item">
                      <div className="jp">{example.jp}</div>
                      <div className="small muted">{example.zh}</div>
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="grade-grid">
                {previews.map((item) => (
                  <button
                    key={item.grade}
                    type="button"
                    className={`grade-btn grade-${item.grade}`}
                    onClick={() => void grade(item.grade)}
                    disabled={busy}
                  >
                    <span className="grade-label">{GRADE_LABELS[item.grade]}</span>
                    <span className="grade-interval">{item.interval}</span>
                    <span className="grade-hint">{GRADE_HINTS[item.grade]}</span>
                  </button>
                ))}
              </div>
              <div className="tiny muted center-text">快捷键：空格显示答案，1–4 评分</div>
            </div>
          ) : (
            <button className="btn btn-primary btn-block btn-lg" type="button" onClick={() => setRevealed(true)}>
              显示答案
            </button>
          )}
        </div>

        <div className="row small muted">
          <span>本次：正确 {tally.correct}</span>
          <span>错误 {tally.wrong}</span>
          <span className="spacer" />
          <Link to={`/word/${card.entry.id}`} className="link">
            查看词条
          </Link>
        </div>
      </Page>
    );
  }

  return (
    <Page>
      <PageTitle title="开始学习" sub="按 SM-2 记忆曲线安排新词与复习，完成后写入每日统计。" />

      {error ? <Notice tone="error">{error}</Notice> : null}
      {notice ? <Notice tone="warning">{notice}</Notice> : null}

      <section className="card">
        <div className="segmented" role="tablist" aria-label="学习模式">
          {(Object.keys(MODE_LABELS) as Mode[]).map((value) => (
            <button key={value} type="button" className={mode === value ? 'on' : ''} onClick={() => setMode(value)}>
              {MODE_LABELS[value]}
            </button>
          ))}
        </div>
        <div className="mode-grid">
          <button type="button" className={`mode-card${mode === 'new' ? ' active' : ''}`} onClick={() => setMode('new')}>
            <div className="mode-title">学习新词</div>
            <div className="stat-num">{counts.newAvailable}</div>
            <div className="small muted">今日额度剩余（计划 {plan?.daily_new ?? 10} 词）</div>
          </button>
          <button type="button" className={`mode-card${mode === 'review' ? ' active' : ''}`} onClick={() => setMode('review')}>
            <div className="mode-title">复习到期</div>
            <div className="stat-num">{counts.due}</div>
            <div className="small muted">到期词条（每次最多 {plan?.daily_review ?? 30}）</div>
          </button>
          <button type="button" className={`mode-card${mode === 'mixed' ? ' active' : ''}`} onClick={() => setMode('mixed')}>
            <div className="mode-title">混合学习</div>
            <div className="stat-num">{counts.due + counts.newAvailable}</div>
            <div className="small muted">复习优先，再补充新词</div>
          </button>
        </div>
        <div className="row">
          <div className="small muted">
            {plan ? `当前计划：${plan.name} · 每日 ${plan.daily_new} 新 / ${plan.daily_review} 复习` : '加载计划中…'}
          </div>
          <span className="spacer" />
          <Link className="btn btn-sm" to="/plan">
            调整计划
          </Link>
          <button className="btn btn-primary" type="button" onClick={() => void start()} disabled={starting || !plan}>
            {starting ? '准备中…' : '开始学习'}
          </button>
        </div>
      </section>

      <div className="grid-3">
        <Stat label="累计学习词" value={counts.learned} accent="cyan" />
        <Stat label="已隐藏" value={counts.hidden} hint="隐藏词不会进入新学队列" />
        <Stat label="学习方式" value="SM-2" hint="0–3 四档评分动态调整间隔" accent="violet" />
      </div>

      <section className="card card-flat">
        <h2 className="card-title">评分说明</h2>
        <div className="grade-legend">
          {([0, 1, 2, 3] as Grade[]).map((value) => (
            <div key={value} className="grade-legend-item">
              <span className={`grade-dot grade-${value}`} />
              <div>
                <strong>{GRADE_LABELS[value]}</strong>
                <div className="small muted">{GRADE_HINTS[value]}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </Page>
  );
}

export function ReviewPage() {
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [counts, setCounts] = useState({ due: 0, newAvailable: 0, learned: 0, hidden: 0 });
  const [upcoming, setUpcoming] = useState<{ item: { entry_key: string; due_at: string; entry: DictEntry }; entry: DictEntry | null }[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const currentPlan = await ensurePlan();
        const snapshot = await countStudyState(currentPlan);
        const { data, error: queryError } = await supabase
          .from('review_items')
          .select('entry_key,due_at,entry')
          .neq('state', 'suspended')
          .gt('due_at', new Date().toISOString())
          .order('due_at', { ascending: true })
          .limit(30);
        if (queryError) throw queryError;
        await loadDictionary();
        if (!active) return;
        setPlan(currentPlan);
        setCounts(snapshot);
        setUpcoming(
          ((data ?? []) as { entry_key: string; due_at: string; entry: DictEntry }[]).map((row) => ({
            item: row,
            entry: getEntry(row.entry_key) ?? (row.entry?.term ? row.entry : null),
          })),
        );
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => {
    const map = new Map<string, typeof upcoming>();
    for (const row of upcoming) {
      const key = formatDate(row.item.due_at);
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    return Array.from(map.entries());
  }, [upcoming]);

  return (
    <Page>
      <PageTitle title="复习" sub="到期的词条会按遗忘曲线出现，及时复习才能记得更牢。" />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid-3">
        <Stat label="待复习" value={counts.due} hint="已经到期，建议现在完成" accent="violet" />
        <Stat label="今日新词额度" value={counts.newAvailable} hint={`计划 ${plan?.daily_new ?? 10} 词`} accent="cyan" />
        <Stat label="累计学习词" value={counts.learned} accent="mint" />
      </div>
      <section className="card">
        <div className="row">
          <div>
            <h2 className="card-title">复习队列</h2>
            <div className="small muted">单次最多 {plan?.daily_review ?? 30} 个到期词条</div>
          </div>
          <span className="spacer" />
          <Link className="btn btn-primary" to="/study?mode=review">
            开始复习
          </Link>
        </div>
        {counts.due === 0 ? (
          <div className="empty">
            <div className="card-title">暂无到期词条</div>
            <div className="small">可以先学习新词，或稍后回来看看。</div>
            <Link className="btn btn-sm" to="/study?mode=new">
              学习新词
            </Link>
          </div>
        ) : null}
      </section>

      <section className="card">
        <h2 className="card-title">未来安排</h2>
        {groups.length === 0 ? (
          <div className="empty empty-compact">
            <div className="small muted">还没有排队中的复习。</div>
          </div>
        ) : (
          groups.map(([date, rows]) => (
            <div key={date} className="upcoming-group">
              <div className="upcoming-date">{date}</div>
              <ul className="compact-list">
                {rows.map((row) => (
                  <li key={row.item.entry_key}>
                    <Link className="list-row" to={`/word/${row.item.entry_key}`}>
                      <span className="term-cell">
                        <span className="jp">{row.entry?.term ?? row.item.entry_key}</span>
                        <span className="small muted">{row.entry?.reading ?? ''}</span>
                      </span>
                      <span className="spacer" />
                      <span className="small muted">{row.entry?.meanings.slice(0, 2).join('；')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
    </Page>
  );
}

export function PlanPage() {
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [name, setName] = useState('我的学习计划');
  const [dailyNew, setDailyNew] = useState(10);
  const [dailyReview, setDailyReview] = useState(30);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const current = await ensurePlan();
        const currentDays = await getPlanDays(current.id);
        if (!active) return;
        setPlan(current);
        setName(current.name);
        setDailyNew(current.daily_new);
        setDailyReview(current.daily_review);
        setDays(currentDays);
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!plan) return;
    setError('');
    setMessage('');
    if (!name.trim()) {
      setError('请填写计划名称');
      return;
    }
    if (!days.length) {
      setError('至少选择一个学习日');
      return;
    }
    setBusy(true);
    try {
      await savePlan(plan, { name: name.trim(), daily_new: dailyNew, daily_review: dailyReview }, days);
      setMessage('学习计划已保存');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page narrow>
      <PageTitle title="学习计划" sub="计划决定每日新词与复习上限，以及哪些日子提醒你学习。" />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {message ? <Notice tone="success">{message}</Notice> : null}
      <form className="card stack" onSubmit={submit}>
        <label className="label">
          计划名称
          <input className="input" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
        </label>
        <div className="grid-2">
          <label className="label">
            每日新词
            <input
              className="input"
              type="number"
              min={0}
              max={200}
              value={dailyNew}
              onChange={(event) => setDailyNew(Number(event.target.value))}
            />
          </label>
          <label className="label">
            每日复习上限
            <input
              className="input"
              type="number"
              min={0}
              max={500}
              value={dailyReview}
              onChange={(event) => setDailyReview(Number(event.target.value))}
            />
          </label>
        </div>
        <div className="label">
          学习日
          <div className="weekday-picker">
            {WEEKDAY_LABELS.map((label, weekday) => {
              const on = days.includes(weekday);
              return (
                <button
                  key={label}
                  type="button"
                  className={`weekday${on ? ' on' : ''}`}
                  onClick={() => setDays((prev) => (on ? prev.filter((day) => day !== weekday) : [...prev, weekday].sort()))}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="small muted">
          建议新词 10–20、复习 30–60。学习日只影响提醒节奏，随时都可以主动学习。
        </div>
        <button className="btn btn-primary" type="submit" disabled={busy}>
          {busy ? '保存中…' : '保存计划'}
        </button>
      </form>

      <section className="card card-flat">
        <h2 className="card-title">复习算法</h2>
        <p className="small muted">
          TAPIN 采用 SM-2 变体：每个词条记录难度系数与当前间隔。评分“重来”会在 10 分钟后重现，“困难 / 良好 / 简单”分别以递减的倍率延长间隔，最长一年。
        </p>
      </section>
    </Page>
  );
}

type SessionRow = {
  id: string;
  mode: string;
  status: string;
  new_count: number;
  review_count: number;
  correct_count: number;
  wrong_count: number;
  duration_ms: number;
  started_at: string;
};

export function StatsPage() {
  const [stats, setStats] = useState<DailyStat[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const daily = await getDailyStats(30);
        const { data, error: queryError } = await supabase
          .from('study_sessions')
          .select('id,mode,status,new_count,review_count,correct_count,wrong_count,duration_ms,started_at')
          .eq('status', 'completed')
          .order('started_at', { ascending: false })
          .limit(10);
        if (queryError) throw queryError;
        if (!active) return;
        setStats(daily);
        setSessions((data ?? []) as SessionRow[]);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const totals = useMemo(() => {
    return stats.reduce(
      (acc, row) => ({
        newLearned: acc.newLearned + row.new_learned,
        reviewed: acc.reviewed + row.reviewed,
        correct: acc.correct + row.correct,
        wrong: acc.wrong + row.wrong,
        studyMs: acc.studyMs + row.study_ms,
      }),
      { newLearned: 0, reviewed: 0, correct: 0, wrong: 0, studyMs: 0 },
    );
  }, [stats]);

  const maxWords = Math.max(1, ...stats.map((row) => row.new_learned + row.reviewed));
  const last7 = stats.slice(-7);
  const streak = stats.length ? stats[stats.length - 1].streak : 0;
  const todayKey = localDateKey();

  return (
    <Page>
      <PageTitle title="学习统计" sub="近 30 天的学习量与正确率，全部来自真实的复习记录。" />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <div className="grid-3">
        <Stat label="近 30 天学习" value={totals.newLearned + totals.reviewed} hint={`新词 ${totals.newLearned} · 复习 ${totals.reviewed}`} accent="cyan" />
        <Stat label="正确率" value={totals.correct + totals.wrong ? `${percent(totals.correct, totals.correct + totals.wrong)}%` : '—'} hint={`正确 ${totals.correct} / 错误 ${totals.wrong}`} accent="mint" />
        <Stat label="累计时长" value={formatDuration(totals.studyMs)} hint={`连续 ${streak} 天`} accent="violet" />
      </div>

      <section className="card">
        <div className="row">
          <h2 className="card-title">每日学习量</h2>
          <span className="spacer" />
          <span className="small muted">近 30 天 · 词</span>
        </div>
        {loading ? (
          <div className="chart chart-loading" />
        ) : stats.length === 0 ? (
          <div className="empty empty-compact">
            <div className="card-title">还没有学习记录</div>
            <div className="small">完成一次学习会话后，这里会出现柱状图。</div>
          </div>
        ) : (
          <div className="chart" role="img" aria-label="每日学习量柱状图">
            {stats.map((row) => {
              const total = row.new_learned + row.reviewed;
              const height = Math.max(total > 0 ? 6 : 2, Math.round((total / maxWords) * 100));
              return (
                <div key={row.stat_date} className="bar-col" title={`${row.stat_date}：新学 ${row.new_learned}，复习 ${row.reviewed}`}>
                  <div className={`bar${row.stat_date === todayKey ? ' bar-today' : ''}`} style={{ height: `${height}%` }} />
                </div>
              );
            })}
          </div>
        )}
        <div className="heat-row">
          {Array.from({ length: 30 }, (_, offset) => {
            const date = new Date();
            date.setDate(date.getDate() - (29 - offset));
            const key = localDateKey(date);
            const row = stats.find((item) => item.stat_date === key);
            const total = row ? row.new_learned + row.reviewed : 0;
            const level = total === 0 ? 0 : total < 5 ? 1 : total < 15 ? 2 : total < 30 ? 3 : 4;
            return <span key={key} className={`heat heat-${level}`} title={`${key}：${total} 词`} />;
          })}
        </div>
      </section>

      <div className="home-columns">
        <section className="card">
          <h2 className="card-title">最近 7 天</h2>
          <div className="table">
            <div className="table-row table-head">
              <span>日期</span>
              <span>新学</span>
              <span>复习</span>
              <span>正确率</span>
            </div>
            {last7.length === 0 ? (
              <div className="empty empty-compact">
                <div className="small muted">暂无数据</div>
              </div>
            ) : (
              last7.map((row) => (
                <div key={row.stat_date} className="table-row">
                  <span>{row.stat_date.slice(5)}</span>
                  <span>{row.new_learned}</span>
                  <span>{row.reviewed}</span>
                  <span>{row.correct + row.wrong ? `${percent(row.correct, row.correct + row.wrong)}%` : '—'}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="card">
          <h2 className="card-title">最近会话</h2>
          {sessions.length === 0 ? (
            <div className="empty empty-compact">
              <div className="small muted">还没有完成的会话</div>
            </div>
          ) : (
            <ul className="compact-list">
              {sessions.map((session) => (
                <li key={session.id}>
                  <Link className="list-row" to={`/result/${session.id}`}>
                    <div className="stack-sm" style={{ gap: 2 }}>
                      <span>
                        {session.mode === 'new' ? '新词' : session.mode === 'review' ? '复习' : '混合'} · {session.new_count + session.review_count} 词
                      </span>
                      <span className="tiny muted">{formatDate(session.started_at, true)}</span>
                    </div>
                    <span className="spacer" />
                    <span className="badge">{formatDuration(session.duration_ms)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}

export function ResultPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState<Awaited<ReturnType<typeof getSessionResult>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!id) return;
    (async () => {
      try {
        await loadDictionary();
        const result = await getSessionResult(id);
        if (active) setData(result);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const session = data?.session;
  const answers = data?.answers ?? [];
  const accuracy = session && session.correct_count + session.wrong_count > 0
    ? percent(session.correct_count, session.correct_count + session.wrong_count)
    : 0;

  return (
    <Page narrow>
      <PageTitle title="学习结果" sub="本次会话已经结算，并写入每日统计。" />
      {error ? <Notice tone="error">{error}</Notice> : null}
      {loading ? <div className="center-screen"><div className="spinner" /></div> : null}
      {!loading && !session ? (
        <div className="card empty">
          <div className="card-title">没有找到这次学习记录</div>
          <Link className="btn btn-sm" to="/stats">
            查看统计
          </Link>
        </div>
      ) : null}
      {session ? (
        <>
          <section className="card result-hero">
            <div className="result-ring">
              <span className="result-num">{accuracy}%</span>
              <span className="tiny muted">正确率</span>
            </div>
            <div className="result-summary">
              <h2>{accuracy >= 80 ? '记忆状态很好' : accuracy >= 60 ? '保持节奏' : '需要再巩固'}</h2>
              <p className="small muted">
                {session.mode === 'new' ? '新词' : session.mode === 'review' ? '复习' : '混合'} · {formatDuration(session.duration_ms)} ·{' '}
                {formatDate(session.started_at, true)}
              </p>
              <div className="result-metrics">
                <div>
                  <div className="stat-num">{session.new_count}</div>
                  <div className="tiny muted">新词</div>
                </div>
                <div>
                  <div className="stat-num">{session.review_count}</div>
                  <div className="tiny muted">复习</div>
                </div>
                <div>
                  <div className="stat-num">{session.correct_count}</div>
                  <div className="tiny muted">正确</div>
                </div>
                <div>
                  <div className="stat-num">{session.wrong_count}</div>
                  <div className="tiny muted">错误</div>
                </div>
              </div>
            </div>
          </section>

          <div className="row">
            <Link className="btn btn-primary" to="/study">
              再学一组
            </Link>
            <Link className="btn" to="/stats">
              学习统计
            </Link>
            <span className="spacer" />
            <Link className="btn btn-ghost" to="/home">
              返回首页
            </Link>
          </div>

          <section className="card">
            <h2 className="card-title">答题明细</h2>
            {answers.length === 0 ? (
              <div className="empty empty-compact">
                <div className="small muted">这次会话没有作答记录</div>
              </div>
            ) : (
              <ul className="compact-list">
                {answers.map((answer, position) => {
                  const entry = getEntry(answer.entry_key);
                  return (
                    <li key={`${answer.entry_key}-${position}`} className="list-row">
                      <span className="tiny muted" style={{ width: 24 }}>
                        {position + 1}
                      </span>
                      <span className="term-cell">
                        <span className="jp">{entry?.term ?? answer.entry_key}</span>
                        <span className="tiny muted">{entry?.reading ?? ''}</span>
                      </span>
                      <span className="spacer" />
                      <span className="small muted">{entry?.meanings.slice(0, 2).join('；')}</span>
                      <span className={`badge ${answer.correct ? 'badge-success' : 'badge-danger'}`}>
                        {GRADE_LABELS[(answer.grade as Grade) ?? 0]}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          {user ? <div className="tiny muted center-text">学习记录归属于当前账号</div> : null}
        </>
      ) : null}
    </Page>
  );
}
