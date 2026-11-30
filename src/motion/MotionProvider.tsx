import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { ExperienceLevel } from './tokens';

type MotionPrefs = {
  level: ExperienceLevel;
  setLevel: (level: ExperienceLevel) => void;
  /** 系统 prefers-reduced-motion 或用户选择「关闭」 */
  reduced: boolean;
  /** 时长缩放：full 1 / slim 0.55 / off 0 */
  scale: number;
  allowSpring: boolean;
  allowDecorative: boolean;
  allowSound: boolean;
  allowParticles: boolean;
};

const MotionContext = createContext<MotionPrefs | null>(null);

const STORAGE_KEY = 'tapin-experience';

function readLevel(): ExperienceLevel {
  if (typeof window === 'undefined') return 'full';
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === 'full' || saved === 'slim' || saved === 'off') return saved;
  return 'full';
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const [level, setLevelState] = useState<ExperienceLevel>(readLevel);
  const [systemReduced, setSystemReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setSystemReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setSystemReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const setLevel = useCallback((next: ExperienceLevel) => {
    setLevelState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* 存储被禁用时保持内存状态 */
    }
  }, []);

  const value = useMemo<MotionPrefs>(() => {
    const reduced = systemReduced || level === 'off';
    return {
      level,
      setLevel,
      reduced,
      scale: reduced ? 0 : level === 'slim' ? 0.55 : 1,
      allowSpring: !reduced,
      allowDecorative: !reduced && level === 'full',
      allowSound: !reduced,
      allowParticles: !reduced && level === 'full',
    };
  }, [level, setLevel, systemReduced]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.experience = level;
    root.dataset.reduceMotion = value.reduced ? 'on' : 'off';
  }, [level, value.reduced]);

  return <MotionContext.Provider value={value}>{children}</MotionContext.Provider>;
}

export function useMotionPrefs(): MotionPrefs {
  const ctx = useContext(MotionContext);
  if (!ctx) throw new Error('useMotionPrefs 必须在 MotionProvider 内使用');
  return ctx;
}

/** 按体验等级缩放后的秒数；reduced 时为 0，动画退化为即时应答 */
export function useDuration(): (base: number) => number {
  const { scale } = useMotionPrefs();
  return useCallback((base: number) => base * scale, [scale]);
}
