import type { ReactNode } from 'react';

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'success' | 'warning' | 'error'; children: ReactNode }) {
  return <div className={`notice notice-${tone}`}>{children}</div>;
}

export function Stat({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  accent?: 'brand' | 'cyan' | 'violet' | 'mint';
}) {
  return (
    <div className={`stat${accent ? ` stat-${accent}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

export function Progress({ value, max, label }: { value: number; max: number; label?: string }) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="progress-wrap">
      {label ? (
        <div className="row small muted">
          <span>{label}</span>
          <span className="spacer" />
          <span>
            {value} / {max}
          </span>
        </div>
      ) : null}
      <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        <div className="progress-fill" style={{ width: `${Math.round(ratio * 100)}%` }} />
      </div>
    </div>
  );
}

export function PageTitle({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="row page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {sub ? <div className="small muted">{sub}</div> : null}
      </div>
      {action ? <div className="page-head-action">{action}</div> : null}
    </div>
  );
}
