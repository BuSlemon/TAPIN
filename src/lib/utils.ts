export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function formatDate(iso: string | Date | null | undefined, withTime = false): string {
  if (!iso) return '—';
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  const base = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return withTime ? `${base} ${pad(date.getHours())}:${pad(date.getMinutes())}` : base;
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  if (Number.isNaN(diff)) return '';
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;
  return formatDate(date);
}

export function formatDuration(ms: number | null | undefined): string {
  const total = Math.max(0, Math.round(ms ?? 0));
  if (total < 60_000) return `${Math.max(1, Math.round(total / 1000))} 秒`;
  const minutes = Math.round(total / 60_000);
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  return `${hours} 小时 ${minutes % 60} 分`;
}

export function percent(part: number, total: number): number {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function localDateKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function daysAgoKey(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return localDateKey(date);
}

export function greeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour < 5) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const text = raw.toLowerCase();
  if (!raw) return '操作失败，请稍后重试';
  if (text.includes('invalid login credentials')) return '邮箱或密码不正确';
  if (text.includes('email not confirmed')) return '邮箱尚未验证，请先完成验证';
  if (text.includes('user already registered')) return '该邮箱已注册，可直接登录';
  if (text.includes('password should be at least')) return '密码至少需要 6 个字符';
  if (text.includes('rate limit') || text.includes('too many')) return '操作过于频繁，请稍后再试';
  if (text.includes('failed to fetch') || text.includes('networkerror')) return '网络连接失败，请检查网络后重试';
  if (text.includes('invalid email')) return '邮箱格式不正确';
  if (text.includes('anonymous')) return '访客登录暂不可用，请使用邮箱注册';
  if (text.includes('jwt expired')) return '登录已过期，请重新登录';
  return raw;
}

export function plural(n: number, unit: string): string {
  return `${n} ${unit}`;
}

export function initials(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : 'T';
}

export function toLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}
