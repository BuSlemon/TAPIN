import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Icon, type IconName } from './Icon';
import { useMotionPrefs } from '../motion';
import { ease, spring } from '../motion/tokens';

export { Icon, Logo, NavIcon } from './Icon';
export type { IconName, NavIconName } from './Icon';

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

/* ------------------------------------------------------------------ */
/* Button                                                              */
/* ------------------------------------------------------------------ */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'quiet' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
  block?: boolean;
};

export function Button({
  variant = 'ghost',
  size = 'md',
  icon,
  iconRight,
  loading,
  block,
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  const { reduced } = useMotionPrefs();
  return (
    <motion.button
      type="button"
      className={cx('ds-btn', `ds-btn--${variant}`, `ds-btn--${size}`, block && 'ds-btn--block', className)}
      disabled={disabled || loading}
      whileTap={reduced ? undefined : { scale: 0.975 }}
      transition={{ duration: 0.09, ease: ease.out }}
      {...(rest as object)}
    >
      {loading ? <span className="ds-spinner ds-spinner--sm" aria-hidden="true" /> : icon ? <Icon name={icon} size={18} /> : null}
      {children ? <span className="ds-btn__label">{children}</span> : null}
      {iconRight ? <Icon name={iconRight} size={18} /> : null}
    </motion.button>
  );
}

export function IconButton({
  icon,
  label,
  size = 'md',
  variant = 'quiet',
  className,
  ...rest
}: Omit<ButtonProps, 'children' | 'icon'> & { icon: IconName; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('ds-iconbtn', `ds-iconbtn--${size}`, `ds-iconbtn--${variant}`, className)}
      {...rest}
    >
      <Icon name={icon} size={size === 'sm' ? 16 : size === 'lg' ? 22 : 19} />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Panel({
  as: Tag = 'section',
  className,
  children,
  ...rest
}: { as?: 'section' | 'div' | 'article' | 'aside'; className?: string; children: ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={cx('ds-panel', className)} {...rest}>
      {children}
    </Tag>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
  eyebrow,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="ds-pagehead">
      <div className="ds-pagehead__main">
        {back ? <div className="ds-pagehead__back">{back}</div> : null}
        {eyebrow ? <p className="ds-pagehead__eyebrow">{eyebrow}</p> : null}
        <h1 className="ds-pagehead__title">{title}</h1>
        {subtitle ? <p className="ds-pagehead__sub">{subtitle}</p> : null}
      </div>
      {actions ? <div className="ds-pagehead__actions">{actions}</div> : null}
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('ds-field', className)}>
      {label ? (
        <label className="ds-field__label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : null}
      {children}
      {error ? <p className="ds-field__error">{error}</p> : hint ? <p className="ds-field__hint">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cx('ds-input', className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cx('ds-input ds-textarea', className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="ds-select">
      <select className={cx('ds-input ds-select__control', className)} {...rest}>
        {children}
      </select>
      <Icon name="chevron-down" size={16} />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Feedback                                                            */
/* ------------------------------------------------------------------ */

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'brand' | 'correct' | 'wrong' | 'info' | 'violet';
  className?: string;
}) {
  return <span className={cx('ds-badge', `ds-badge--${tone}`, className)}>{children}</span>;
}

export function Notice({
  tone = 'info',
  title,
  children,
  onClose,
}: {
  tone?: 'info' | 'correct' | 'wrong' | 'warning';
  title?: ReactNode;
  children?: ReactNode;
  onClose?: () => void;
}) {
  const icon: IconName =
    tone === 'correct' ? 'check-circle' : tone === 'wrong' ? 'x-circle' : tone === 'warning' ? 'warning' : 'info';
  return (
    <div className={cx('ds-notice', `ds-notice--${tone}`)} role={tone === 'wrong' ? 'alert' : 'status'}>
      <Icon name={icon} size={18} />
      <div className="ds-notice__body">
        {title ? <strong>{title}</strong> : null}
        {children ? <div>{children}</div> : null}
      </div>
      {onClose ? <IconButton icon="close" label="关闭" size="sm" onClick={onClose} /> : null}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx('ds-spinner', className)} role="status" aria-label="加载中" />;
}

export function Empty({
  icon = 'sparkle',
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="ds-empty">
      <span className="ds-empty__icon">
        <Icon name={icon} size={26} />
      </span>
      <p className="ds-empty__title">{title}</p>
      {children ? <p className="ds-empty__text">{children}</p> : null}
      {action ? <div className="ds-empty__action">{action}</div> : null}
    </div>
  );
}

export function Progress({ value, tone = 'brand', label }: { value: number; tone?: 'brand' | 'correct' | 'violet'; label?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cx('ds-progress', `ds-progress--${tone}`)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={label ?? '进度'}>
      <motion.span className="ds-progress__fill" animate={{ width: `${pct}%` }} transition={spring.soft} />
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: ReactNode; value: ReactNode; hint?: ReactNode; tone?: 'brand' | 'correct' | 'wrong' | 'violet' }) {
  return (
    <div className={cx('ds-stat', tone && `ds-stat--${tone}`)}>
      <span className="ds-stat__label">{label}</span>
      <span className="ds-stat__value">{value}</span>
      {hint ? <span className="ds-stat__hint">{hint}</span> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Segmented tabs                                                      */
/* ------------------------------------------------------------------ */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const groupId = useId();
  return (
    <div className={cx('ds-seg', className)} role="tablist" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={cx('ds-seg__item', active && 'is-active')}
            onClick={() => onChange(option.value)}
          >
            {active ? (
              <motion.span
                layoutId={`seg-${groupId}`}
                className="ds-seg__thumb"
                transition={spring.soft}
                style={{ position: 'absolute', inset: 0 }}
              />
            ) : null}
            <span className="ds-seg__label">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dialog                                                              */
/* ------------------------------------------------------------------ */

export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  width = 480,
  variant = 'center',
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  variant?: 'center' | 'side';
}) {
  const { reduced } = useMotionPrefs();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="ds-dialog"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.18 }}
        >
          <button className="ds-dialog__scrim" type="button" aria-label="关闭弹窗" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : '对话框'}
            className={cx('ds-dialog__panel', `ds-dialog__panel--${variant}`)}
            style={{ width: variant === 'center' ? `min(${width}px, calc(100vw - 32px))` : undefined }}
            initial={reduced ? { opacity: 0 } : variant === 'side' ? { x: 48, opacity: 0 } : { y: 16, opacity: 0, scale: 0.98 }}
            animate={reduced ? { opacity: 1 } : variant === 'side' ? { x: 0, opacity: 1 } : { y: 0, opacity: 1, scale: 1 }}
            exit={reduced ? { opacity: 0 } : variant === 'side' ? { x: 48, opacity: 0 } : { y: 10, opacity: 0, scale: 0.99 }}
            transition={reduced ? { duration: 0 } : spring.soft}
          >
            {title ? (
              <header className="ds-dialog__head">
                <h2>{title}</h2>
                <IconButton icon="close" label="关闭" onClick={onClose} />
              </header>
            ) : null}
            <div className="ds-dialog__body">{children}</div>
            {footer ? <footer className="ds-dialog__foot">{footer}</footer> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

/* ------------------------------------------------------------------ */
/* Confirm                                                             */
/* ------------------------------------------------------------------ */

export function useConfirm() {
  const [state, setState] = useState<{ message: string; detail?: string; resolve: (ok: boolean) => void } | null>(null);

  const confirm = (message: string, detail?: string) =>
    new Promise<boolean>((resolve) => setState({ message, detail, resolve }));

  const node = (
    <Dialog
      open={Boolean(state)}
      onClose={() => {
        state?.resolve(false);
        setState(null);
      }}
      title="请确认"
      footer={
        <>
          <Button
            onClick={() => {
              state?.resolve(false);
              setState(null);
            }}
          >
            取消
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              state?.resolve(true);
              setState(null);
            }}
          >
            确认
          </Button>
        </>
      }
    >
      <p className="ds-confirm__msg">{state?.message}</p>
      {state?.detail ? <p className="ds-confirm__detail">{state.detail}</p> : null}
    </Dialog>
  );

  return { confirm, confirmNode: node };
}

/* ------------------------------------------------------------------ */
/* Toast                                                               */
/* ------------------------------------------------------------------ */

type ToastItem = { id: number; text: string; tone: 'info' | 'correct' | 'wrong' };
type ToastApi = { push: (text: string, tone?: ToastItem['tone']) => void };

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const api = useMemo<ToastApi>(
    () => ({
      push(text, tone = 'info') {
        const id = Date.now() + Math.random();
        setItems((prev) => [...prev.slice(-2), { id, text, tone }]);
        window.setTimeout(() => setItems((prev) => prev.filter((item) => item.id !== id)), 2600);
      },
    }),
    [],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="ds-toasts" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((item) => (
            <motion.div
              key={item.id}
              className={cx('ds-toast', `ds-toast--${item.tone}`)}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={spring.soft}
            >
              <Icon name={item.tone === 'correct' ? 'check-circle' : item.tone === 'wrong' ? 'x-circle' : 'info'} size={17} />
              <span>{item.text}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast 必须在 ToastProvider 内使用');
  return ctx;
}

/* ------------------------------------------------------------------ */
/* Background ribbons                                                  */
/* ------------------------------------------------------------------ */

export function Ribbons({ dense = false }: { dense?: boolean }) {
  return (
    <div className={cx('ds-ribbons', dense && 'ds-ribbons--dense')} aria-hidden="true">
      <span className="ds-ribbons__line ds-ribbons__line--1" />
      <span className="ds-ribbons__line ds-ribbons__line--2" />
      <span className="ds-ribbons__line ds-ribbons__line--3" />
      <span className="ds-ribbons__line ds-ribbons__line--4" />
      <span className="ds-ribbons__line ds-ribbons__line--5" />
      <span className="ds-ribbons__line ds-ribbons__line--6" />
    </div>
  );
}
