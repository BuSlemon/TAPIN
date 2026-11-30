import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { Link } from 'react-router-dom';
import type { LinkProps } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

/* ------------------------------------------------------------------ */
/* 布局                                                                */
/* ------------------------------------------------------------------ */

export function Page({
  children,
  width = 'wide',
  className = '',
  id,
}: {
  children: ReactNode;
  width?: 'wide' | 'narrow' | 'full';
  className?: string;
  id?: string;
}) {
  return (
    <main id={id} className={`tp-page tp-page--${width}${className ? ` ${className}` : ''}`}>
      {children}
    </main>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  backTo,
  backLabel = '返回',
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <header className="tp-page-head">
      <div className="tp-page-head__main">
        {backTo ? (
          <Link to={backTo} className="tp-backlink">
            <Icon name="back" size={16} />
            <span>{backLabel}</span>
          </Link>
        ) : null}
        {eyebrow ? <div className="tp-eyebrow">{eyebrow}</div> : null}
        <h1 className="tp-page-title">{title}</h1>
        {description ? <p className="tp-page-desc">{description}</p> : null}
      </div>
      {actions ? <div className="tp-page-head__actions">{actions}</div> : null}
    </header>
  );
}

export function Stack({
  children,
  gap = 'md',
  className = '',
}: {
  children: ReactNode;
  gap?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  return <div className={`tp-stack tp-stack--${gap}${className ? ` ${className}` : ''}`}>{children}</div>;
}

export function Inline({
  children,
  gap = 'sm',
  align = 'center',
  justify = 'start',
  wrap = true,
  className = '',
}: {
  children: ReactNode;
  gap?: 'xs' | 'sm' | 'md' | 'lg';
  align?: 'start' | 'center' | 'end' | 'stretch';
  justify?: 'start' | 'center' | 'end' | 'between';
  wrap?: boolean;
  className?: string;
}) {
  return (
    <div
      className={[
        'tp-inline',
        `tp-inline--gap-${gap}`,
        `tp-inline--align-${align}`,
        `tp-inline--justify-${justify}`,
        wrap ? 'tp-inline--wrap' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}

export function Grid({
  children,
  cols = 2,
  className = '',
}: {
  children: ReactNode;
  cols?: 2 | 3 | 4;
  className?: string;
}) {
  return <div className={`tp-grid tp-grid--${cols}${className ? ` ${className}` : ''}`}>{children}</div>;
}

export function Divider({ label }: { label?: string }) {
  if (label) {
    return (
      <div className="tp-divider tp-divider--label">
        <span>{label}</span>
      </div>
    );
  }
  return <hr className="tp-divider" />;
}

/* ------------------------------------------------------------------ */
/* 容器                                                                */
/* ------------------------------------------------------------------ */

export function Card({
  children,
  tone = 'surface',
  className = '',
  padded = true,
}: {
  children: ReactNode;
  tone?: 'surface' | 'brand' | 'ink' | 'quiet' | 'paper';
  className?: string;
  padded?: boolean;
}) {
  return (
    <div
      className={['tp-card', `tp-card--${tone}`, padded ? 'tp-card--padded' : '', className]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </div>
  );
}

export function Section({
  title,
  meta,
  action,
  children,
  tone = 'surface',
  className = '',
}: {
  title?: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  tone?: 'surface' | 'brand' | 'ink' | 'quiet' | 'paper';
  className?: string;
}) {
  return (
    <section className={['tp-card', `tp-card--${tone}`, 'tp-card--padded', className].filter(Boolean).join(' ')}>
      {title ? (
        <div className="tp-card-head">
          <div className="tp-card-head__text">
            <h2 className="tp-card-title">{title}</h2>
            {meta ? <div className="tp-card-meta">{meta}</div> : null}
          </div>
          {action ? <div className="tp-card-head__action">{action}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 数据展示                                                            */
/* ------------------------------------------------------------------ */

export function StatTile({
  label,
  value,
  unit,
  hint,
  tone = 'plain',
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  hint?: ReactNode;
  tone?: 'plain' | 'brand' | 'cyan' | 'violet' | 'mint' | 'ink';
}) {
  return (
    <div className={`tp-stat tp-stat--${tone}`}>
      <div className="tp-stat__label">{label}</div>
      <div className="tp-stat__value">
        {value}
        {unit ? <span className="tp-stat__unit">{unit}</span> : null}
      </div>
      {hint ? <div className="tp-stat__hint">{hint}</div> : null}
    </div>
  );
}

export function Meter({
  value,
  max,
  label,
  hint,
  tone = 'brand',
}: {
  value: number;
  max: number;
  label?: ReactNode;
  hint?: ReactNode;
  tone?: 'brand' | 'cyan' | 'violet' | 'mint';
}) {
  const safeMax = max > 0 ? max : 1;
  const percent = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  return (
    <div className="tp-meter">
      {label || hint ? (
        <div className="tp-meter__head">
          <span>{label}</span>
          <span className="tp-meter__hint">{hint ?? `${percent}%`}</span>
        </div>
      ) : null}
      <div
        className={`tp-meter__track tp-meter__track--${tone}`}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div className="tp-meter__fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'brand' | 'success' | 'danger' | 'warning' | 'info' | 'violet';
}) {
  return <span className={`tp-badge tp-badge--${tone}`}>{children}</span>;
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initial = (name || 'T').slice(0, 1).toUpperCase();
  return (
    <span className="tp-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}>
      {initial}
    </span>
  );
}

export function List({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <ul className={`tp-list${className ? ` ${className}` : ''}`}>{children}</ul>;
}

export function ListRow({
  to,
  title,
  meta,
  lead,
  trail,
  children,
  onClick,
  active = false,
  className = '',
}: {
  to?: string;
  title?: ReactNode;
  meta?: ReactNode;
  lead?: ReactNode;
  trail?: ReactNode;
  children?: ReactNode;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}) {
  const body = (
    <>
      {lead ? <span className="tp-list-row__lead">{lead}</span> : null}
      <span className="tp-list-row__body">
        {children ?? (
          <>
            {title ? <span className="tp-list-row__title">{title}</span> : null}
            {meta ? <span className="tp-list-row__meta">{meta}</span> : null}
          </>
        )}
      </span>
      {trail ? <span className="tp-list-row__trail">{trail}</span> : null}
    </>
  );
  return (
    <li className={['tp-list-row', active ? 'is-active' : '', className].filter(Boolean).join(' ')}>
      {to ? (
        <Link to={to} className="tp-list-row__hit">
          {body}
        </Link>
      ) : (
        <button type="button" className="tp-list-row__hit" onClick={onClick} disabled={!onClick}>
          {body}
        </button>
      )}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* 反馈                                                                */
/* ------------------------------------------------------------------ */

export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'success' | 'warning' | 'error' | 'brand';
  title?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={`tp-notice tp-notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title ? <div className="tp-notice__title">{title}</div> : null}
      <div className="tp-notice__body">{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  action,
  icon = 'compass',
}: {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  icon?: IconName;
}) {
  return (
    <div className="tp-empty">
      <span className="tp-empty__icon">
        <Icon name={icon} size={28} />
      </span>
      <div className="tp-empty__title">{title}</div>
      {hint ? <p className="tp-empty__hint">{hint}</p> : null}
      {action ? <div className="tp-empty__action">{action}</div> : null}
    </div>
  );
}

export function Spinner({ label = '加载中' }: { label?: string }) {
  return (
    <span className="tp-spinner-wrap" role="status" aria-label={label}>
      <span className="tp-spinner" aria-hidden="true" />
    </span>
  );
}

export function LoadingScreen({ label = '正在加载 TAPIN' }: { label?: string }) {
  return (
    <div className="tp-loading-screen">
      <span className="tp-loading-mark">T</span>
      <Spinner label={label} />
      <span className="tp-loading-text">{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 操作                                                                */
/* ------------------------------------------------------------------ */

type ButtonVariant = 'primary' | 'ink' | 'outline' | 'ghost' | 'danger' | 'soft';
type ButtonSize = 'sm' | 'md' | 'lg';

function buttonClass(variant: ButtonVariant, size: ButtonSize, block: boolean, className: string) {
  return ['tp-btn', `tp-btn--${variant}`, `tp-btn--${size}`, block ? 'tp-btn--block' : '', className]
    .filter(Boolean)
    .join(' ');
}

export function Button({
  children,
  variant = 'outline',
  size = 'md',
  block = false,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
}) {
  return (
    <button type="button" className={buttonClass(variant, size, block, className)} {...rest}>
      {children}
    </button>
  );
}

export function ButtonLink({
  to,
  children,
  variant = 'outline',
  size = 'md',
  block = false,
  className = '',
  ...rest
}: Omit<LinkProps, 'to' | 'className'> & {
  to: string;
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
}) {
  return (
    <Link to={to} className={buttonClass(variant, size, block, className)} {...rest}>
      {children}
    </Link>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  optional,
}: {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  optional?: boolean;
}) {
  return (
    <div className="tp-field">
      {label ? (
        <label className="tp-field__label" htmlFor={htmlFor}>
          {label}
          {optional ? <span className="tp-field__optional">选填</span> : null}
        </label>
      ) : null}
      {children}
      {error ? <div className="tp-field__error">{error}</div> : null}
      {hint && !error ? <div className="tp-field__hint">{hint}</div> : null}
    </div>
  );
}

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`tp-input${className ? ` ${className}` : ''}`} {...props} />;
}

export function TextArea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`tp-input tp-textarea${className ? ` ${className}` : ''}`} {...props} />;
}

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`tp-input tp-select${className ? ` ${className}` : ''}`} {...props}>
      {children}
    </select>
  );
}

export function Segmented({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: string; label: ReactNode }[];
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  return (
    <div className="tp-seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={`tp-seg__item${option.value === value ? ' is-active' : ''}`}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <div className={`tp-switch-row${disabled ? ' is-disabled' : ''}`}>
      <div className="tp-switch-row__text">
        <div className="tp-switch-row__label">{label}</div>
        {description ? <div className="tp-switch-row__desc">{description}</div> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={typeof label === 'string' ? label : '切换'}
        className={`tp-switch${checked ? ' is-on' : ''}`}
        onClick={() => onChange(!checked)}
        disabled={disabled}
      >
        <span className="tp-switch__thumb" />
      </button>
    </div>
  );
}
