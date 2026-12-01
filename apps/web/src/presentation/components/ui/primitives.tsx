import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

/**
 * B0 基础视觉原语（L0/L1）。
 * 只负责呈现与交互语义，不读取 store、不调用 domain、不发请求。
 * 对应组件契约：C-04 / C-06 / C-08 / C-10 / C-11 / C-12 / C-13 / C-14 / C-15 / C-17 / C-20。
 */

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

/* ---------------- C-13 Button ---------------- */

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'default' | 'ghost' | 'danger';
  size?: 'md' | 'sm';
  loading?: boolean;
  block?: boolean;
}

export function Button({
  variant = 'default',
  size = 'md',
  loading = false,
  block = false,
  className,
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={cx('t-btn', className)}
      data-variant={variant}
      data-size={size}
      data-block={block ? 'true' : undefined}
      data-loading={loading ? 'true' : undefined}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
    >
      {loading ? <span className="t-btn__spinner" aria-hidden="true" /> : null}
      <span className="t-btn__label">{children}</span>
    </button>
  );
}

/* ---------------- C-10 Card ---------------- */

export interface CardProps {
  tone?: 'default' | 'muted' | 'accent';
  className?: string;
  children: ReactNode;
}

export function Card({ tone = 'default', className, children }: CardProps) {
  return (
    <div className={cx('t-card', className)} data-tone={tone}>
      {children}
    </div>
  );
}

/* ---------------- C-11 SectionTitle ---------------- */

export function SectionTitle({
  children,
  action,
  className,
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('t-section-title', className)}>
      <h2>{children}</h2>
      {action ? <div className="t-section-title__action">{action}</div> : null}
    </div>
  );
}

/* ---------------- C-20 MetaRow ---------------- */

export interface MetaItem {
  label: ReactNode;
  value: ReactNode;
}

export function MetaRow({ items, className }: { items: MetaItem[]; className?: string }) {
  return (
    <dl className={cx('t-meta', className)}>
      {items.map((item, index) => (
        <div className="t-meta__pair" key={index}>
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ---------------- C-17 Meter ---------------- */

export function Meter({
  value,
  max = 100,
  label,
  tone = 'accent',
  className,
}: {
  value: number;
  max?: number;
  label?: ReactNode;
  tone?: 'accent' | 'mint' | 'lemon' | 'pink' | 'cyan';
  className?: string;
}) {
  const safeMax = max > 0 ? max : 1;
  const ratio = Math.min(1, Math.max(0, value / safeMax));

  return (
    <div className={cx('t-meter', className)} data-tone={tone}>
      {label ? <div className="t-meter__label">{label}</div> : null}
      <div
        className="t-meter__track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={Math.round(Math.min(value, safeMax))}
      >
        <span className="t-meter__fill" style={{ transform: `scaleX(${ratio})` }} />
      </div>
    </div>
  );
}

/* ---------------- C-15 EmptyState ---------------- */

export function EmptyState({
  title,
  hint,
  action,
  className,
}: {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx('t-empty', className)}>
      <span className="t-empty__mark" aria-hidden="true" />
      <p className="t-empty__title">{title}</p>
      {hint ? <p className="t-empty__hint">{hint}</p> : null}
      {action ? <div className="t-empty__action">{action}</div> : null}
    </div>
  );
}

/* ---------------- C-08 BackButton ---------------- */

/**
 * 应用内是否还有真实的上一条历史。
 * HashRouter 会维护 history.state.idx；直接打开 / 刷新时 idx 为 0，
 * 此时返回应回退到页面登记的固定入口，而不是离开应用。
 */
function hasInAppHistory(locationKey: string): boolean {
  if (typeof window === 'undefined') return false;
  const state = window.history.state as { idx?: unknown } | null;
  if (state && typeof state.idx === 'number') return state.idx > 0;
  // MemoryRouter / 无 history.state 的环境用 location.key 判断是否发生过应用内导航。
  return locationKey !== 'default';
}

export function BackButton({
  to,
  label = '返回',
  onClick,
  className,
}: {
  to?: string;
  label?: string;
  onClick?: () => void;
  className?: string;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const content = (
    <>
      <span className="t-back__arrow" aria-hidden="true">
        ←
      </span>
      <span>{label}</span>
    </>
  );

  const goBack = () => {
    if (onClick) {
      onClick();
      return;
    }
    if (hasInAppHistory(location.key)) {
      navigate(-1);
      return;
    }
    if (to) navigate(to, { replace: true });
  };

  if (to) {
    return (
      <Link
        to={to}
        className={cx('t-back', className)}
        onClick={(event) => {
          event.preventDefault();
          goBack();
        }}
      >
        {content}
      </Link>
    );
  }

  return (
    <button type="button" className={cx('t-back', className)} onClick={goBack}>
      {content}
    </button>
  );
}

/* ---------------- C-09 SwitchRow ---------------- */

/**
 * 整行可点击的开关行。
 * 视觉上的开关只是指示器，点击行内任意位置都会切换，
 * 避免只有开关本体响应点击造成点击区域与视觉边界不一致。
 */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={cx('settings-row', 'settings-row--switch', className)}
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="settings-row__body">
        <span className="settings-row__label">{label}</span>
        {hint ? <span className="settings-row__hint">{hint}</span> : null}
      </span>
      <span className="settings-switch" data-on={checked ? 'true' : 'false'} aria-hidden="true">
        <span />
      </span>
    </button>
  );
}

/* ---------------- C-04 PageHead ---------------- */

export function PageHead({
  title,
  desc,
  action,
  back,
  className,
}: {
  title: ReactNode;
  desc?: ReactNode;
  action?: ReactNode;
  back?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx('t-page-head', className)}>
      {back ? <div className="t-page-head__back">{back}</div> : null}
      <div className="t-page-head__main">
        <h1 className="t-page-head__title">{title}</h1>
        {desc ? <p className="t-page-head__desc">{desc}</p> : null}
      </div>
      {action ? <div className="t-page-head__action">{action}</div> : null}
    </header>
  );
}

/* ---------------- C-06 ScrollViewport ---------------- */

export function ScrollViewport({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cx('t-scroll', className)}>{children}</div>;
}

/* ---------------- C-14 ListRow ---------------- */

interface ListRowBase {
  title: ReactNode;
  subtitle?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  meta?: ReactNode;
  selected?: boolean;
  className?: string;
}

export type ListRowProps = ListRowBase &
  (
    | { href: string; onClick?: never }
    | { href?: never; onClick?: () => void }
  );

export function ListRow({
  title,
  subtitle,
  leading,
  trailing,
  meta,
  selected = false,
  className,
  href,
  onClick,
}: ListRowProps) {
  const body = (
    <>
      {leading ? <span className="t-row__leading">{leading}</span> : null}
      <span className="t-row__body">
        <span className="t-row__title">{title}</span>
        {subtitle ? <span className="t-row__subtitle">{subtitle}</span> : null}
        {meta ? <span className="t-row__meta">{meta}</span> : null}
      </span>
      {trailing ? <span className="t-row__trailing">{trailing}</span> : null}
    </>
  );

  const shared = {
    className: cx('t-row', className),
    'data-selected': selected ? 'true' : undefined,
  } as const;

  if (href) {
    return (
      <Link {...shared} to={href} aria-current={selected ? 'true' : undefined}>
        {body}
      </Link>
    );
  }

  return (
    <button {...shared} type="button" onClick={onClick} aria-current={selected ? 'true' : undefined}>
      {body}
    </button>
  );
}

/* ---------------- C-12 ChipGroup ---------------- */

export interface ChipOption {
  id: string;
  label: ReactNode;
  count?: number;
  disabled?: boolean;
}

export function ChipGroup({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: ChipOption[];
  value: string | null;
  onChange: (id: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div className={cx('t-chips', className)} role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            className="t-chip"
            aria-pressed={active}
            disabled={option.disabled}
            onClick={() => onChange(option.id)}
          >
            <span>{option.label}</span>
            {typeof option.count === 'number' ? (
              <span className="t-chip__count">{option.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
