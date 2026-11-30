import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Field,
  Grid,
  Icon,
  Inline,
  List,
  ListRow,
  Notice,
  Page,
  PageHeader,
  Section,
  Spinner,
  Stack,
  StatTile,
  TextInput,
} from '../ui';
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
    const percentDone = cards.length > 0 ? Math.round((index / cards.length) * 100) : 0;
    return (
      <Page width="narrow">
        <div className="tp-study">
          <div className="tp-study__bar">
            <Inline gap="sm">
              <Badge tone="brand">{MODE_LABELS[mode]}</Badge>
              <span className="tp-small tp-muted">
                {index + 1} / {cards.length}
              </span>
            </Inline>
            <Button variant="ghost" size="sm" onClick={() => void exit()}>
              结束
            </Button>
          </div>
          <div className="tp-study__progress">
            <div className="tp-study__progress-track">
              <div className="tp-study__progress-fill" style={{ width: `${percentDone}%` }} />
            </div>
            <span>{percentDone}%</span>
          </div>

          {error ? (
            <div style={{ marginTop: 14 }}>
              <Notice tone="error">{error}</Notice>
            </div>
          ) : null}

          <div className="tp-question" style={{ marginTop: 16 }}>
            <div className="tp-question__top">
              <span className="tp-question__type">
                {card.entry.level || '词条'} · {card.entry.pos || '未分类'}
              </span>
              <Badge tone={card.mode === 'new' ? 'brand' : 'warning'}>{card.mode === 'new' ? '新词' : '复习'}</Badge>
            </div>

            {card.item.direction === 'zh2jp' ? (
              <>
                <div className="tp-question__sub">看中文，回忆日语</div>
                <div className="tp-question__prompt tp-question__prompt--sentence">{card.entry.meanings.join('；')}</div>
              </>
            ) : (
              <>
                <div className="tp-question__sub">看日语，回忆含义</div>
                <div className="tp-question__prompt">{card.entry.term}</div>
              </>
            )}

            {revealed ? (
              <>
                <div className="tp-reveal">
                  <div className="tp-reveal__label">答案</div>
                  {card.item.direction === 'zh2jp' ? (
                    <>
                      <div className="tp-reveal__term">{card.entry.term}</div>
                      <div className="tp-reveal__meaning">
                        {card.entry.reading} · {card.entry.romaji}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="tp-reveal__term" style={{ fontSize: 'var(--t-fs-h3)' }}>
                        {card.entry.reading} · {card.entry.romaji}
                      </div>
                      <div className="tp-reveal__meaning">{card.entry.meanings.join('；')}</div>
                    </>
                  )}
                  {card.entry.examples?.length ? (
                    <div style={{ marginTop: 14 }}>
                      {card.entry.examples.slice(0, 2).map((example) => (
                        <div key={example.jp} className="tp-example">
                          <div className="tp-example__ja">{example.jp}</div>
                          <div className="tp-example__zh">{example.zh}</div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="tp-grade-grid">
                  {previews.map((item) => (
                    <button
                      key={item.grade}
                      type="button"
                      className={`tp-grade tp-grade--${item.grade}`}
                      onClick={() => void grade(item.grade)}
                      disabled={busy}
                    >
                      <span className="tp-grade__label">{GRADE_LABELS[item.grade]}</span>
                      <span className="tp-grade__hint" style={{ fontFamily: 'var(--t-font-num)', fontSize: 'var(--t-fs-sm)', color: 'var(--text-primary)' }}>
                        {item.interval}
                      </span>
                      <span className="tp-grade__hint">{GRADE_HINTS[item.grade]}</span>
                    </button>
                  ))}
                </div>
                <div className="tp-session-foot" style={{ justifyContent: 'center' }}>
                  快捷键：<span className="tp-kbd">空格</span> 显示答案 · <span className="tp-kbd">1</span>–
                  <span className="tp-kbd">4</span> 评分
                </div>
              </>
            ) : (
              <div style={{ marginTop: 26 }}>
                <Button variant="primary" size="lg" block onClick={() => setRevealed(true)}>
                  显示答案
                </Button>
              </div>
            )}
          </div>

          <div className="tp-session-foot">
            <Inline gap="md">
              <span>本次：正确 {tally.correct}</span>
              <span>错误 {tally.wrong}</span>
            </Inline>
            <Link to={`/word/${card.entry.id}`} className="tp-link tp-small">
              查看词条
            </Link>
          </div>
        </div>
      </Page>
    );
  }

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          eyebrow="STUDY SESSION"
          title="开始学习"
          description="按 SM-2 记忆曲线安排新词与复习，完成后写入每日统计。"
        />

        {error ? <Notice tone="error">{error}</Notice> : null}
        {notice ? <Notice tone="warning">{notice}</Notice> : null}

        <Card>
          <Stack gap="lg">
            <Grid cols={3}>
              <button
                type="button"
                className={`tp-quick__item${mode === 'new' ? ' is-active' : ''}`}
                onClick={() => setMode('new')}
              >
                <span className="tp-quick__icon">
                  <Icon name="plus" size={18} />
                </span>
                <span className="tp-today__value">{counts.newAvailable}</span>
                <span className="tp-quick__title" style={{ marginTop: 0 }}>
                  学习新词
                </span>
                <span className="tp-quick__hint">今日额度剩余（计划 {plan?.daily_new ?? 10} 词）</span>
              </button>
              <button
                type="button"
                className={`tp-quick__item${mode === 'review' ? ' is-active' : ''}`}
                onClick={() => setMode('review')}
              >
                <span className="tp-quick__icon">
                  <Icon name="refresh" size={18} />
                </span>
                <span className="tp-today__value">{counts.due}</span>
                <span className="tp-quick__title" style={{ marginTop: 0 }}>
                  复习到期
                </span>
                <span className="tp-quick__hint">到期词条（每次最多 {plan?.daily_review ?? 30}）</span>
              </button>
              <button
                type="button"
                className={`tp-quick__item${mode === 'mixed' ? ' is-active' : ''}`}
                onClick={() => setMode('mixed')}
              >
                <span className="tp-quick__icon">
                  <Icon name="layers" size={18} />
                </span>
                <span className="tp-today__value">{counts.due + counts.newAvailable}</span>
                <span className="tp-quick__title" style={{ marginTop: 0 }}>
                  混合学习
                </span>
                <span className="tp-quick__hint">复习优先，再补充新词</span>
              </button>
            </Grid>

            <div className="tp-divider" />

            <Inline justify="between" align="center" gap="md">
              <span className="tp-small tp-muted">
                {plan ? `当前计划：${plan.name} · 每日 ${plan.daily_new} 新 / ${plan.daily_review} 复习` : '加载计划中…'}
              </span>
              <Inline gap="sm">
                <ButtonLink to="/plan" size="sm">
                  调整计划
                </ButtonLink>
                <Button variant="primary" onClick={() => void start()} disabled={starting || !plan}>
                  {starting ? '准备中…' : '开始学习'}
                </Button>
              </Inline>
            </Inline>
          </Stack>
        </Card>

        <Grid cols={3}>
          <StatTile label="累计学习词" value={counts.learned} unit="词" tone="cyan" />
          <StatTile label="已隐藏" value={counts.hidden} unit="词" hint="隐藏词不会进入新学队列" />
          <StatTile label="学习方式" value="SM-2" hint="0–3 四档评分动态调整间隔" tone="violet" />
        </Grid>

        <Section title="评分说明" meta="评分会影响下一次出现的时间">
          <div className="tp-grade-grid" style={{ marginTop: 0 }}>
            {([0, 1, 2, 3] as Grade[]).map((value) => (
              <div key={value} className={`tp-grade tp-grade--${value}`}>
                <span className="tp-grade__label">{GRADE_LABELS[value]}</span>
                <span className="tp-grade__hint">{GRADE_HINTS[value]}</span>
              </div>
            ))}
          </div>
        </Section>
      </Stack>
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
      <Stack gap="lg">
        <PageHeader
          eyebrow="REVIEW QUEUE"
          title="复习"
          description="到期的词条会按遗忘曲线出现，及时复习才能记得更牢。"
        />
        {error ? <Notice tone="error">{error}</Notice> : null}

        <Grid cols={3}>
          <StatTile label="待复习" value={counts.due} unit="词" hint="已经到期，建议现在完成" tone="violet" />
          <StatTile label="今日新词额度" value={counts.newAvailable} unit="词" hint={`计划 ${plan?.daily_new ?? 10} 词`} tone="cyan" />
          <StatTile label="累计学习词" value={counts.learned} unit="词" tone="mint" />
        </Grid>

        <Section
          title="复习队列"
          meta={`单次最多 ${plan?.daily_review ?? 30} 个到期词条`}
          action={
            <ButtonLink to="/study?mode=review" variant="primary">
              开始复习
            </ButtonLink>
          }
        >
          {counts.due === 0 ? (
            <EmptyState
              title="暂无到期词条"
              hint="可以先学习新词，或稍后回来看看。"
              icon="refresh"
              action={
                <ButtonLink to="/study?mode=new" variant="primary" size="sm">
                  学习新词
                </ButtonLink>
              }
            />
          ) : (
            <p className="tp-small tp-muted">
              有 {counts.due} 个词条等待复习，完成后会按评分更新下一次出现的时间。
            </p>
          )}
        </Section>

        <Section title="未来安排" meta="按到期日期分组">
          {groups.length === 0 ? (
            <p className="tp-small tp-muted">还没有排队中的复习。</p>
          ) : (
            <Stack gap="lg">
              {groups.map(([date, rows]) => (
                <div key={date}>
                  <div className="tp-caption" style={{ marginBottom: 6 }}>
                    {date}
                  </div>
                  <List>
                    {rows.map((row) => (
                      <ListRow
                        key={row.item.entry_key}
                        to={`/word/${row.item.entry_key}`}
                        title={row.entry?.term ?? row.item.entry_key}
                        meta={row.entry?.reading ?? ''}
                        trail={<span className="tp-small tp-muted">{row.entry?.meanings.slice(0, 2).join('；')}</span>}
                      />
                    ))}
                  </List>
                </div>
              ))}
            </Stack>
          )}
        </Section>
      </Stack>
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
    <Page width="narrow">
      <Stack gap="lg">
        <PageHeader
          eyebrow="STUDY PLAN"
          title="学习计划"
          description="计划决定每日新词与复习上限，以及哪些日子提醒你学习。"
        />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {message ? <Notice tone="success">{message}</Notice> : null}

        <Card>
          <form onSubmit={submit}>
            <Stack gap="lg">
              <Field label="计划名称" htmlFor="plan-name">
                <TextInput id="plan-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} />
              </Field>
              <Grid cols={2}>
                <Field label="每日新词" htmlFor="plan-new">
                  <TextInput
                    id="plan-new"
                    type="number"
                    min={0}
                    max={200}
                    value={dailyNew}
                    onChange={(event) => setDailyNew(Number(event.target.value))}
                  />
                </Field>
                <Field label="每日复习上限" htmlFor="plan-review">
                  <TextInput
                    id="plan-review"
                    type="number"
                    min={0}
                    max={500}
                    value={dailyReview}
                    onChange={(event) => setDailyReview(Number(event.target.value))}
                  />
                </Field>
              </Grid>
              <Field label="学习日" hint="学习日只影响提醒节奏，随时都可以主动学习。">
                <div className="tp-week">
                  {WEEKDAY_LABELS.map((label, weekday) => {
                    const on = days.includes(weekday);
                    return (
                      <button
                        key={label}
                        type="button"
                        className={`tp-day${on ? ' is-active' : ''}`}
                        aria-pressed={on}
                        onClick={() =>
                          setDays((prev) => (on ? prev.filter((day) => day !== weekday) : [...prev, weekday].sort()))
                        }
                      >
                        <span className="tp-day__name">{label}</span>
                        <span className="tp-day__num">{on ? '学' : '—'}</span>
                      </button>
                    );
                  })}
                </div>
              </Field>
              <p className="tp-small tp-muted">建议新词 10–20、复习 30–60。</p>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? '保存中…' : '保存计划'}
              </Button>
            </Stack>
          </form>
        </Card>

        <Section title="复习算法">
          <p className="tp-copy tp-muted">
            TAPIN 采用 SM-2 变体：每个词条记录难度系数与当前间隔。评分“重来”会在 10
            分钟后重现，“困难 / 良好 / 简单”分别以递减的倍率延长间隔，最长一年。
          </p>
        </Section>
      </Stack>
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
      <Stack gap="lg">
        <PageHeader
          eyebrow="LEARNING STATS"
          title="学习统计"
          description="近 30 天的学习量与正确率，全部来自真实的复习记录。"
        />
        {error ? <Notice tone="error">{error}</Notice> : null}

        <Grid cols={3}>
          <StatTile
            label="近 30 天学习"
            value={totals.newLearned + totals.reviewed}
            unit="词"
            hint={`新词 ${totals.newLearned} · 复习 ${totals.reviewed}`}
            tone="cyan"
          />
          <StatTile
            label="正确率"
            value={totals.correct + totals.wrong ? `${percent(totals.correct, totals.correct + totals.wrong)}%` : '—'}
            hint={`正确 ${totals.correct} / 错误 ${totals.wrong}`}
            tone="mint"
          />
          <StatTile
            label="累计时长"
            value={formatDuration(totals.studyMs)}
            hint={`连续 ${streak} 天`}
            tone="violet"
          />
        </Grid>

        <Section title="每日学习量" meta="近 30 天 · 单位：词">
          {loading ? (
            <div style={{ display: 'grid', placeItems: 'center', height: 168 }}>
              <Spinner label="加载统计" />
            </div>
          ) : stats.length === 0 ? (
            <EmptyState
              title="还没有学习记录"
              hint="完成一次学习会话后，这里会出现柱状图。"
              icon="chart"
              action={
                <ButtonLink to="/study" variant="primary" size="sm">
                  开始学习
                </ButtonLink>
              }
            />
          ) : (
            <>
              <div className="tp-bars" role="img" aria-label="每日学习量柱状图">
                {stats.map((row, position) => {
                  const total = row.new_learned + row.reviewed;
                  const height = Math.max(total > 0 ? 6 : 2, Math.round((total / maxWords) * 100));
                  return (
                    <div
                      key={row.stat_date}
                      className={`tp-bars__col${total > 0 && total === maxWords ? ' is-peak' : ''}`}
                      title={`${row.stat_date}：新学 ${row.new_learned}，复习 ${row.reviewed}`}
                    >
                      {position % 5 === 0 ? <div className="tp-bars__value">{total}</div> : null}
                      <div className="tp-bars__bar" style={{ height: `${height}%` }} />
                      <div className="tp-bars__label">{position % 5 === 0 ? row.stat_date.slice(5) : ''}</div>
                    </div>
                  );
                })}
              </div>
              <div className="tp-heat" style={{ marginTop: 18 }}>
                {Array.from({ length: 30 }, (_, offset) => {
                  const date = new Date();
                  date.setDate(date.getDate() - (29 - offset));
                  const key = localDateKey(date);
                  const row = stats.find((item) => item.stat_date === key);
                  const total = row ? row.new_learned + row.reviewed : 0;
                  const level = total === 0 ? 0 : total < 5 ? 1 : total < 15 ? 2 : total < 30 ? 3 : 4;
                  return (
                    <span
                      key={key}
                      className={`tp-heat__cell${level > 0 ? ` l${level}` : ''}`}
                      title={`${key}：${total} 词`}
                    />
                  );
                })}
              </div>
              <div className="tp-legend">
                <span>少</span>
                <i />
                <i className="l2" />
                <i className="l3" />
                <i className="l4" />
                <span>多</span>
                <span style={{ marginLeft: 'auto' }}>今天 {todayKey}</span>
              </div>
            </>
          )}
        </Section>

        <div className="tp-home-split">
          <Section title="最近 7 天" meta="按日汇总">
            {last7.length === 0 ? (
              <p className="tp-small tp-muted">暂无数据</p>
            ) : (
              <table className="tp-table">
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>新学</th>
                    <th>复习</th>
                    <th>正确率</th>
                  </tr>
                </thead>
                <tbody>
                  {last7.map((row) => (
                    <tr key={row.stat_date}>
                      <td>{row.stat_date.slice(5)}</td>
                      <td className="tp-num">{row.new_learned}</td>
                      <td className="tp-num">{row.reviewed}</td>
                      <td>{row.correct + row.wrong ? `${percent(row.correct, row.correct + row.wrong)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <Section title="最近会话" meta="最近 10 次已完成">
            {sessions.length === 0 ? (
              <p className="tp-small tp-muted">还没有完成的会话。</p>
            ) : (
              <List>
                {sessions.map((session) => (
                  <ListRow
                    key={session.id}
                    to={`/result/${session.id}`}
                    title={`${session.mode === 'new' ? '新词' : session.mode === 'review' ? '复习' : '混合'} · ${
                      session.new_count + session.review_count
                    } 词`}
                    meta={formatDate(session.started_at, true)}
                    trail={<Badge>{formatDuration(session.duration_ms)}</Badge>}
                  />
                ))}
              </List>
            )}
          </Section>
        </div>
      </Stack>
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
  const accuracy =
    session && session.correct_count + session.wrong_count > 0
      ? percent(session.correct_count, session.correct_count + session.wrong_count)
      : 0;

  return (
    <Page width="narrow">
      <Stack gap="lg">
        <PageHeader eyebrow="SESSION RESULT" title="学习结果" description="本次会话已经结算，并写入每日统计。" />
        {error ? <Notice tone="error">{error}</Notice> : null}

        {loading ? (
          <div style={{ display: 'grid', placeItems: 'center', minHeight: 220 }}>
            <Spinner label="加载学习结果" />
          </div>
        ) : null}

        {!loading && !session ? (
          <EmptyState
            title="没有找到这次学习记录"
            hint="可能是会话已被删除，或链接不正确。"
            icon="chart"
            action={
              <ButtonLink to="/stats" variant="primary">
                查看统计
              </ButtonLink>
            }
          />
        ) : null}

        {session ? (
          <>
            <section className="tp-result-hero">
              <div>
                <div className="tp-result-hero__kicker">SESSION RESULT</div>
                <div className="tp-result-hero__title">
                  {accuracy >= 80 ? '记忆状态很好' : accuracy >= 60 ? '保持节奏' : '需要再巩固'}
                </div>
                <div className="tp-result-hero__sub">
                  {session.mode === 'new' ? '新词' : session.mode === 'review' ? '复习' : '混合'} ·{' '}
                  {formatDuration(session.duration_ms)} · {formatDate(session.started_at, true)}
                </div>
              </div>
              <div className="tp-result-score">
                {accuracy}
                <span>%</span>
                <div style={{ fontSize: 'var(--t-fs-caption)', fontWeight: 600, letterSpacing: '0.08em', marginTop: 6 }}>
                  正确率
                </div>
              </div>
            </section>

            <dl className="tp-result-stats">
              <div>
                <dt>新词</dt>
                <dd>{session.new_count}</dd>
              </div>
              <div>
                <dt>复习</dt>
                <dd>{session.review_count}</dd>
              </div>
              <div>
                <dt>正确</dt>
                <dd>{session.correct_count}</dd>
              </div>
              <div>
                <dt>错误</dt>
                <dd>{session.wrong_count}</dd>
              </div>
            </dl>

            <Inline gap="sm">
              <ButtonLink to="/study" variant="primary">
                再学一组
              </ButtonLink>
              <ButtonLink to="/stats">学习统计</ButtonLink>
              <span style={{ flex: 1 }} />
              <ButtonLink to="/home" variant="ghost">
                返回首页
              </ButtonLink>
            </Inline>

            <Section title="答题明细" meta={`共 ${answers.length} 条`}>
              {answers.length === 0 ? (
                <p className="tp-small tp-muted">这次会话没有作答记录。</p>
              ) : (
                <List>
                  {answers.map((answer, position) => {
                    const entry = getEntry(answer.entry_key);
                    return (
                      <ListRow
                        key={`${answer.entry_key}-${position}`}
                        lead={<span className="tp-num tp-small tp-muted" style={{ width: 24 }}>{position + 1}</span>}
                        title={entry?.term ?? answer.entry_key}
                        meta={entry?.reading ?? ''}
                        trail={
                          <Badge tone={answer.correct ? 'success' : 'danger'}>
                            {GRADE_LABELS[(answer.grade as Grade) ?? 0]}
                          </Badge>
                        }
                      />
                    );
                  })}
                </List>
              )}
            </Section>

            {user ? <div className="tp-caption" style={{ textAlign: 'center' }}>学习记录归属于当前账号</div> : null}
          </>
        ) : null}
      </Stack>
    </Page>
  );
}
