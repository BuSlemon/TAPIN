import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Badge,
  Button,
  Field,
  Icon,
  IconButton,
  Input,
  Notice,
  PageHeader,
  Panel,
  Progress,
  Segmented,
  Select,
  Spinner,
  Stat,
  useConfirm,
  useToast,
} from '../ds';
import { useMotionPrefs } from '../motion';
import { ease, spring } from '../motion/tokens';
import { definitionPreset, studyPreset } from '../motion/presets';
import { loadDictionary, type DictEntry } from '../lib/dict';
import { WORDBOOK_LABELS, loadPlanPrefs, savePlanPrefs, type PlanOrder, type Wordbook } from '../lib/planPrefs';
import type { Grade } from '../lib/srs';
import {
  WEEKDAY_LABELS,
  abandonSession,
  buildQueue,
  countStudyState,
  ensurePlan,
  finishSession,
  getPlanDays,
  getSessionResult,
  gradeCard,
  savePlan,
  startSession,
  type QueueCard,
  type StudyPlan,
} from '../lib/study';
import { errorMessage, formatDuration, percent } from '../lib/utils';
import '../styles/study.css';

type Mode = 'new' | 'review' | 'mixed';
type Judgment = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS';
type View = 'answering' | 'feedback' | 'definition';

type Option = { label: string; correct: boolean };

type LocalStats = {
  perfect: number;
  great: number;
  good: number;
  miss: number;
  maxCombo: number;
  total: number;
  correct: number;
  durationMs: number;
  mode: Mode;
  extra: boolean;
};

const MODE_LABELS: Record<Mode, string> = { new: '学习新词', review: '复习到期', mixed: '混合学习' };
const MODE_HINTS: Record<Mode, string> = {
  new: '今天第一次见到这些词，先建立印象。',
  review: '按遗忘曲线到期的词，趁还记得时巩固。',
  mixed: '新词与到期复习合并成一轮，适合日常推进。',
};

function normalizeMode(raw: string | null): Mode {
  return raw === 'new' || raw === 'review' || raw === 'mixed' ? raw : 'mixed';
}

/** 时长只决定本轮卡片上限，不强制固定词数，也不会自动跳题。 */
function durationCardCount(minutes: 3 | 5 | 10): number {
  return minutes === 3 ? 8 : minutes === 5 ? 14 : 28;
}

function shuffle<T>(input: T[]): T[] {
  const list = [...input];
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function statsKey(sessionId: string): string {
  return `tapin-session-stats:${sessionId}`;
}

export function readLocalStats(sessionId: string): LocalStats | null {
  try {
    const raw = window.sessionStorage.getItem(statsKey(sessionId));
    return raw ? (JSON.parse(raw) as LocalStats) : null;
  } catch {
    return null;
  }
}

function writeLocalStats(sessionId: string, stats: LocalStats): void {
  try {
    window.sessionStorage.setItem(statsKey(sessionId), JSON.stringify(stats));
  } catch {
    /* 忽略存储失败 */
  }
}

/* ================================================================== */
/* 学习 / 复习：同一连续场景                                           */
/* ================================================================== */

export function StudyPage() {
  const [params] = useSearchParams();
  const mode = normalizeMode(params.get('mode'));
  return <StudyRunner key={mode} initialMode={mode} review={false} />;
}

export function ReviewPage() {
  return <StudyRunner key="review" initialMode="review" review />;
}

function StudyRunner({ initialMode, review }: { initialMode: Mode; review: boolean }) {
  const navigate = useNavigate();
  const { confirm, confirmNode } = useConfirm();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [counts, setCounts] = useState({ due: 0, newAvailable: 0, learned: 0, hidden: 0 });
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [session, setSession] = useState<{ id: string; cards: QueueCard[]; pool: DictEntry[] } | null>(null);
  const [minutes, setMinutes] = useState<3 | 5 | 10>(5);
  const [extra, setExtra] = useState(false);

  const reload = useCallback(async () => {
    try {
      const currentPlan = await ensurePlan();
      const snapshot = await countStudyState(currentPlan);
      setPlan(currentPlan);
      setCounts(snapshot);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function start() {
    if (!plan || starting) return;
    setStarting(true);
    setError('');
    setNotice('');
    try {
      const prefs = loadPlanPrefs();
      let fullQueue = await buildQueue(mode, plan);
      if (prefs.wordbook !== 'all' && prefs.wordbook !== 'custom') {
        const level = prefs.wordbook === 'en' ? 'EN' : prefs.wordbook;
        fullQueue = fullQueue.filter((card) => card.entry.level === level || card.entry.pos === 'en');
      }
      if (!fullQueue.length) {
        setNotice('当前词库与本轮模式没有可学习的词条。可以调整计划或词库设置。');
        return;
      }
      if (prefs.order === 'random') fullQueue = shuffle(fullQueue);
      const queue = fullQueue.slice(0, durationCardCount(minutes));
      const dict = await loadDictionary();
      const id = await startSession(mode, plan.id);
      setSession({ id, cards: queue, pool: dict.entries });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  }

  async function exit() {
    if (!session) return;
    const ok = await confirm('结束本次学习？', '已作答的部分会保留在统计中。');
    if (!ok) return;
    await abandonSession(session.id);
    navigate('/home');
  }

  if (session) {
    return (
      <StudyScene
        sessionId={session.id}
        cards={session.cards}
        pool={session.pool}
        mode={mode}
        extra={extra}
        onExit={() => void exit()}
        onFinish={(id, _durationMs, local) => {
          writeLocalStats(id, local);
          navigate(`/result/${id}`, { replace: true });
        }}
      />
    );
  }

  const available = counts.due + Math.min(counts.newAvailable, plan?.daily_new ?? 0);
  const done = Math.min(available, durationCardCount(minutes));

  return (
    <div className="page page--narrow study">
      <PageHeader
        eyebrow={review ? '复习' : '学习'}
        title={review ? '到期复习' : '今天学什么'}
        subtitle={MODE_HINTS[mode]}
        back={<IconButton icon="arrow-left" label="返回首页" onClick={() => navigate('/home')} />}
        actions={<Badge tone={review ? 'violet' : 'brand'}>{review ? '复习模式' : MODE_LABELS[mode]}</Badge>}
      />
      {error ? (
        <Notice tone="wrong" title="加载失败" onClose={() => setError('')}>
          {error}
        </Notice>
      ) : null}
      {notice ? <Notice tone="info">{notice}</Notice> : null}

      <Panel className="study-setup">
        {loading || !plan ? (
          <div className="study-setup__loading">
            <Spinner />
            <span>正在读取学习计划…</span>
          </div>
        ) : (
          <>
            <div className="study-setup__stats">
              <Stat label="待复习" value={counts.due} tone="violet" hint="已到复习时间" />
              <Stat label="新词额度" value={Math.min(counts.newAvailable, plan.daily_new)} hint={`计划每日 ${plan.daily_new} 个`} />
              <Stat label="已掌握" value={counts.learned} hint="累计学习过的词" />
              <Stat label="今日目标" value={plan.daily_new + plan.daily_review} tone="brand" hint="新词 + 复习" />
            </div>

            {!review ? (
              <Segmented<Mode>
                value={mode}
                onChange={setMode}
                ariaLabel="学习模式"
                options={[
                  { value: 'mixed', label: '混合' },
                  { value: 'new', label: '新词' },
                  { value: 'review', label: '复习' },
                ]}
              />
            ) : null}

            <Segmented<'3' | '5' | '10'>
              value={String(minutes) as '3' | '5' | '10'}
              onChange={(value) => setMinutes(Number(value) as 3 | 5 | 10)}
              ariaLabel="学习时长"
              options={[
                { value: '3', label: '3 分钟' },
                { value: '5', label: '5 分钟' },
                { value: '10', label: '10 分钟' },
              ]}
            />

            <button
              type="button"
              className={`study-extra${extra ? ' is-on' : ''}`}
              onClick={() => setExtra((value) => !value)}
              aria-pressed={extra}
            >
              <span className="study-extra__mark" aria-hidden="true" />
              额外挑战 · N1 难度
              <em>{extra ? '已开启，全对可达成 101%' : '可选，不影响常规评分'}</em>
            </button>

            <p className="study-setup__note">
              {review
                ? `本轮将按到期顺序复习，时长 ${minutes} 分钟（约 ${durationCardCount(minutes)} 张），答错的词会回到短间隔。`
                : `本计划：${plan.name}。时长 ${minutes} 分钟（约 ${durationCardCount(minutes)} 张），按「释义 → 四选一 → 释义确认」连续作答，答错会记录为需要重学。`}
            </p>

            <div className="study-setup__actions">
              <Button variant="primary" size="lg" icon="play" loading={starting} onClick={() => void start()}>
                开始{review ? '复习' : '学习'}
              </Button>
              <Button size="lg" icon="calendar" onClick={() => navigate('/plan')}>
                调整计划
              </Button>
              <span className="study-setup__count">
                {done > 0 ? `预计 ${done} 张卡片` : '当前没有待学卡片'}
              </span>
            </div>
          </>
        )}
      </Panel>
      {confirmNode}
    </div>
  );
}

function buildOptions(entry: DictEntry, pool: DictEntry[], seed: number): Option[] {
  const correct = (entry.meanings[0] ?? entry.term).trim();
  const used = new Set<string>([correct]);
  const distractors: string[] = [];
  let cursor = seed % Math.max(pool.length, 1);
  for (let step = 0; step < pool.length && distractors.length < 3; step += 1) {
    cursor = (cursor * 31 + 17 + step * 7) % Math.max(pool.length, 1);
    const candidate = pool[cursor];
    if (!candidate || candidate.id === entry.id) continue;
    const meaning = (candidate.meanings[0] ?? candidate.term).trim();
    if (!meaning || used.has(meaning)) continue;
    used.add(meaning);
    distractors.push(meaning);
  }
  const fillers = ['与时间有关的表达', '表示程度的副词', '日常寒暄用语', '描述动作的动词'];
  let f = 0;
  while (distractors.length < 3) {
    const extra = fillers[f % fillers.length];
    f += 1;
    if (!used.has(extra)) {
      used.add(extra);
      distractors.push(extra);
    }
  }
  const options: Option[] = [{ label: correct, correct: true }, ...distractors.map((label) => ({ label, correct: false }))];
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = (seed * (i + 3) + i * 11) % (i + 1);
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}

function seedOf(text: string): number {
  let hash = 7;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) % 100000;
  return hash;
}

function StudyScene({
  sessionId,
  cards,
  pool,
  mode,
  extra,
  onExit,
  onFinish,
}: {
  sessionId: string;
  cards: QueueCard[];
  pool: DictEntry[];
  mode: Mode;
  extra: boolean;
  onExit: () => void;
  onFinish: (sessionId: string, durationMs: number, stats: LocalStats) => void;
}) {
  const { reduced, allowParticles, allowSound } = useMotionPrefs();
  const [index, setIndex] = useState(0);
  const [view, setView] = useState<View>('answering');
  const [picked, setPicked] = useState<string | null>(null);
  const [judgment, setJudgment] = useState<Judgment | null>(null);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [counts, setCounts] = useState({ perfect: 0, great: 0, good: 0, miss: 0 });
  const [canContinue, setCanContinue] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [error, setError] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [burstKey, setBurstKey] = useState(0);

  const startedAt = useRef(Date.now());
  const cardStart = useRef(Date.now());
  const pending = useRef<Promise<void>>(Promise.resolve());
  const timers = useRef<number[]>([]);

  const card = cards[index];
  const total = cards.length;
  const done = counts.perfect + counts.great + counts.good + counts.miss;
  const accuracy = done ? percent(counts.perfect + counts.great + counts.good, done) : 0;

  const options = useMemo(() => {
    if (!card) return [];
    return buildOptions(card.entry, pool, seedOf(`${card.entry.id}:${index}`));
  }, [card, index, pool]);

  const speak = useCallback(
    (text: string) => {
      if (!allowSound || !soundOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'ja-JP';
        utterance.rate = 0.9;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      } catch {
        /* 朗读不可用时静默降级 */
      }
    },
    [allowSound, soundOn],
  );

  useEffect(() => {
    const list = timers.current;
    return () => {
      list.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const advance = useCallback(async () => {
    const next = index + 1;
    if (next >= cards.length) {
      setFinishing(true);
      try {
        await pending.current;
        const durationMs = Date.now() - startedAt.current;
        await finishSession(sessionId, durationMs);
        onFinish(sessionId, durationMs, {
          ...counts,
          maxCombo,
          total: cards.length,
          correct: counts.perfect + counts.great + counts.good,
          durationMs,
          mode,
          extra,
        });
      } catch (err) {
        setError(errorMessage(err));
        setFinishing(false);
        setView('definition');
      }
      return;
    }
    setIndex(next);
    setPicked(null);
    setJudgment(null);
    setCanContinue(false);
    setView('answering');
    cardStart.current = Date.now();
  }, [cards.length, counts, extra, index, maxCombo, mode, onFinish, sessionId]);

  const choose = useCallback(
    (option: Option) => {
      if (view !== 'answering' || !card) return;
      const elapsed = Date.now() - cardStart.current;
      const correct = option.correct;
      const result: Judgment = correct ? (elapsed <= 1800 ? 'PERFECT' : elapsed <= 3200 ? 'GREAT' : 'GOOD') : 'MISS';
      const grade: Grade = correct ? (result === 'PERFECT' ? 3 : 2) : 0;

      setPicked(option.label);
      setJudgment(result);
      setView('feedback');
      setCounts((prev) => ({
        perfect: prev.perfect + (result === 'PERFECT' ? 1 : 0),
        great: prev.great + (result === 'GREAT' ? 1 : 0),
        good: prev.good + (result === 'GOOD' ? 1 : 0),
        miss: prev.miss + (result === 'MISS' ? 1 : 0),
      }));
      if (correct) {
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        setMaxCombo((best) => Math.max(best, nextCombo));
        if (allowParticles) setBurstKey((key) => key + 1);
        speak(card.entry.term);
      } else {
        setCombo(0);
      }

      pending.current = pending.current
        .then(() => gradeCard(card, grade, sessionId, elapsed))
        .catch((err: unknown) => {
          setError(errorMessage(err));
        });

      const feedbackMs = reduced ? 0 : studyPreset.feedback * 1000;
      timers.current.push(
        window.setTimeout(() => setView('definition'), feedbackMs),
        window.setTimeout(() => setCanContinue(true), reduced ? 0 : definitionPreset.holdAfterAnswer),
      );
    },
    [allowParticles, card, combo, reduced, sessionId, speak, view],
  );

  const next = useCallback(() => {
    if (!canContinue || view !== 'definition' || finishing) return;
    setCanContinue(false);
    void advance();
  }, [advance, canContinue, finishing, view]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') return;
      if (view === 'answering' && ['1', '2', '3', '4'].includes(event.key)) {
        const option = options[Number(event.key) - 1];
        if (option) {
          event.preventDefault();
          choose(option);
        }
      } else if (view === 'definition' && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        next();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [choose, next, options, view]);

  if (!card) return null;

  const promptIsJp = card.item.direction !== 'zh2jp';
  const correctLabel = options.find((option) => option.correct)?.label ?? card.entry.meanings[0] ?? '';
  const pickedCorrect = options.find((option) => option.label === picked)?.correct ?? false;
  const viewKey = `${index}:${view === 'definition' ? 'def' : 'q'}`;

  return (
    <div className="study-run">
      <header className="study-run__bar">
        <div className="study-run__left">
          <Badge tone={mode === 'review' ? 'violet' : 'brand'}>{MODE_LABELS[mode]}</Badge>
          <span className="study-run__count num">
            {Math.min(index + 1, total)} / {total}
          </span>
          <span className="study-run__acc num">正确率 {accuracy}%</span>
        </div>
        <div className="study-run__right">
          <AnimatePresence>
            {combo > 1 ? (
              <motion.span
                key={combo}
                className="study-combo"
                initial={reduced ? false : { scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.7, opacity: 0 }}
                transition={spring.pop}
              >
                <Icon name="sparkle" size={15} />
                Combo {combo}
              </motion.span>
            ) : null}
          </AnimatePresence>
          <IconButton
            icon="volume"
            label={soundOn ? '关闭朗读' : '开启朗读'}
            size="sm"
            onClick={() => setSoundOn((value) => !value)}
            className={soundOn ? 'is-on' : undefined}
          />
          <Button variant="ghost" size="sm" onClick={onExit}>
            结束
          </Button>
        </div>
      </header>

      <div className="study-run__progress">
        <Progress value={done ? (done / total) * 100 : 0} label="学习进度" />
        <span className="num">{Math.round(done ? (done / total) * 100 : 0)}%</span>
      </div>

      {error ? (
        <div className="study-run__error">
          <Notice tone="wrong" title="同步失败" onClose={() => setError('')}>
            {error} 本轮仍可继续，稍后可在统计中核对。
          </Notice>
        </div>
      ) : null}

      <div className="study-stage">
        <AnimatePresence mode="wait" initial={false}>
          <motion.article
            key={viewKey}
            className="study-card"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 34 }}
            animate={{ opacity: 1, y: 0 }}
            exit={
              reduced
                ? { opacity: 0 }
                : { opacity: 0, y: -26, transition: { duration: definitionPreset.exit, ease: ease.in } }
            }
            transition={{ duration: reduced ? 0 : studyPreset.questionStagger, ease: ease.emph }}
          >
            <div className="study-card__top">
              <span className="study-card__type">
                {card.entry.level || '词条'} · {card.entry.pos || '未分类'}
                <span className="study-card__mode">{card.mode === 'new' ? '新词' : '复习'}</span>
              </span>
              <IconButton
                icon="volume"
                label="朗读"
                size="sm"
                onClick={() => speak(card.entry.term)}
                className="study-card__audio"
              />
            </div>

            {view === 'answering' || view === 'feedback' ? (
              <>
                <p className="study-prompt__sub">
                  {promptIsJp ? '选择最接近的中文含义' : '回想对应的日语词'}
                </p>
                <h2 className={cxPrompt(promptIsJp)}>
                  {promptIsJp ? card.entry.term : card.entry.meanings.join('；')}
                </h2>
                {promptIsJp && card.entry.reading ? <p className="study-prompt__reading">{card.entry.reading}</p> : null}

                {judgment && judgment !== 'MISS' && allowParticles ? (
                  <span key={burstKey} className="study-burst" aria-hidden="true">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <i key={i} style={{ ['--a' as string]: `${i * 36}deg`, ['--d' as string]: `${i % 2 ? 46 : 64}px` }} />
                    ))}
                  </span>
                ) : null}

                <div className={`study-options${judgment === 'MISS' && view === 'feedback' ? ' is-shake' : ''}`}>
                  {options.map((option, i) => {
                    const isPicked = picked === option.label;
                    const state =
                      view === 'feedback'
                        ? option.correct
                          ? 'is-correct'
                          : isPicked
                            ? 'is-wrong'
                            : 'is-dim'
                        : '';
                    return (
                      <motion.button
                        key={option.label}
                        type="button"
                        className={`study-option ${state}`}
                        onClick={() => choose(option)}
                        disabled={view !== 'answering'}
                        initial={reduced ? false : { opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: reduced ? 0 : 0.2,
                          delay: reduced ? 0 : 0.04 + i * 0.045,
                          ease: ease.out,
                        }}
                      >
                        <span className="study-option__key">{['A', 'B', 'C', 'D'][i]}</span>
                        <span className="study-option__label">{option.label}</span>
                        {view === 'feedback' && option.correct ? (
                          <Icon name="check" size={20} />
                        ) : view === 'feedback' && isPicked && !option.correct ? (
                          <Icon name="close" size={20} />
                        ) : null}
                      </motion.button>
                    );
                  })}
                </div>
                {view === 'feedback' ? (
                  <p className={`study-feedback study-feedback--${judgment === 'MISS' ? 'wrong' : 'correct'}`} role="status">
                    {judgment === 'MISS' ? `正确答案：${correctLabel}` : judgment}
                  </p>
                ) : (
                  <p className="study-hint">按 1–4 选择 · 作答后查看释义</p>
                )}
              </>
            ) : (
              <div className="study-def">
                <div className="study-def__head">
                  <span className={`study-def__verdict study-def__verdict--${pickedCorrect ? 'ok' : 'no'}`}>
                    <Icon name={pickedCorrect ? 'check' : 'close'} size={15} />
                    {pickedCorrect ? judgment ?? '正确' : '需要重学'}
                  </span>
                  <span className="study-def__term">{card.entry.term}</span>
                  <span className="study-def__reading">
                    {card.entry.reading}
                    {card.entry.romaji ? ` · ${card.entry.romaji}` : ''}
                  </span>
                </div>
                {!pickedCorrect ? <p className="study-def__answer">你选择：{picked} · 正确：{correctLabel}</p> : null}
                <ul className="study-def__meanings">
                  {card.entry.meanings.map((meaning) => (
                    <li key={meaning}>{meaning}</li>
                  ))}
                </ul>
                {card.entry.examples?.length ? (
                  <div className="study-def__examples">
                    {card.entry.examples.slice(0, 2).map((example) => (
                      <div key={example.jp} className="study-example">
                        <div className="study-example__jp">
                          {example.jp}
                          <button type="button" className="study-example__audio" onClick={() => speak(example.jp)} aria-label="朗读例句">
                            <Icon name="volume" size={14} />
                          </button>
                        </div>
                        <div className="study-example__zh">{example.zh}</div>
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="study-def__foot">
                  <span className="study-def__meta">
                    {card.mode === 'new' ? '新词' : '复习'} · 连击 {combo}
                    {error ? ' · 同步异常' : ''}
                  </span>
                  <Button variant="primary" size="lg" iconRight="arrow-right" disabled={!canContinue} loading={finishing} onClick={next}>
                    {index + 1 >= cards.length ? '查看结果' : '下一题'}
                  </Button>
                </div>
              </div>
            )}
          </motion.article>
        </AnimatePresence>
      </div>

      <footer className="study-run__foot">
        <span>
          PERFECT {counts.perfect} · GREAT {counts.great} · GOOD {counts.good} · MISS {counts.miss}
        </span>
        <span className="num">最高连击 {maxCombo}</span>
      </footer>
    </div>
  );
}

function cxPrompt(isJp: boolean): string {
  return isJp ? 'study-prompt' : 'study-prompt study-prompt--sentence';
}

/* ================================================================== */
/* 计划                                                               */
/* ================================================================== */

export function PlanPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [counts, setCounts] = useState({ due: 0, newAvailable: 0, learned: 0, hidden: 0 });
  const [name, setName] = useState('我的学习计划');
  const [dailyNew, setDailyNew] = useState(10);
  const [dailyReview, setDailyReview] = useState(30);
  const [days, setDays] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [wordbook, setWordbook] = useState<Wordbook>('all');
  const [order, setOrder] = useState<PlanOrder>('sequential');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const current = await ensurePlan();
        const [weekdays, snapshot] = await Promise.all([getPlanDays(current.id), countStudyState(current)]);
        if (!active) return;
        setPlan(current);
        setName(current.name);
        setDailyNew(current.daily_new);
        setDailyReview(current.daily_review);
        setDays(weekdays.length ? weekdays : [0, 1, 2, 3, 4, 5, 6]);
        const prefs = loadPlanPrefs();
        setWordbook(prefs.wordbook);
        setOrder(prefs.order);
        setCounts(snapshot);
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

  async function submit() {
    if (!plan || saving) return;
    if (!days.length) {
      setError('至少选择一个学习日。');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await savePlan(plan, { name: name.trim() || '我的学习计划', daily_new: dailyNew, daily_review: dailyReview }, days);
      savePlanPrefs({ wordbook, order });
      const snapshot = await countStudyState(plan);
      setCounts(snapshot);
      toast.push('计划已保存', 'correct');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page page--narrow study">
      <PageHeader
        eyebrow="计划"
        title="学习计划"
        subtitle="设定每日新词与复习额度，复习间隔由记忆曲线自动安排。"
        back={<IconButton icon="arrow-left" label="返回首页" onClick={() => navigate('/home')} />}
        actions={
          <Button variant="primary" icon="check" loading={saving} onClick={() => void submit()} disabled={loading}>
            保存计划
          </Button>
        }
      />
      {error ? (
        <Notice tone="wrong" title="操作失败" onClose={() => setError('')}>
          {error}
        </Notice>
      ) : null}
      {loading ? (
        <div className="study-setup__loading">
          <Spinner /> <span>正在读取计划…</span>
        </div>
      ) : (
        <>
          <Panel className="study-plan">
            <div className="study-plan__row">
              <Field label="计划名称" htmlFor="plan-name">
                <Input id="plan-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={40} />
              </Field>
              <Field label="每日新词" htmlFor="plan-new" hint="建议 5–20 个">
                <Input
                  id="plan-new"
                  type="number"
                  min={0}
                  max={100}
                  value={dailyNew}
                  onChange={(event) => setDailyNew(Math.max(0, Math.min(100, Number(event.target.value) || 0)))}
                />
              </Field>
              <Field label="每日复习" htmlFor="plan-review" hint="到期词优先">
                <Input
                  id="plan-review"
                  type="number"
                  min={0}
                  max={200}
                  value={dailyReview}
                  onChange={(event) => setDailyReview(Math.max(0, Math.min(200, Number(event.target.value) || 0)))}
                />
              </Field>
            </div>

            <div className="study-plan__row study-plan__row--prefs">
              <Field label="学习词库" htmlFor="plan-wordbook" hint="本轮学习的词条来源">
                <Select
                  id="plan-wordbook"
                  value={wordbook}
                  onChange={(event) => setWordbook(event.target.value as Wordbook)}
                >
                  {WORDBOOK_LABELS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="学习顺序" htmlFor="plan-order" hint="随机模式每轮重新洗牌">
                <Select id="plan-order" value={order} onChange={(event) => setOrder(event.target.value as PlanOrder)}>
                  <option value="sequential">顺序学习</option>
                  <option value="random">随机学习</option>
                </Select>
              </Field>
            </div>

            <div className="study-plan__days">
              <p className="study-plan__label">学习日</p>
              <div className="study-plan__chips">
                {WEEKDAY_LABELS.map((label, weekday) => {
                  const active = days.includes(weekday);
                  return (
                    <button
                      key={weekday}
                      type="button"
                      className={`study-chip${active ? ' is-active' : ''}`}
                      aria-pressed={active}
                      onClick={() =>
                        setDays((prev) => (active ? prev.filter((day) => day !== weekday) : [...prev, weekday].sort((a, b) => a - b)))
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="study-plan__stats">
              <Stat label="待复习" value={counts.due} tone="violet" />
              <Stat label="新词可选" value={counts.newAvailable} />
              <Stat label="已掌握" value={counts.learned} />
              <Stat label="已隐藏" value={counts.hidden} />
            </div>

            <div className="study-plan__actions">
              <Button variant="primary" icon="play" onClick={() => navigate('/study?mode=mixed')}>
                开始今日学习
              </Button>
              <Button icon="refresh" onClick={() => navigate('/review')}>
                只做复习
              </Button>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

/* ================================================================== */
/* 结算                                                               */
/* ================================================================== */

type ResultSession = {
  id: string;
  mode: string;
  status: string;
  new_count: number;
  review_count: number;
  correct_count: number;
  wrong_count: number;
  duration_ms: number;
  started_at: string;
  ended_at: string | null;
} | null;

function gradeFor(accuracy: number, total: number, stats: LocalStats | null): { label: string; pct: number; note: string } {
  if (!total) return { label: '—', pct: 0, note: '本轮没有作答记录。' };
  const allPerfect = stats ? stats.perfect === total : false;
  if (stats?.extra && accuracy >= 100 && allPerfect) {
    return { label: 'SSS+', pct: 101, note: '额外挑战全部 PERFECT，达成 101%。' };
  }
  if (accuracy >= 100) return { label: 'SSS', pct: 100, note: '全部答对，本轮满分。' };
  if (accuracy >= 99) return { label: 'SS', pct: 99, note: '几乎无懈可击。' };
  if (accuracy >= 98) return { label: 'S+', pct: 98, note: '非常稳定，只差一点。' };
  if (accuracy >= 97) return { label: 'S', pct: 97, note: '达到 S 级，继续保持。' };
  if (accuracy >= 90) return { label: 'A', pct: Math.round(accuracy), note: '基础扎实，注意错题。' };
  if (accuracy >= 80) return { label: 'B', pct: Math.round(accuracy), note: '完成一轮，建议复习错题。' };
  return { label: 'C', pct: Math.round(accuracy), note: '先放慢节奏，巩固基础。' };
}

export function ResultPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { reduced, scale } = useMotionPrefs();
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<ResultSession>(null);
  const [answers, setAnswers] = useState<{ grade: number; correct: boolean; elapsed_ms: number; mode: string }[]>([]);
  const [error, setError] = useState('');
  const [local, setLocal] = useState<LocalStats | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await getSessionResult(id);
        if (!active) return;
        setSession(result.session);
        setAnswers(result.answers);
      } catch (err) {
        if (active) setError(errorMessage(err));
      } finally {
        if (active) {
          setLocal(readLocalStats(id));
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [id]);

  const correct = session?.correct_count ?? local?.correct ?? answers.filter((a) => a.correct).length;
  const wrong = session?.wrong_count ?? (local ? local.miss : answers.filter((a) => !a.correct).length);
  const total = correct + wrong;
  const accuracy = percent(correct, total);
  const duration = session?.duration_ms ?? local?.durationMs ?? 0;
  const grade = gradeFor(accuracy, total, local);
  const mode = (session?.mode ?? local?.mode ?? 'mixed') as Mode;

  return (
    <div className="page page--narrow result">
      <PageHeader
        eyebrow="结算"
        title="本轮完成"
        subtitle={session ? `开始于 ${new Date(session.started_at).toLocaleString('zh-CN')}` : '学习记录已提交'}
        back={<IconButton icon="arrow-left" label="返回首页" onClick={() => navigate('/home')} />}
        actions={<Badge tone="brand">{MODE_LABELS[mode]}</Badge>}
      />
      {loading ? (
        <div className="study-setup__loading">
          <Spinner /> <span>正在汇总成绩…</span>
        </div>
      ) : (
        <>
          {error ? (
            <Notice tone="warning" title="部分数据未同步">
              {error}
            </Notice>
          ) : null}

          <motion.div
            className="result-hero"
            initial={reduced ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.5, ease: ease.emph }}
          >
            <div className={`result-grade result-grade--${grade.label.replace('+', 'plus')}`}>
              <span className="result-grade__label">{grade.label}</span>
              <span className="result-grade__pct num">{grade.pct}%</span>
            </div>
            <div className="result-hero__body">
              <p className="result-hero__note">{grade.note}</p>
              <div className="result-hero__stats">
                <Stat label="正确率" value={<Counter value={accuracy} suffix="%" />} tone="correct" />
                <Stat label="作答" value={<Counter value={total} suffix=" 题" />} hint={`${correct} 对 · ${wrong} 错`} />
                <Stat label="用时" value={formatDuration(duration)} tone="brand" />
                <Stat
                  label="最高连击"
                  value={<Counter value={local?.maxCombo ?? 0} />}
                  tone="violet"
                  hint={local ? `新词 ${local.total} 张` : undefined}
                />
              </div>
            </div>
          </motion.div>

          {local ? (
            <Panel className="result-breakdown">
              <div className="section-title">
                <span>判定分布</span>
                <span className="muted small">共 {local.total} 题</span>
              </div>
              <div className="result-bars">
                {(
                  [
                    ['PERFECT', local.perfect, 'correct'],
                    ['GREAT', local.great, 'brand'],
                    ['GOOD', local.good, 'violet'],
                    ['MISS', local.miss, 'wrong'],
                  ] as const
                ).map(([label, value, tone]) => (
                  <div key={label} className="result-bar">
                    <span className="result-bar__label">{label}</span>
                    <div className="result-bar__track">
                      <motion.span
                        className={`result-bar__fill result-bar__fill--${tone}`}
                        initial={reduced ? { width: `${percent(value, local.total)}%` } : { width: 0 }}
                        animate={{ width: `${percent(value, local.total)}%` }}
                        transition={{ duration: reduced ? 0 : 0.55 * (scale || 0), ease: ease.out }}
                      />
                    </div>
                    <span className="result-bar__value num">{value}</span>
                  </div>
                ))}
              </div>
            </Panel>
          ) : null}

          <div className="result-actions">
            <Button variant="primary" size="lg" icon="refresh" onClick={() => navigate(`/study?mode=${mode}`)}>
              再来一轮
            </Button>
            <Button size="lg" icon="chart" onClick={() => navigate('/profile')}>
              查看统计
            </Button>
            <Button size="lg" variant="quiet" onClick={() => navigate('/home')}>
              回到首页
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function Counter({ value, suffix = '' }: { value: number; suffix?: string }) {
  const { reduced, scale } = useMotionPrefs();
  const [display, setDisplay] = useState(reduced ? value : 0);

  useEffect(() => {
    if (reduced || scale === 0) {
      setDisplay(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const duration = 620 * scale;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(Math.round(value * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduced, scale, value]);

  return (
    <span className="num">
      {display}
      {suffix}
    </span>
  );
}
