-- TAPIN 0002 · 平台内核表
-- profiles / devices / 同步 / 通知 / 审计

-- ---------- 账号档案 ----------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '学习者' check (char_length(display_name) between 1 and 60),
  avatar_url text,
  locale text not null default 'zh-CN',
  timezone text not null default 'Asia/Shanghai',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is '用户公开档案，注册时由触发器自动创建';

-- ---------- 设备 ----------
create table public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  device_id text not null check (char_length(device_id) between 1 and 128),
  platform text not null default 'web' check (platform in ('web', 'android')),
  app_version text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, device_id)
);

create index idx_user_devices_user on public.user_devices (user_id);

-- ---------- 同步 ----------
create table public.change_log (
  seq bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  entity text not null,
  record_id text not null,
  op text not null check (op in ('insert', 'update', 'delete')),
  version bigint not null default 1,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_change_log_user_seq on public.change_log (user_id, seq);

create table public.sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entity text not null,
  record_id text not null,
  incoming jsonb not null default '{}'::jsonb,
  existing jsonb not null default '{}'::jsonb,
  resolution text not null default 'pending' check (resolution in ('pending', 'client', 'server', 'merged')),
  created_at timestamptz not null default now()
);

create index idx_sync_conflicts_user on public.sync_conflicts (user_id, created_at desc);

-- ---------- 通知 ----------
create table public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  daily_reminder boolean not null default false,
  daily_reminder_at time not null default '20:00',
  weekly_summary boolean not null default true,
  weekly_day smallint not null default 0 check (weekly_day between 0 and 6),
  weekly_hour smallint not null default 9 check (weekly_hour between 0 and 23),
  dnd_start smallint not null default 22 check (dnd_start between 0 and 23),
  dnd_end smallint not null default 8 check (dnd_end between 0 and 23),
  timezone text not null default 'Asia/Shanghai',
  updated_at timestamptz not null default now()
);

comment on column public.notification_preferences.weekly_day is '0=周日 … 6=周六';

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  disabled boolean not null default false,
  failure_count integer not null default 0,
  last_success_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_push_subscriptions_user on public.push_subscriptions (user_id);

create table public.notification_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  dedupe_key text not null unique,
  payload jsonb not null default '{}'::jsonb,
  scheduled_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed', 'cancelled')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index idx_notification_jobs_due on public.notification_jobs (status, scheduled_at);

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.notification_jobs (id) on delete cascade,
  subscription_id uuid references public.push_subscriptions (id) on delete set null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  status_code integer,
  error text,
  created_at timestamptz not null default now()
);

create index idx_notification_deliveries_job on public.notification_deliveries (job_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null default 'system',
  title text not null,
  body text not null default '',
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_notifications_user on public.notifications (user_id, created_at desc);

-- ---------- 审计 ----------
create table audit.events (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_audit_events_actor on audit.events (actor_id, created_at desc);
create index idx_audit_events_action on audit.events (action, created_at desc);

-- ---------- 触发 ----------
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function app.touch_updated_at();

create trigger trg_notification_preferences_updated_at
  before update on public.notification_preferences
  for each row execute function app.touch_updated_at();
