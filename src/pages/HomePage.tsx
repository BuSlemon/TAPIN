import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  Grid,
  Icon,
  Inline,
  List,
  ListRow,
  Meter,
  Notice,
  Page,
  Section,
  Stack,
  StatTile,
} from '../ui';
import { useAuth } from '../lib/auth';
import { loadDictionary } from '../lib/dict';
import { supabase } from '../lib/supabase';
import {
  countStudyState,
  ensurePlan,
  getDailyStats,
  getDuePreview,
  getTodayStat,
  type QueueCard,
  type StudyPlan,
} from '../lib/study';
import { formatDuration, greeting, percent, relativeTime } from '../lib/utils';

type NoteRow = { id: string; title: string; body_text: string; updated_at: string };

export function HomePage() {
  const { profile } = useAuth();
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [due, setDue] = useState(0);
  const [newAvailable, setNewAvailable] = useState(0);
  const [learned, setLearned] = useState(0);
  const [today, setToday] = useState({ newLearned: 0, reviewed: 0, correct: 0, wrong: 0, studyMs: 0, streak: 0 });
  const [totalWords, setTotalWords] = useState(0);
  const [preview, setPreview] = useState<QueueCard[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const currentPlan = await ensurePlan();
        const [snapshot, todayStat, cards, dict, noteResult, stats] = await Promise.all([
          countStudyState(currentPlan),
          getTodayStat(),
          getDuePreview(4),
          loadDictionary(),
          supabase.from('notes').select('id,title,body_text,updated_at').order('updated_at', { ascending: false }).limit(2),
          getDailyStats(30),
        ]);
        if (!active) return;
        setPlan(currentPlan);
        setDue(snapshot.due);
        setNewAvailable(snapshot.newAvailable);
        setLearned(snapshot.learned);
        setTotalWords(dict.entries.length);
        setPreview(cards);
        setNotes((noteResult.data ?? []) as NoteRow[]);
        setToday({
          newLearned: todayStat?.new_learned ?? 0,
          reviewed: todayStat?.reviewed ?? 0,
          correct: todayStat?.correct ?? 0,
          wrong: todayStat?.wrong ?? 0,
          studyMs: todayStat?.study_ms ?? 0,
          streak: stats.length ? stats[stats.length - 1].streak : (todayStat?.streak ?? 0),
        });
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : '加载失败');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const name = profile?.display_name ?? '学习者';
  const todayDone = today.newLearned + today.reviewed;
  const goal = plan ? plan.daily_new + plan.daily_review : 40;
  const accuracy = today.correct + today.wrong > 0 ? percent(today.correct, today.correct + today.wrong) : null;
  const dateText = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());

  return (
    <Page className="tp-home">
      <Stack gap="lg">
        <section className="tp-hero">
          <div className="tp-hero__main">
            <div className="tp-hero__kicker">{dateText}</div>
            <h1 className="tp-hero__title">
              {greeting()}，<b>{name}</b>
            </h1>
            <p className="tp-hero__sub">
              今天已学习 {todayDone} 个词，连续 {today.streak} 天。按自己的节奏，把每一天的词都留下来。
            </p>
            <div className="tp-hero__actions">
              <ButtonLink to="/study" variant="ink" size="lg">
                开始学习
                <Icon name="arrow" size={16} />
              </ButtonLink>
              <ButtonLink to="/plan" variant="outline" size="lg">
                查看计划
              </ButtonLink>
            </div>
            <div style={{ maxWidth: 420, marginTop: 22 }}>
              <Meter value={todayDone} max={goal} label="今日目标" hint={`${todayDone} / ${goal}`} tone="mint" />
            </div>
          </div>
          <aside className="tp-hero__side">
            <div className="tp-hero__side-label">连续学习</div>
            <div>
              <div className="tp-hero__streak">
                {today.streak}
                <span> 天</span>
              </div>
              <div className="tp-hero__side-foot">
                <Icon name="flame" size={14} />
                完成一次学习会话即记一天
              </div>
            </div>
          </aside>
        </section>

        {error ? <Notice tone="error" title="数据加载失败">{error}</Notice> : null}

        <Grid cols={4}>
          <StatTile label="待复习" value={loading ? '…' : due} hint="按记忆曲线到期" tone="violet" />
          <StatTile label="今日新学" value={today.newLearned} unit="词" hint={`计划 ${plan?.daily_new ?? 10} 词`} tone="cyan" />
          <StatTile label="今日复习" value={today.reviewed} unit="词" hint={`计划 ${plan?.daily_review ?? 30} 词`} tone="brand" />
          <StatTile label="累计掌握" value={learned} unit="词" hint={`辞书共 ${totalWords} 词`} tone="mint" />
        </Grid>

        <div className="tp-home-split">
          <Section
            title="今日学习"
            meta={plan ? `每日 ${plan.daily_new} 新词 / ${plan.daily_review} 复习` : '计划加载中'}
            action={<Badge tone="brand">{todayDone} / {goal}</Badge>}
          >
            <Stack gap="md">
              <div className="tp-quick">
                <Link className="tp-quick__item" to="/study?mode=new">
                  <span className="tp-quick__icon">
                    <Icon name="plus" size={18} />
                  </span>
                  <span className="tp-quick__title">学习新词</span>
                  <span className="tp-quick__hint">剩余 {newAvailable} 个额度</span>
                </Link>
                <Link className="tp-quick__item" to="/study?mode=review">
                  <span className="tp-quick__icon">
                    <Icon name="refresh" size={18} />
                  </span>
                  <span className="tp-quick__title">复习到期</span>
                  <span className="tp-quick__hint">{due} 个词待巩固</span>
                </Link>
                <Link className="tp-quick__item" to="/study?mode=mixed">
                  <span className="tp-quick__icon">
                    <Icon name="layers" size={18} />
                  </span>
                  <span className="tp-quick__title">混合学习</span>
                  <span className="tp-quick__hint">新词与复习交替</span>
                </Link>
                <Link className="tp-quick__item" to="/review">
                  <span className="tp-quick__icon">
                    <Icon name="calendar" size={18} />
                  </span>
                  <span className="tp-quick__title">复习队列</span>
                  <span className="tp-quick__hint">查看全部到期</span>
                </Link>
              </div>

              <div>
                <Inline justify="between" align="center">
                  <span className="tp-caption">最近到期</span>
                  <Link className="tp-link tp-small" to="/review">
                    查看全部
                  </Link>
                </Inline>
                {preview.length === 0 ? (
                  <EmptyState
                    title="暂无到期词条"
                    hint="去学习一些新词，或者稍后再来复习。"
                    icon="layers"
                    action={
                      <ButtonLink to="/study" variant="primary" size="sm">
                        去学习
                      </ButtonLink>
                    }
                  />
                ) : (
                  <div>
                    {preview.map((card) => (
                      <Link key={card.item.id} to={`/word/${card.entry.id}`} className="tp-word-chip">
                        <span className="tp-word-chip__term">{card.entry.term}</span>
                        <span className="tp-word-chip__reading">{card.entry.reading}</span>
                        <span className="tp-word-chip__meaning">{card.entry.meanings.slice(0, 2).join('；')}</span>
                        <Badge tone={card.mode === 'new' ? 'brand' : 'warning'}>{card.mode === 'new' ? '新' : '复习'}</Badge>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </Stack>
          </Section>

          <Stack gap="md">
            <Card className="tp-card--padded">
              <div className="tp-today">
                <div>
                  <div className="tp-today__value">{formatDuration(today.studyMs)}</div>
                  <div className="tp-today__label">今日时长</div>
                </div>
                <div>
                  <div className="tp-today__value">{accuracy === null ? '—' : `${accuracy}%`}</div>
                  <div className="tp-today__label">正确率</div>
                </div>
                <div>
                  <div className="tp-today__value">{todayDone}</div>
                  <div className="tp-today__label">完成词数</div>
                </div>
              </div>
            </Card>

            <Section
              title="快捷入口"
              action={
                <Link className="tp-link tp-small" to="/overview">
                  总览
                </Link>
              }
            >
              <List>
                <ListRow
                  to="/dictionary"
                  title="查辞书"
                  meta="N5–N4 核心词汇"
                  lead={<Icon name="book" size={18} />}
                  trail={<Icon name="arrow" size={14} />}
                />
                <ListRow
                  to="/ai"
                  title="AI 助手"
                  meta="日语问答与陪练"
                  lead={<Icon name="sparkles" size={18} />}
                  trail={<Icon name="arrow" size={14} />}
                />
                <ListRow
                  to="/community"
                  title="学习社区"
                  meta="加入学习房间"
                  lead={<Icon name="users" size={18} />}
                  trail={<Icon name="arrow" size={14} />}
                />
                <ListRow
                  to="/notes"
                  title="写笔记"
                  meta="记录语法与例句"
                  lead={<Icon name="note" size={18} />}
                  trail={<Icon name="arrow" size={14} />}
                />
              </List>
            </Section>

            <Section
              title="最近笔记"
              action={
                <Link className="tp-link tp-small" to="/notes">
                  全部
                </Link>
              }
            >
              {notes.length === 0 ? (
                <p className="tp-small tp-muted">还没有笔记，记录第一个语法点吧。</p>
              ) : (
                <List>
                  {notes.map((note) => (
                    <ListRow
                      key={note.id}
                      to="/notes"
                      title={note.title || '无标题笔记'}
                      meta={note.body_text.slice(0, 36) || '空白笔记'}
                      trail={relativeTime(note.updated_at)}
                    />
                  ))}
                </List>
              )}
            </Section>
          </Stack>
        </div>
      </Stack>
    </Page>
  );
}
