import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { cx } from '../ui/primitives';
import type { PageDirection, Skeleton } from '../../navigation/routes';
import { durationMs, useReducedMotion } from '../../motion/runtime';

/**
 * 应用外壳与页面骨架。
 * 对应组件契约：C-01 AppShell / C-75 PageShell / C-76 PageTransition。
 * 站内仅保留桌面舞台，手机端不再提供独立界面。
 */

/* ---------------- C-75 PageShell ---------------- */

export function PageShell({
  skeleton = 'S1',
  head,
  children,
  footer,
  className,
  fixed = false,
  motion = 'page',
}: {
  skeleton?: Skeleton;
  head?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  /** 固定高度布局：正文不再整页滚动，改由页面内部区域（如答题内容区）自行滚动。 */
  fixed?: boolean;
  /** 页面入场编排：page 使用全站统一错时；none 关闭（保留页面自身的阶段动画）。 */
  motion?: 'page' | 'none';
}) {
  return (
    <div className={cx('t-page', className)} data-skeleton={skeleton} data-motion={motion}>
      {head ? <div className="t-page__head">{head}</div> : null}
      <div className={cx('t-page__body', fixed && 't-page__body--fixed')}>{children}</div>
      {footer ? <div className="t-page__footer">{footer}</div> : null}
    </div>
  );
}

/* ---------------- C-76 PageTransition ---------------- */

interface Layer {
  key: string;
  node: ReactNode;
}

/** 转场阶段：退出 → 起始态 → 进入 → 稳定。任何时刻只渲染一层页面。 */
type TransitionPhase = 'active' | 'exit' | 'enter-start' | 'enter';

export function PageTransition({
  direction,
  children,
}: {
  direction: PageDirection;
  children: ReactNode;
}) {
  const location = useLocation();
  const reduced = useReducedMotion();
  const [shown, setShown] = useState<Layer>(() => ({ key: location.key, node: children }));
  const [phase, setPhase] = useState<TransitionPhase>('active');
  const shownKeyRef = useRef(location.key);
  const phaseRef = useRef<TransitionPhase>('active');
  const pendingRef = useRef<Layer>({ key: location.key, node: children });
  const timersRef = useRef<number[]>([]);
  const framesRef = useRef<number[]>([]);

  // 每次渲染同步待进入页面，但绝不把 children 放进副作用依赖：
  // 父级无关重渲染不得清掉退出计时，否则旧页会永久滞留（重影根因）。
  pendingRef.current = { key: location.key, node: children };

  const clearScheduled = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    framesRef.current.forEach((id) => window.cancelAnimationFrame(id));
    timersRef.current = [];
    framesRef.current = [];
  };

  const after = (ms: number, task: () => void) => {
    const id = window.setTimeout(task, ms);
    timersRef.current.push(id);
  };

  const nextFrame = (task: () => void) => {
    const outer = window.requestAnimationFrame(() => {
      const inner = window.requestAnimationFrame(task);
      framesRef.current.push(inner);
    });
    framesRef.current.push(outer);
  };

  /** 旧页已完全退出：挂载目标页，先绘制起始态，再按入场曲线过渡。 */
  const beginEnter = () => {
    clearScheduled();
    const next = pendingRef.current;
    shownKeyRef.current = next.key;
    setShown(next);
    setPhase('enter-start');
    phaseRef.current = 'enter-start';
    nextFrame(() => {
      // 等待绘制期间又发生导航时，由新流程接管，避免旧目标抢先播放。
      if (shownKeyRef.current !== pendingRef.current.key) return;
      setPhase('enter');
      phaseRef.current = 'enter';
      after(reduced ? 0 : durationMs('--t-dur-4'), () => {
        setPhase('active');
        phaseRef.current = 'active';
      });
    });
  };

  const startExit = () => {
    clearScheduled();
    // 旧页即将离开可视焦点：主动失焦，避免焦点停留在已隐藏页面的控件上。
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setPhase('exit');
    phaseRef.current = 'exit';
    after(reduced ? 0 : durationMs('--t-dur-3'), beginEnter);
  };

  useEffect(() => {
    if (shownKeyRef.current === location.key) return;

    if (reduced) {
      clearScheduled();
      const next = pendingRef.current;
      shownKeyRef.current = next.key;
      setShown(next);
      setPhase('active');
      phaseRef.current = 'active';
      return;
    }

    const current = phaseRef.current;
    // 已在退出：沿用本次退出，结束后直接进入最新目标页，避免重复播放。
    if (current === 'exit') return;
    // 新页尚未绘制：直接换目标，无需先退出一个从未可见的页面。
    if (current === 'enter-start') {
      beginEnter();
      return;
    }
    startExit();
  }, [location.key, reduced]);

  useEffect(() => clearScheduled, []);

  return (
    <div className="t-transition" data-direction={direction} data-phase={phase}>
      <div
        className="t-page-view"
        key={shown.key}
        aria-hidden={shown.key !== location.key ? 'true' : undefined}
      >
        {shown.key === location.key ? children : shown.node}
      </div>
    </div>
  );
}
