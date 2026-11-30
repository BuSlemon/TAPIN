import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Page } from '../components/AppShell';
import { Progress, Stat } from '../components/ui';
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
  const dateText = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());

  return (
    <Page>
      <section className="hero home-hero">
        <div className="row">
          <div>
            <div className="hero-kicker">{dateText}</div>
            <h1>
              {greeting()}，{name}
            </h1>
            <p className="hero-sub">今天已学习 {todayDone} 个词，连续 {today.streak} 天。</p>
          </div>
          <div className="spacer" />
          <Link className="btn btn-dark" to="/study">
            开始学习
          </Link>
        </div>
        <div className="hero-progress">
          <Progress label="今日目标" value={todayDone} max={goal} />
        </div>
      </section>

      {error ? <div className="notice notice-error">{error}</div> : null}

      <section className="activity-grid">
        <Stat label="待复习" value={loading ? '…' : due} hint="按记忆曲线到期" accent="violet" />
        <Stat label="今日新学" value={today.newLearned} hint={`计划 ${plan?.daily_new ?? 10} 词`} accent="cyan" />
        <Stat label="连续天数" value={`${today.streak} 天`} hint="完成一次学习会话即记一天" accent="brand" />
        <Stat label="累计掌握" value={learned} hint={`辞书共 ${totalWords} 词`} accent="mint" />
      </section>

      <div className="home-columns">
        <section className="card">
          <div className="row">
            <h2 className="card-title">今日学习</h2>
            <span className="spacer" />
            <span className="badge badge-brand">{plan ? `${plan.daily_new} 新 / ${plan.daily_review} 复习` : '计划加载中'}</span>
          </div>
          <div className="quick-actions">
            <Link className="quick-action quick-new" to="/study?mode=new">
              <div className="quick-icon">新</div>
              <div>
                <strong>学习新词</strong>
                <span className="small muted">剩余 {newAvailable} 个新词额度</span>
              </div>
            </Link>
            <Link className="quick-action quick-review" to="/study?mode=review">
              <div className="quick-icon">复</div>
              <div>
                <strong>复习到期</strong>
                <span className="small muted">{due} 个词等待巩固</span>
              </div>
            </Link>
            <Link className="quick-action quick-mixed" to="/study?mode=mixed">
              <div className="quick-icon">混</div>
              <div>
                <strong>混合学习</strong>
                <span className="small muted">新词与复习交替进行</span>
              </div>
            </Link>
          </div>
          <div className="divider" />
          <div className="row">
            <h3 className="small muted">最近到期</h3>
            <span className="spacer" />
            <Link className="small link" to="/review">
              查看全部
            </Link>
          </div>
          {preview.length === 0 ? (
            <div className="empty empty-compact">
              <div className="card-title">暂无到期词条</div>
              <div className="small">去学习一些新词，或者稍后再来复习。</div>
            </div>
          ) : (
            <ul className="compact-list">
              {preview.map((card) => (
                <li key={card.item.id}>
                  <Link to={`/word/${card.entry.id}`} className="list-row">
                    <span className="term-cell">
                      <span className="jp">{card.entry.term}</span>
                      <span className="small muted">{card.entry.reading}</span>
                    </span>
                    <span className="spacer" />
                    <span className="small muted">{card.entry.meanings.slice(0, 2).join('；')}</span>
                    <span className={`badge ${card.mode === 'new' ? 'badge-brand' : 'badge-warn'}`}>
                      {card.mode === 'new' ? '新' : '复习'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="stack">
          <section className="card">
            <div className="row">
              <h2 className="card-title">快捷入口</h2>
              <span className="spacer" />
              <Link className="small link" to="/overview">
                总览
              </Link>
            </div>
            <div className="shortcut-grid">
              <Link to="/dictionary" className="shortcut">
                <span className="shortcut-dot dot-cyan" />
                查辞书
              </Link>
              <Link to="/ai" className="shortcut">
                <span className="shortcut-dot dot-lemon" />
                AI 助手
              </Link>
              <Link to="/community" className="shortcut">
                <span className="shortcut-dot dot-pink" />
                学习社区
              </Link>
              <Link to="/notes" className="shortcut">
                <span className="shortcut-dot dot-mint" />
                写笔记
              </Link>
              <Link to="/plan" className="shortcut">
                <span className="shortcut-dot dot-violet" />
                学习计划
              </Link>
              <Link to="/stats" className="shortcut">
                <span className="shortcut-dot dot-brand" />
                学习统计
              </Link>
            </div>
          </section>

          <section className="card">
            <div className="row">
              <h2 className="card-title">最近笔记</h2>
              <span className="spacer" />
              <Link className="small link" to="/notes">
                全部
              </Link>
            </div>
            {notes.length === 0 ? (
              <div className="empty empty-compact">
                <div className="small">还没有笔记，记录第一个语法点吧。</div>
              </div>
            ) : (
              <ul className="compact-list">
                {notes.map((note) => (
                  <li key={note.id}>
                    <Link to="/notes" className="list-row">
                      <div className="stack-sm" style={{ gap: 2 }}>
                        <span>{note.title || '无标题笔记'}</span>
                        <span className="tiny muted">{note.body_text.slice(0, 36) || '空白笔记'}</span>
                      </div>
                      <span className="spacer" />
                      <span className="tiny muted">{relativeTime(note.updated_at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card card-flat">
            <div className="small muted">今日学习时长</div>
            <div className="stat-num">{formatDuration(today.studyMs)}</div>
            <div className="small muted">
              正确率{' '}
              {today.correct + today.wrong > 0 ? `${percent(today.correct, today.correct + today.wrong)}%` : '—'}
            </div>
          </section>
        </div>
      </div>
    </Page>
  );
}
