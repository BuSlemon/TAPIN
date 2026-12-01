/**
 * 学习页（Sketch「学习页」画板）的沉浸式答题界面。
 * 仅负责渲染与动效编排：作答、判分、Combo、结算均由 ReviewService 产生。
 * 与旧 SessionRunner / QuizScreen 完全隔离，避免影响复习、辞书测验与考试。
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent
} from 'react';
import { useServices } from '../../../app/ServicesProvider';
import { unwrap } from '../../../shared/api';
import type {
  ReviewAnswerInput,
  ReviewAnswerResult,
  ReviewSessionItemView,
  ReviewSessionView
} from '../../../application/contracts/review';
import { HighlightedText } from '../sentence/HighlightedText';
import { useChatWindow } from '../chat/ChatWindowProvider';
import { roomTone } from '../chat/chatStore';
import { useSfx } from '../../hooks/useSfx';

type Phase = 'ask' | 'wipe' | 'fade' | 'expand' | 'explain' | 'leaving';
type Tone = 'red' | 'green' | 'cyan' | 'purple';

const TONES: Tone[] = ['red', 'green', 'cyan', 'purple'];
const SPARK_COLORS = ['#ffb300', '#ffc300', '#ff9800', '#ffd54f', '#ffa000', '#ffcc33', '#ff8f00'];
const PITCH_MARKS = [
  '⓪', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩',
  '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲', '⑳'
];

/** 音调核位置转圈码；0 为平板，n 为第 n 拍后下降。 */
function pitchMark(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '';
  return PITCH_MARKS[value] ?? `(${Math.floor(value)})`;
}

interface Spark {
  id: number;
  left: number;
  top: number;
  color: string;
  drift: number;
  rotate: number;
  delay: number;
}

interface WordPop {
  surface: string;
  reading: string;
  meaning: string;
  x: number;
  y: number;
}

let sparkSeq = 0;

const tierStyle = (index: number): CSSProperties =>
  ({ '--ss-tier-index': index } as CSSProperties);

/**
 * 选项文案自适应：默认单行展示；放不下时允许折成两行，
 * 仍放不下则按 5% 步进缩小字号，最多缩小 30%（下限 70%）。
 */
function FitOptionText({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    let next = 1;
    const apply = (value: number) => node.style.setProperty('--ss-opt-scale', String(value));
    const box = node.parentElement;
    const overflows = () => {
      node.style.setProperty('-webkit-line-clamp', 'unset');
      const needed = node.getBoundingClientRect().height;
      node.style.setProperty('-webkit-line-clamp', '2');
      /* 预留 2px 呼吸位，避免两行文案贴死卡片上下边缘 */
      return needed > (box ? box.clientHeight : 102) - 2;
    };
    apply(1);
    while (next > 0.7001 && overflows()) {
      next = Math.max(0.7, Math.round((next - 0.05) * 100) / 100);
      apply(next);
    }
    setScale(next);
  }, [text]);

  return (
    <span
      ref={ref}
      className="ss-opt__text"
      style={{ '--ss-opt-scale': scale } as CSSProperties}
    >
      {text}
    </span>
  );
}

export function StudySession({
  initialSession,
  enter = false,
  onExit,
  onFinished
}: {
  initialSession: ReviewSessionView;
  enter?: boolean;
  onExit: () => void;
  onFinished: (session: ReviewSessionView) => void;
}) {
  const { services } = useServices();
  const sfx = useSfx();
  const chat = useChatWindow();

  const [session, setSession] = useState<ReviewSessionView>(initialSession);
  const [item, setItem] = useState<ReviewSessionItemView>(
    initialSession.items[initialSession.index] ?? initialSession.items[0]
  );
  const [revealItem, setRevealItem] = useState<ReviewSessionItemView | null>(null);
  const [feedback, setFeedback] = useState<ReviewAnswerResult | null>(null);
  const [phase, setPhase] = useState<Phase>('ask');
  const [pick, setPick] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [hintOpen, setHintOpen] = useState(false);
  const [skipArmed, setSkipArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exitOpen, setExitOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [comboPulse, setComboPulse] = useState(0);
  const [sparks, setSparks] = useState<Spark[]>([]);
  const [hoverCombo, setHoverCombo] = useState(false);
  const [qKey, setQKey] = useState(0);
  const [flight, setFlight] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [sharePinned, setSharePinned] = useState(false);
  const [shareRoomId, setShareRoomId] = useState<string | null>(null);
  const [shared, setShared] = useState(false);
  const [wordPop, setWordPop] = useState<WordPop | null>(null);
  const [wordPopClosing, setWordPopClosing] = useState(false);

  const pageRef = useRef<HTMLElement | null>(null);
  const wordPopTimer = useRef<number | null>(null);
  const timers = useRef<number[]>([]);
  const sparkTimers = useRef<number[]>([]);
  const originRef = useRef<DOMRect | null>(null);
  const optRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const inputCardRef = useRef<HTMLDivElement | null>(null);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const shareRef = useRef<HTMLDivElement | null>(null);
  const shareBtnRef = useRef<HTMLButtonElement | null>(null);
  const shareCloseTimer = useRef<number | null>(null);
  const startedAt = useRef(Date.now());

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timers.current.push(id);
    return id;
  }, []);

  const clearTimers = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);

  useEffect(
    () => () => {
      clearTimers();
      sparkTimers.current.forEach((id) => window.clearTimeout(id));
      if (wordPopTimer.current) window.clearTimeout(wordPopTimer.current);
      if (shareCloseTimer.current) window.clearTimeout(shareCloseTimer.current);
    },
    [clearTimers]
  );

  /* 转发头像栏：悬停/聚焦即展开，移出后留 220ms 便于移动到面板。 */
  const openShare = useCallback(() => {
    if (shareCloseTimer.current) {
      window.clearTimeout(shareCloseTimer.current);
      shareCloseTimer.current = null;
    }
    setShareOpen(true);
  }, []);

  const closeShareSoon = useCallback(() => {
    if (shareCloseTimer.current) window.clearTimeout(shareCloseTimer.current);
    shareCloseTimer.current = window.setTimeout(() => {
      setShareOpen(false);
      setShareRoomId(null);
      shareCloseTimer.current = null;
    }, 220);
  }, []);

  const hoverShareRoom = useCallback((roomId: string, anchor: HTMLElement) => {
    setShareRoomId(roomId);
    const panel = shareRef.current;
    if (!panel) return;
    const panelRect = panel.getBoundingClientRect();
    const rect = anchor.getBoundingClientRect();
    const right = Math.max(0, panelRect.right - rect.right);
    panel.style.setProperty('--share-name-right', `${right}px`);
  }, []);

  /* 面板固定展开后，点击面板外或按 Esc 收起。 */
  useEffect(() => {
    if (!sharePinned) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (shareRef.current?.contains(target) || shareBtnRef.current?.contains(target)) return;
      setSharePinned(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSharePinned(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sharePinned]);

  /* 句中单词卡片：点击逐词条目向下滑出，关闭时淡出。 */
  const closeWordPop = useCallback(() => {
    if (!wordPop) return;
    setWordPopClosing(true);
    if (wordPopTimer.current) window.clearTimeout(wordPopTimer.current);
    wordPopTimer.current = window.setTimeout(() => {
      setWordPop(null);
      setWordPopClosing(false);
      wordPopTimer.current = null;
    }, 200);
  }, [wordPop]);

  useEffect(() => {
    if (!wordPop) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('.ss-word-pop') || target?.closest('.ss-segment')) return;
      closeWordPop();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeWordPop();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [wordPop, closeWordPop]);

  /* 退出确认：Esc / 右键返回时取消。 */
  useEffect(() => {
    if (!exitOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExitOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [exitOpen]);

  useEffect(() => {
    setWordPop(null);
    setWordPopClosing(false);
  }, [qKey]);

  const openWordPop = (
    segment: { surface: string; reading: string; meaning: string },
    event: MouseEvent<HTMLElement>
  ) => {
    const page = pageRef.current;
    if (!page) return;
    const bounds = page.getBoundingClientRect();
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 320;
    const x = Math.max(24, Math.min(bounds.width - width - 24, rect.left - bounds.left + rect.width / 2 - width / 2));
    const below = rect.bottom - bounds.top + 10;
    const y = below + 190 > bounds.height - 24 ? Math.max(24, rect.top - bounds.top - 196) : below;
    if (wordPopTimer.current) window.clearTimeout(wordPopTimer.current);
    wordPopTimer.current = null;
    setWordPopClosing(false);
    setWordPop({
      surface: segment.surface,
      reading: segment.reading || '',
      meaning: segment.meaning || '',
      x,
      y
    });
  };

  useEffect(() => {
    startedAt.current = Date.now();
    setSaved(false);
    setShared(false);
    setShareOpen(false);
    setSharePinned(false);
    setShareRoomId(null);
  }, [item.wordId, qKey]);

  const startFlight = useCallback(() => {
    setFlight(true);
    later(() => setFlight(false), 730);
  }, [later]);

  const spawnSparks = useCallback((count: number) => {
    const next: Spark[] = Array.from({ length: count }, () => ({
      id: (sparkSeq += 1),
      left: 12 + Math.random() * 226,
      top: 6 + Math.random() * 66,
      color: SPARK_COLORS[Math.floor(Math.random() * SPARK_COLORS.length)],
      drift: (Math.random() - 0.5) * 22,
      rotate: 90 + Math.random() * 260,
      delay: Math.random() * 40
    }));
    setSparks((prev) => [...prev, ...next]);
    const ids = next.map((spark) => spark.id);
    const timer = window.setTimeout(() => {
      setSparks((prev) => prev.filter((spark) => !ids.includes(spark.id)));
    }, 860);
    sparkTimers.current.push(timer);
  }, []);

  // COMBO 悬停：持续冒星星，数量减少 35%。
  useEffect(() => {
    if (!hoverCombo) return;
    const id = window.setInterval(() => {
      spawnSparks(4 + Math.round(Math.random() * 3));
    }, 300);
    return () => window.clearInterval(id);
  }, [hoverCombo, spawnSparks]);

  // 跳过两步确认：点击其他位置或 3 秒后解除。
  useEffect(() => {
    if (!skipArmed) return;
    const disarm = (event: PointerEvent) => {
      if (skipRef.current?.contains(event.target as Node)) return;
      setSkipArmed(false);
    };
    document.addEventListener('pointerdown', disarm);
    const id = window.setTimeout(() => setSkipArmed(false), 3000);
    return () => {
      document.removeEventListener('pointerdown', disarm);
      window.clearTimeout(id);
    };
  }, [skipArmed]);

  const submit = async (inputValue: ReviewAnswerInput, source?: HTMLElement | null) => {
    if (busy || phase !== 'ask') return;
    const rect = source?.getBoundingClientRect() ?? null;
    originRef.current = rect;
    setBusy(true);
    setError(null);
    try {
      const result = unwrap(
        await services.review.answer(session.id, session.index, {
          ...inputValue,
          hintUsed: hintOpen || inputValue.hintUsed === true,
          timeMs: Date.now() - startedAt.current
        })
      );
      setFeedback(result);
      setRevealItem(item);
      setSession(result.session);
      setPhase('wipe');
      setSkipArmed(false);
      setBusy(false);

      if (result.skipped) {
        sfx?.play('tap');
      } else if (result.correct) {
        sfx?.play('combo', result.combo);
        sfx?.haptic([10, 30, 14]);
        setComboPulse((value) => value + 1);
        spawnSparks(6 + Math.floor(Math.random() * 5));
      } else {
        sfx?.play('wrong');
        sfx?.haptic(40);
      }

      later(() => setPhase('fade'), 500);
      later(() => {
        setPhase('expand');
        /* COMBO 的飞入/摆动只在答对时触发，答错与跳过只做位置过渡。 */
        if (result.correct && !result.skipped) startFlight();
      }, 1000);
      later(() => setPhase('explain'), 1750);
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const choose = (optionId: string, text: string) => {
    if (busy || phase !== 'ask') return;
    void text;
    setPick(optionId);
    void submit({ optionId }, optRefs.current[optionId]);
  };

  const submitInput = () => {
    const text = input.trim();
    if (!text || busy || phase !== 'ask') return;
    void submit({ text }, inputCardRef.current);
  };

  const skip = () => {
    if (busy || phase !== 'ask') return;
    if (!skipArmed) {
      setSkipArmed(true);
      return;
    }
    setSkipArmed(false);
    void submit({ skipped: true }, skipRef.current);
  };

  const next = () => {
    if (!feedback) return;
    if (feedback.finished) {
      onFinished(feedback.session);
      return;
    }
    const upcoming =
      feedback.session.items[feedback.session.index] ?? feedback.session.items[0] ?? item;
    setQKey((value) => value + 1);
    setItem(upcoming);
    setPick(null);
    setInput('');
    setHintOpen(false);
    setSkipArmed(false);
    setError(null);
    setPhase('leaving');
    sfx?.play('tap');
    later(() => {
      setFeedback(null);
      setRevealItem(null);
      setPhase('ask');
    }, 500);
  };

  /* 加入笔记 / 撤销加入：再次点击已保存的单词会从笔记中移除。 */
  const saveNote = async () => {
    const next = !saved;
    setSaved(next);
    sfx?.play('tap');
    try {
      if (next) {
        unwrap(await services.notes.enqueue(item.wordId, session.lang));
      } else {
        unwrap(await services.notes.dequeue(item.wordId));
      }
    } catch {
      setSaved(!next);
    }
  };

  /* 转发至选定会话：写入对应房间并打开聊天窗。 */
  const shareToRoom = async (roomId: string) => {
    if (shared) return;
    if (!chat.session.rooms.some((room) => room.id === roomId)) return;
    const kana = item.kana || item.romaji;
    const text = `${item.spelling}${kana ? `（${kana}）` : ''}：${item.primaryZh}`;
    sfx?.play('tap');
    chat.openWindow();
    chat.session.selectRoom(roomId);
    const ok = await chat.session.send(text, roomId);
    if (!ok) {
      chat.session.notify('当前会话正在生成中，请稍后再试', 'error');
      return;
    }
    setShared(true);
    setSharePinned(false);
    setShareOpen(false);
    setShareRoomId(null);
    later(() => setShared(false), 1800);
  };

  const finishEarly = async () => {
    setExitOpen(false);
    try {
      const view = unwrap(await services.review.finish(session.id));
      if (view.settlement) {
        onFinished(view);
        return;
      }
    } catch {
      /* 结算不可用时退回学习列表，会话仍在引擎中保留。 */
    }
    onExit();
  };

  // 白底从用户选择的选项/输入卡展开到释义面板。
  useLayoutEffect(() => {
    if (phase !== 'expand') return;
    const panel = panelRef.current;
    if (!panel) return;
    const final = panel.getBoundingClientRect();
    const origin = originRef.current;
    if (!final.width || !final.height) return;
    if (!origin || !origin.width || !origin.height) {
      const anim = panel.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 300,
        easing: 'ease-out',
        fill: 'both'
      });
      return () => anim.cancel();
    }
    const dx = origin.left - final.left;
    const dy = origin.top - final.top;
    const sx = Math.max(origin.width / final.width, 0.03);
    const sy = Math.max(origin.height / final.height, 0.03);
    const anim = panel.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
          borderRadius: '5px',
          opacity: 1
        },
        { transform: 'none', borderRadius: '5px', opacity: 1 }
      ],
      { duration: 750, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' }
    );
    return () => anim.cancel();
  }, [phase]);

  const showQuestion = phase === 'ask' || phase === 'wipe' || phase === 'fade' || phase === 'leaving';
  const questionPhase: Phase = phase === 'leaving' ? 'ask' : phase;
  const docked = phase === 'expand' || phase === 'explain';
  const panelMounted = phase === 'expand' || phase === 'explain' || phase === 'leaving';
  const verdictTone = feedback?.skipped ? 'skip' : feedback?.correct ? 'correct' : 'wrong';
  const verdictText = feedback?.skipped ? '已跳过' : feedback?.correct ? '回答正确' : '回答错误';
  const promptText = item.question.prompt;
  // 释义层只描述作答时的题面，next() 提前换上下一题时不能串词。
  const revealPrompt = revealItem ? revealItem.question.prompt : '';
  const showRevealPrompt = !!revealItem && revealPrompt.trim() !== '' && revealPrompt.trim() !== revealItem.primaryZh.trim();
  /* 仅翻译单词题展示主题单词 + 假名，其余题型只保留题型 / 分级 / 状态。 */
  const showHeadWord = item.question.type === 'translate';
  const headPitch = pitchMark(item.pitch);
  const promptPitch = item.question.promptKind === 'word' ? pitchMark(item.pitch) : '';
  const nextLabel = feedback?.finished ? '查看结算' : '下一步';
  const shareVisible = shareOpen || sharePinned || shared;
  const hoveredRoom = shareRoomId
    ? chat.session.rooms.find((room) => room.id === shareRoomId) ?? null
    : null;
  /* 逐词只展示实词：过滤掉纯标点 / 符号 / 空白的片段。 */
  const segments = (feedback?.analysis?.segments ?? []).filter(
    (segment) => !/^[\p{P}\p{S}\s]+$/u.test(segment.surface)
  );

  return (
    <section ref={pageRef} className="ss-page" data-enter={enter ? 'true' : 'false'} aria-label="新词学习">
      {showQuestion ? (
        <div
          key={`${item.wordId}-${qKey}`}
          className="ss-question"
          data-phase={questionPhase}
          data-enter="true"
        >
          <article className="ss-qcard">
            <div className="ss-qcard__base" />
            <div className="ss-qcard__paper">
              <span className="ss-qcard__tag" aria-hidden />
              <div className="ss-qcard__headline" data-has-word={showHeadWord ? 'true' : 'false'}>
                {showHeadWord ? (
                  <div className="ss-qcard__title">
                    <h1 className="ss-qcard__word">
                      {item.spelling}
                      {headPitch ? (
                        <sup className="ss-qcard__pitch" title={`音调 ${headPitch}`}>
                          {headPitch}
                        </sup>
                      ) : null}
                    </h1>
                    <p className="ss-qcard__kana">{item.kana || item.romaji}</p>
                  </div>
                ) : null}
                <div className="ss-qcard__meta">
                  <span className="ss-qcard__meta-item">
                    <em>题型</em>
                    {item.question.typeLabel}
                  </span>
                  <span className="ss-qcard__meta-item">
                    <em>分级</em>
                    {item.level || '—'}
                  </span>
                  <span className="ss-qcard__meta-item">
                    <em>状态</em>
                    {item.kind === 'new' ? '新词' : '复习'}
                  </span>
                </div>
                <div className="ss-qcard__acts">
                  <button
                    type="button"
                    className="ss-icon-btn"
                    data-saved={saved ? 'true' : 'false'}
                    aria-label={saved ? '撤销加入笔记' : '加入笔记'}
                    aria-pressed={saved}
                    title={saved ? '撤销加入笔记' : '加入笔记'}
                    onClick={() => void saveNote()}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                      <path d="M6 4h12v17l-6-4.2L6 21V4Z" strokeLinejoin="round" />
                    </svg>
                  </button>
                  <button
                    ref={shareBtnRef}
                    type="button"
                    className="ss-icon-btn"
                    aria-label="转发至会话"
                    title="转发至会话"
                    aria-expanded={shareVisible ? 'true' : 'false'}
                    onPointerEnter={openShare}
                    onPointerLeave={closeShareSoon}
                    onFocus={openShare}
                    onBlur={closeShareSoon}
                    onClick={() => setSharePinned((value) => !value)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                      <path
                        d="M4 11.6 20.4 4 14 20l-2.9-6.6L4 11.6Z"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                  <span className="ss-qcard__acts-line" aria-hidden />
                  <button
                    type="button"
                    className="ss-icon-btn"
                    aria-label="退出学习"
                    title="退出学习"
                    onClick={() => setExitOpen(true)}
                  >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                      <path d="M14.5 5 7.5 12l7 7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
              </div>
              <span className="ss-qcard__rule" aria-hidden />
              <div className="ss-qcard__prompt">
                {item.question.question ? (
                  <p className="ss-qcard__q">{item.question.question}</p>
                ) : null}
                {promptText ? (
                  <p className="ss-qcard__text">
                    <HighlightedText text={promptText} highlight={item.question.highlight} />
                    {promptPitch ? (
                      <sup className="ss-qcard__pitch" title={`音调 ${promptPitch}`}>
                        {promptPitch}
                      </sup>
                    ) : null}
                  </p>
                ) : null}
                {item.question.promptSub ? (
                  <p className="ss-qcard__sub">{item.question.promptSub}</p>
                ) : null}
              </div>
              {hintOpen && item.question.hint ? (
                <p className="ss-hint-text">{item.question.hint}</p>
              ) : null}
              {item.question.hint ? (
                <button
                  type="button"
                  className="ss-hint"
                  data-open={hintOpen ? 'true' : 'false'}
                  onClick={() => setHintOpen(true)}
                >
                  需要提示？
                </button>
              ) : null}
            </div>

            <div
              ref={shareRef}
              className="ss-qcard__share"
              data-open={shareVisible ? 'true' : 'false'}
              role="group"
              aria-label="转发至会话"
              onPointerEnter={openShare}
              onPointerLeave={closeShareSoon}
            >
              <span className="ss-qcard__share-label">
                {shared ? '已转发' : '转发至会话'}
              </span>
              <span className="ss-qcard__share-avatars">
                {chat.session.rooms.map((room, index) => (
                  <button
                    key={room.id}
                    type="button"
                    className="ss-qcard__avatar"
                    style={{ background: roomTone(index) }}
                    aria-label={`转发至 ${room.name}`}
                    title={room.name}
                    onPointerEnter={(event) => hoverShareRoom(room.id, event.currentTarget)}
                    onPointerLeave={() =>
                      setShareRoomId((value) => (value === room.id ? null : value))
                    }
                    onFocus={(event) => hoverShareRoom(room.id, event.currentTarget)}
                    onBlur={() =>
                      setShareRoomId((value) => (value === room.id ? null : value))
                    }
                    onClick={() => void shareToRoom(room.id)}
                  >
                    {room.name.slice(0, 1)}
                  </button>
                ))}
              </span>
              <span className="ss-qcard__share-name" data-show={hoveredRoom ? 'true' : 'false'}>
                {hoveredRoom?.name ?? ''}
              </span>
            </div>
          </article>

          <div className="ss-options">
            {item.question.mode === 'input' ? (
              <div className="ss-input-card" ref={inputCardRef} data-tone="cyan">
                <span className="ss-input-card__tag" aria-hidden />
                <input
                  value={input}
                  placeholder={item.question.type === 'translate' ? '输入中文释义…' : '输入答案…'}
                  autoFocus
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') submitInput();
                  }}
                  disabled={busy}
                />
                <button type="button" onClick={submitInput} disabled={busy || !input.trim()}>
                  确认
                </button>
              </div>
            ) : (
              item.question.options.map((option, index) => {
                const isPick = pick === option.id;
                const isCorrect =
                  !!feedback && option.text.trim() === feedback.correctAnswer.trim();
                const isWrong = isPick && !!feedback && !feedback.correct && !isCorrect;
                return (
                  <button
                    key={option.id}
                    type="button"
                    ref={(node) => {
                      optRefs.current[option.id] = node;
                    }}
                    className="ss-opt"
                    data-slot={index % 4}
                    data-tone={TONES[index % 4]}
                    data-picked={isPick ? 'true' : 'false'}
                    data-correct={isCorrect ? 'true' : 'false'}
                    data-wrong={isWrong ? 'true' : 'false'}
                    disabled={busy}
                    onClick={() => choose(option.id, option.text)}
                  >
                    <span className="ss-opt__key" aria-hidden>{String.fromCharCode(65 + index)}</span>
                    <FitOptionText text={option.text} />
                    <span className="ss-opt__tag" aria-hidden />
                  </button>
                );
              })
            )}
          </div>

          <button
            type="button"
            ref={skipRef}
            className="ss-skip"
            data-armed={skipArmed ? 'true' : 'false'}
            onClick={skip}
          >
            {skipArmed ? '确认跳过' : '跳过'}
          </button>
        </div>
      ) : null}

      <div
        className="ss-combo"
        data-docked={docked ? 'true' : 'false'}
        data-flying={flight ? 'true' : 'false'}
        onPointerEnter={() => setHoverCombo(true)}
        onPointerLeave={() => setHoverCombo(false)}
      >
        <span className="ss-combo__plate" aria-hidden />
        <div className="ss-combo__tilt">
          <span
            key={`num-${comboPulse}`}
            className="ss-combo__num"
            data-bump={comboPulse > 0 ? 'true' : 'false'}
          >
            {session.combo}
          </span>
          <span
            key={`label-${comboPulse}`}
            className="ss-combo__label"
            data-bump={comboPulse > 0 ? 'true' : 'false'}
          >
            COMBO
          </span>
        </div>
        <span className="ss-combo__sparks" aria-hidden>
          {sparks.map((spark) => (
            <i
              key={spark.id}
              className="ss-spark"
              style={
                {
                  left: `${spark.left}px`,
                  top: `${spark.top}px`,
                  background: spark.color,
                  animationDelay: `${spark.delay}ms`,
                  '--ss-spark-x': `${spark.drift}px`,
                  '--ss-spark-rot': `${spark.rotate}deg`
                } as CSSProperties
              }
            />
          ))}
        </span>
      </div>

      {panelMounted && revealItem && feedback ? (
        <div
          ref={panelRef}
          className="ss-explain"
          data-show={phase === 'explain' || phase === 'leaving' ? 'true' : 'false'}
          data-leaving={phase === 'leaving' ? 'true' : 'false'}
          aria-live="polite"
        >
          <section className="ss-tier" style={tierStyle(0)}>
            <div className="ss-verdict" data-tone={verdictTone}>
              <span className="ss-verdict__pill">{verdictText}</span>
              <span className="ss-verdict__word">{revealItem.spelling}</span>
              <span className="ss-verdict__kana">{revealItem.kana || revealItem.romaji}</span>
            </div>
            {!feedback.correct ? (
              <p className="ss-answerline">
                正确答案 <strong>{feedback.correctAnswer}</strong>
              </p>
            ) : null}
          </section>

          <section className="ss-tier ss-tier--meaning" style={tierStyle(1)}>
            {revealItem.primaryZh.trim() !== feedback.correctAnswer.trim() ? (
              <p className="ss-meaning">{revealItem.primaryZh}</p>
            ) : null}
            {showRevealPrompt ? (
              <p className="ss-prompt">
                <HighlightedText text={revealPrompt} highlight={revealItem.question.highlight} />
              </p>
            ) : null}
          </section>

          <section className="ss-tier ss-tier--example" style={tierStyle(2)}>
            <p className="ss-explain__label">例句</p>
            <p className="ss-example">
              <HighlightedText
                text={feedback.analysis?.sentence || revealItem.question.exampleText || revealPrompt}
                highlight={revealItem.spelling}
              />
            </p>
            {feedback.analysis?.translation ? (
              <p className="ss-example__trans">{feedback.analysis.translation}</p>
            ) : null}
          </section>

          {segments.length > 0 ? (
            <section className="ss-tier" style={tierStyle(3)}>
              <p className="ss-explain__label">逐词</p>
              <div className="ss-segments">
                {segments.map((segment) => (
                  <button
                    type="button"
                    className="ss-segment"
                    key={`${segment.index}-${segment.surface}`}
                    title="查看单词卡片"
                    onClick={(event) => openWordPop(segment, event)}
                  >
                    {segment.surface}
                    <small>{segment.reading || segment.meaning}</small>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          {feedback.analysis && (feedback.analysis.grammar.length > 0 || feedback.analysis.basics.length > 0) ? (
            <section className="ss-tier ss-tier--grammar" style={tierStyle(4)}>
              <p className="ss-explain__label">语法</p>
              {[...feedback.analysis.grammar, ...feedback.analysis.basics].slice(0, 2).map((card) => (
                <div className="ss-grammar" key={card.id}>
                  <p className="ss-grammar__name">{card.name}</p>
                  <p className="ss-grammar__body">{card.formation || card.meaning || card.role}</p>
                </div>
              ))}
            </section>
          ) : null}

          <section className="ss-tier ss-tier--actions" style={tierStyle(5)}>
            <div className="ss-stats">
              <span>
                进度 <strong>{Math.min(feedback.index + 1, feedback.session.total)} / {feedback.session.total}</strong>
              </span>
              <span>
                掌握 <strong>{Math.round(feedback.masteryAfter)}%</strong>
              </span>
              <span>
                EXP <strong>+{feedback.expGained}</strong>
              </span>
            </div>
            <button type="button" className="ss-next" onClick={next}>
              {nextLabel}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h13M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </section>
        </div>
      ) : null}

      {wordPop ? (
        <div
          className="ss-word-pop"
          data-closing={wordPopClosing ? 'true' : 'false'}
          style={{ left: `${wordPop.x}px`, top: `${wordPop.y}px` }}
          role="dialog"
          aria-label="单词卡片"
        >
          <p className="ss-word-pop__word">{wordPop.surface}</p>
          {wordPop.reading ? <p className="ss-word-pop__reading">{wordPop.reading}</p> : null}
          {wordPop.meaning ? <p className="ss-word-pop__meaning">{wordPop.meaning}</p> : null}
          <button type="button" className="ss-word-pop__close" aria-label="关闭单词卡片" onClick={closeWordPop}>
            ×
          </button>
        </div>
      ) : null}

      {error ? <p className="ss-error">{error}</p> : null}

      {exitOpen ? (
        <div className="ss-confirm" role="dialog" aria-modal="true" aria-label="退出学习">
          <p className="ss-confirm__title">结束本次学习？</p>
          <p className="ss-confirm__note">已作答的题目会正常结算，未完成的进度会保留。</p>
          <div className="ss-confirm__row">
            <button type="button" className="ss-confirm__btn" onClick={() => setExitOpen(false)}>
              继续学习
            </button>
            <button
              type="button"
              className="ss-confirm__btn ss-confirm__btn--danger"
              onClick={() => void finishEarly()}
            >
              结束并结算
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
