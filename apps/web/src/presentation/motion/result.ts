/**
 * 结算时间轴（B1）。
 * 编排数值唯一来源：apps/web/contracts/motion-contract.v1.json resultTimeline。
 * 单一调度器推进阶段，支持跳过与 prefers-reduced-motion；动画属性全部由 CSS Token 驱动。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { durationMs, useReducedMotion } from './runtime';

export const RESULT_TIMELINE = Object.freeze({
  steps: [0, 90, 240, 360, 520, 760, 1000] as const,
  totalMs: 1200,
  lastStage: 6,
});

export interface ResultTimelineState {
  stage: number;
  ready: boolean;
  skip: () => void;
}

export function useResultTimeline(): ResultTimelineState {
  const reduced = useReducedMotion();
  const [stage, setStage] = useState(0);
  const timers = useRef<number[]>([]);
  const last = RESULT_TIMELINE.lastStage;

  const clear = useCallback(() => {
    for (const id of timers.current) window.clearTimeout(id);
    timers.current = [];
  }, []);

  const skip = useCallback(() => {
    clear();
    setStage(last);
  }, [clear, last]);

  useEffect(() => {
    clear();
    if (reduced) {
      setStage(last);
      return clear;
    }

    setStage(0);
    RESULT_TIMELINE.steps.forEach((at, index) => {
      if (index === 0) return;
      timers.current.push(window.setTimeout(() => setStage(index), at));
    });
    return clear;
  }, [clear, last, reduced]);

  return { stage, ready: stage >= last, skip };
}

/** 分数数字滚动；时长只读取 Token，在无样式环境直接落在终值。 */
export function useCountUp(target: number, active: boolean): number {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(active && !reduced ? 0 : target);

  useEffect(() => {
    if (!active || reduced) {
      setValue(target);
      return;
    }

    const duration = durationMs('--t-dur-5');
    if (duration <= 0) {
      setValue(target);
      return;
    }

    let frame = 0;
    setValue(0);
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      setValue(target * progress);
      if (progress < 1) frame = window.requestAnimationFrame(tick);
      else setValue(target);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [active, reduced, target]);

  return value;
}
