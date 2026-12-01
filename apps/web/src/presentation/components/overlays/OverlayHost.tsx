import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { durationMs, TOAST_HOLD_MS, usePresence, useReducedMotion } from '../../motion/runtime';

/**
 * 覆盖层与轻提示（B0）。
 * 对应组件契约：C-55 Sheet / C-56 Toast / C-82 OverlayHost。
 * 只允许同时存在一个覆盖层；关闭后 --t-dur-2 内继续拦截输入（M-09）。
 */

type OverlayPhase = 'open' | 'closing';

interface OverlayState {
  id: string;
  node: ReactNode;
  title?: string;
  footer?: ReactNode;
  phase: OverlayPhase;
}

export interface OverlayApi {
  open: (id: string, content: ReactNode, options?: { title?: string; footer?: ReactNode }) => void;
  close: () => void;
  activeId: string | null;
}

const OverlayContext = createContext<OverlayApi | null>(null);
const ToastContext = createContext<((message: string, tone?: 'info' | 'error') => void) | null>(null);

export function useOverlay(): OverlayApi {
  const api = useContext(OverlayContext);
  if (!api) throw new Error('useOverlay 必须在 OverlayHost 内使用');
  return api;
}

export function useToast(): (message: string, tone?: 'info' | 'error') => void {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast 必须在 OverlayHost 内使用');
  return api;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/* ---------------- C-55 Sheet ---------------- */

export function Sheet({
  phase,
  title,
  footer,
  onClose,
  panelRef,
  children,
}: {
  phase: OverlayPhase;
  title?: string;
  footer?: ReactNode;
  onClose: () => void;
  panelRef: RefObject<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <div className="t-overlay" data-state={phase}>
      <div className="t-overlay__scrim" onClick={onClose} aria-hidden="true" />
      <section
        className="t-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title ?? '对话框'}
        tabIndex={-1}
        ref={panelRef}
      >
        <header className="t-sheet__head">
          <span className="t-sheet__handle" aria-hidden="true" />
          <h2 className="t-sheet__title">{title ?? ''}</h2>
          <button type="button" className="t-sheet__close" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="t-sheet__body">{children}</div>
        {footer ? <div className="t-sheet__footer">{footer}</div> : null}
      </section>
    </div>
  );
}

/* ---------------- C-82 OverlayHost ---------------- */

export function OverlayHost({ children }: { children: ReactNode }) {
  const [overlay, setOverlay] = useState<OverlayState | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string; tone: 'info' | 'error' } | null>(
    null,
  );
  const panelRef = useRef<HTMLElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const toastTimer = useRef<number | null>(null);
  const lastToastRef = useRef<{ id: number; message: string; tone: 'info' | 'error' } | null>(null);
  const reduced = useReducedMotion();
  const toastExitMs = durationMs('--t-dur-2');
  const toastPresence = usePresence(Boolean(toast), toastExitMs);
  if (toast) lastToastRef.current = toast;
  const shownToast = toast ?? lastToastRef.current;

  const open = useCallback<OverlayApi['open']>((id, content, options) => {
    triggerRef.current =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setOverlay({ id, node: content, title: options?.title, footer: options?.footer, phase: 'open' });
  }, []);

  const close = useCallback(() => {
    setOverlay((previous) =>
      previous && previous.phase === 'open' ? { ...previous, phase: 'closing' } : previous,
    );
  }, []);

  useEffect(() => {
    if (overlay?.phase !== 'closing') return;
    const timer = window.setTimeout(
      () => {
        setOverlay(null);
        triggerRef.current?.focus();
        triggerRef.current = null;
      },
      reduced ? 0 : durationMs('--t-dur-2'),
    );
    return () => window.clearTimeout(timer);
  }, [overlay?.phase, reduced]);

  useEffect(() => {
    if (overlay?.phase !== 'open') return;
    const panel = panelRef.current;
    if (!panel) return;

    const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    (focusables[0] ?? panel).focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const nodes = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (node) => node.offsetParent !== null || node === document.activeElement,
      );
      if (nodes.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [overlay?.phase, close]);

  const toastApi = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = window.setTimeout(() => setToast(null), TOAST_HOLD_MS);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const overlayApi = useMemo<OverlayApi>(
    () => ({ open, close, activeId: overlay?.id ?? null }),
    [open, close, overlay?.id],
  );

  return (
    <OverlayContext.Provider value={overlayApi}>
      <ToastContext.Provider value={toastApi}>
        {children}
        {overlay && typeof document !== 'undefined'
          ? createPortal(
              <Sheet
                phase={overlay.phase}
                title={overlay.title}
                footer={overlay.footer}
                onClose={close}
                panelRef={panelRef}
              >
                {overlay.node}
              </Sheet>,
              document.body,
            )
          : null}
        {toastPresence.present && shownToast && typeof document !== 'undefined'
          ? createPortal(
              <div
                className="t-toast"
                data-tone={shownToast.tone}
                data-state={toastPresence.closing ? 'closing' : 'open'}
                role={shownToast.tone === 'error' ? 'alert' : 'status'}
                aria-live={shownToast.tone === 'error' ? 'assertive' : 'polite'}
                key={shownToast.id}
              >
                {shownToast.message}
              </div>,
              document.body,
            )
          : null}
      </ToastContext.Provider>
    </OverlayContext.Provider>
  );
}
