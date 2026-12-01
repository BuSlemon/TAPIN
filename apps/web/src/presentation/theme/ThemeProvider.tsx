/* 全站主题：只用 data-theme 驱动 CSS Token，组件不各自持有颜色状态。
 * 偏好写入 localStorage；保留 system 预留给后续「跟随系统」入口。 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export type ThemeMode = 'light' | 'dark';
export type ThemePreference = ThemeMode | 'system';

export const THEME_STORAGE_KEY = 'tapin-theme';

type ThemeContextValue = {
  preference: ThemePreference;
  mode: ThemeMode;
  setPreference: (next: ThemePreference) => void;
  toggle: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemPrefersDark(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
}

function readPreference(): ThemePreference {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    /* 隐私模式 / 存储被禁用时回退浅色。 */
  }
  return 'light';
}

function resolveMode(preference: ThemePreference): ThemeMode {
  if (preference === 'system') return systemPrefersDark() ? 'dark' : 'light';
  return preference;
}

function applyMode(mode: ThemeMode) {
  const root = document.documentElement;
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'dark' ? '#101216' : '#ffffff');
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => readPreference());
  const [mode, setMode] = useState<ThemeMode>(() => resolveMode(readPreference()));
  const transitionTimer = useRef(0);
  const firstRun = useRef(true);

  /* 主题变化：先开启统一颜色过渡，再写 data-theme，让全站同一次绘制内换色。 */
  useEffect(() => {
    const root = document.documentElement;
    applyMode(mode);
    if (firstRun.current) {
      firstRun.current = false;
      return undefined;
    }
    window.clearTimeout(transitionTimer.current);
    root.classList.add('theme-anim');
    transitionTimer.current = window.setTimeout(() => {
      root.classList.remove('theme-anim');
    }, 360);
    return () => window.clearTimeout(transitionTimer.current);
  }, [mode]);

  /* 预留 system：偏好为 system 时跟随系统变化。 */
  useEffect(() => {
    if (preference !== 'system' || typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setMode(media.matches ? 'dark' : 'light');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    setMode(resolveMode(next));
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* 存储不可用时主题仍在本次会话生效。 */
    }
  }, []);

  const toggle = useCallback(() => {
    setPreference(mode === 'dark' ? 'light' : 'dark');
  }, [mode, setPreference]);

  const value = useMemo<ThemeContextValue>(
    () => ({ preference, mode, setPreference, toggle }),
    [preference, mode, setPreference, toggle]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme 必须在 ThemeProvider 内使用');
  return value;
}
