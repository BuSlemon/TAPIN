import { useEffect, useState } from 'react';

/**
 * 动效运行时（B0）。
 * 数值唯一来源：apps/web/public/css/tapin-tokens.css 中的 --t-dur-* / --t-ease-*。
 * 本文件只允许读取 Token 与暴露编排常量，禁止写入具体缓动曲线。
 */

export const ORCH = {
  staggerPage: 110,
  staggerItem: 26,
  staggerStat: 40,
  selectionDebounce: 150,
  filterDebounce: 250,
  overlayGuard: 160,
  pressScale: 0.98,
  comboPopFromScale: 1.18,
} as const;

/** Toast 停留在屏幕上的时间；不属于动画时长，不参与 --t-dur-* 体系。 */
export const TOAST_HOLD_MS = 2400;

/** 读取 CSS 时长 Token（毫秒）。在非浏览器环境返回 0，动效直接跳过。 */
export function durationMs(token: string): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : 0;
}

export function prefersReducedMotion(): boolean {
  if (motionPreference) return motionPreference === 'reduced';
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 用户设置优先于系统偏好；由设置页与启动流程写入。 */
let motionPreference: 'full' | 'reduced' | null = null;

export function setMotionPreference(value: 'full' | 'reduced'): void {
  motionPreference = value;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.motion = value;
  }
}

/**
 * 存在性过渡：关闭后保留节点完成退出动画，超时强制卸载。
 * 组件卸载、快速重复开关都会清理计时，避免残留与动画叠加。
 */
export function usePresence(
  visible: boolean,
  exitMs: number
): { present: boolean; closing: boolean } {
  const [retained, setRetained] = useState(visible);

  useEffect(() => {
    if (visible) {
      setRetained(true);
      return;
    }
    if (!retained) return;
    const delay = prefersReducedMotion() ? 0 : Math.max(0, exitMs);
    const id = window.setTimeout(() => setRetained(false), delay);
    return () => window.clearTimeout(id);
  }, [visible, exitMs, retained]);

  return { present: visible || retained, closing: !visible && retained };
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(prefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(prefersReducedMotion());
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/** 把用户的动效偏好同步到根节点，CSS 与运行时共用同一开关。 */
export function useMotionAttribute(): void {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.motion = prefersReducedMotion() ? 'reduced' : 'full';
  }, [reduced]);
}
