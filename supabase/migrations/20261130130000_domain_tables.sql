-- TAPIN 0100 · 领域模块表
-- 内容 / 学习计划 / SRS / 学习记录 / 统计 / 笔记 / 自定义词 / AI / 聊天室

-- ---------- 内容版本 ----------
create table public.content_datasets (
  id text primary key,
  kind text not null check (kind in ('dictionary', 'wordbook', 'grammar')),
  title text not null,
  description text not null default '',
  version text not null,
  checksum text,
  entry_count integer not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.content_versions (
  id uuid primary key default gen_random_uuid(),
  dataset_id text not null references public.content_datasets (id) on delete cascade,
  version text not null,
  checksum text,
  storage_path text,
  entry_count integer not null default 0,
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  notes text,
  released_at timestamptz,
  created_at timestamptz not null default now(),
  unique (dataset_id, version)
);

-- ---------- 学习计划 ----------
create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '我的学习计划' check (char_length(name) between 1 and 60),
  daily_new integer not null default 10 check (daily_new between 0 and 200),
  daily_review integer not null default 30 check (daily_review between 0 and 500),
  active boolean not null default true,
  version bigint not null default 1,
  server_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_study_plans_user on public.study_plans (user_id) where active;

create table public.study_plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.study_plans (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  created_at timestamptz not null default now(),
  unique (plan_id, weekday)
);

-- ---------- 复习调度 ----------
create table public.review_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_key text not null check (char_length(entry_key) between 1 and 120),
  entry jsonb not null default '{}'::jsonb,
  direction text not null default 'jp2zh' check (direction in ('jp2zh', 'zh2jp')),
  state text not null default 'new' check (state in ('new', 'learning', 'review', 'relearning', 'suspended')),
  due_at timestamptz not null default now(),
  stability real not null default 0,
  difficulty real not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  last_grade smallint,
  version bigint not null default 1,
  server_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, entry_key, direction)
);

create index idx_review_items_due on public.review_items (user_id, due_at) where state <> 'suspended';

-- ---------- 学习记录 ----------
create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id uuid references public.study_plans (id) on delete set null,
  mode text not null default 'mixed' check (mode in ('new', 'review', 'mixed')),
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  new_count integer not null default 0,
  review_count integer not null default 0,
  correct_count integer not null default 0,
  wrong_count integer not null default 0,
  duration_ms bigint not null default 0,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_study_sessions_user on public.study_sessions (user_id, started_at desc);

create table public.study_answers (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.study_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  review_item_id uuid references public.review_items (id) on delete set null,
  entry_key text not null,
  mode text not null default 'review' check (mode in ('new', 'review')),
  grade smallint not null check (grade between 0 and 3),
  correct boolean not null,
  elapsed_ms integer not null default 0 check (elapsed_ms >= 0),
  answered_at timestamptz not null default now()
);

create index idx_study_answers_session on public.study_answers (session_id, answered_at);
create index idx_study_answers_user on public.study_answers (user_id, answered_at desc);

create table public.daily_stats (
  user_id uuid not null references auth.users (id) on delete cascade,
  stat_date date not null,
  timezone text not null default 'Asia/Shanghai',
  new_learned integer not null default 0,
  reviewed integer not null default 0,
  correct integer not null default 0,
  wrong integer not null default 0,
  study_ms bigint not null default 0,
  streak integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, stat_date)
);

-- ---------- 笔记 ----------
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_key text,
  title text not null default '' check (char_length(title) <= 200),
  body jsonb not null default '{"type":"doc","content":[]}'::jsonb,
  body_text text not null default '',
  tags text[] not null default '{}',
  pinned boolean not null default false,
  version bigint not null default 1,
  server_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_notes_user on public.notes (user_id, updated_at desc);
create index idx_notes_tags on public.notes using gin (tags);

create table public.note_links (
  note_id uuid not null references public.notes (id) on delete cascade,
  entry_key text not null,
  created_at timestamptz not null default now(),
  primary key (note_id, entry_key)
);

-- ---------- 自定义词 ----------
create table public.custom_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  term text not null check (char_length(term) between 1 and 120),
  reading text not null default '',
  meaning text not null default '',
  pos text not null default '',
  tags text[] not null default '{}',
  examples jsonb not null default '[]'::jsonb,
  version bigint not null default 1,
  server_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, term, reading)
);

-- ---------- 隐藏词条 ----------
create table public.hidden_entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_key text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, entry_key)
);

-- ---------- AI ----------
create table public.ai_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '新对话' check (char_length(title) <= 120),
  archived boolean not null default false,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_ai_threads_user on public.ai_threads (user_id, last_message_at desc);

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.ai_threads (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content jsonb not null default '{}'::jsonb,
  tokens integer not null default 0,
  created_at timestamptz not null default now()
);

create index idx_ai_messages_thread on public.ai_messages (thread_id, created_at);

create table public.ai_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  thread_id uuid references public.ai_threads (id) on delete cascade,
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  idempotency_key text not null,
  model text,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (user_id, idempotency_key)
);

create table public.ai_usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_date date not null,
  requests integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  primary key (user_id, usage_date)
);

-- ---------- 聊天室 ----------
create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (char_length(name) between 1 and 60),
  topic text not null default '',
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  owner_id uuid not null references auth.users (id) on delete cascade,
  ai_enabled boolean not null default true,
  member_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_rooms_visibility on public.rooms (visibility, member_count desc);

create table public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index idx_room_members_user on public.room_members (user_id);

create table public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null default 'text' check (kind in ('text', 'ai', 'system')),
  body jsonb not null default '{}'::jsonb,
  seq bigint generated always as identity,
  created_at timestamptz not null default now()
);

create index idx_room_messages_room_seq on public.room_messages (room_id, seq);

create table public.room_read_state (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_seq bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- ---------- 触发器 ----------
create trigger trg_content_datasets_updated_at
  before update on public.content_datasets
  for each row execute function app.touch_updated_at();

create trigger trg_study_plans_touch
  before update on public.study_plans
  for each row execute function app.touch_updated_at();
create trigger trg_study_plans_stamp
  before insert or update on public.study_plans
  for each row execute function app.stamp_version();
create trigger trg_study_plans_log
  after insert or update or delete on public.study_plans
  for each row execute function app.log_change();

create trigger trg_review_items_touch
  before update on public.review_items
  for each row execute function app.touch_updated_at();
create trigger trg_review_items_stamp
  before insert or update on public.review_items
  for each row execute function app.stamp_version();
create trigger trg_review_items_log
  after insert or update or delete on public.review_items
  for each row execute function app.log_change();

create trigger trg_notes_touch
  before update on public.notes
  for each row execute function app.touch_updated_at();
create trigger trg_notes_stamp
  before insert or update on public.notes
  for each row execute function app.stamp_version();
create trigger trg_notes_log
  after insert or update or delete on public.notes
  for each row execute function app.log_change();

create trigger trg_custom_entries_touch
  before update on public.custom_entries
  for each row execute function app.touch_updated_at();
create trigger trg_custom_entries_stamp
  before insert or update on public.custom_entries
  for each row execute function app.stamp_version();
create trigger trg_custom_entries_log
  after insert or update or delete on public.custom_entries
  for each row execute function app.log_change();

create trigger trg_rooms_updated_at
  before update on public.rooms
  for each row execute function app.touch_updated_at();

create trigger trg_ai_threads_updated_at
  before update on public.ai_threads
  for each row execute function app.touch_updated_at();

-- 房间人数维护
create or replace function app.sync_room_member_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.rooms set member_count = member_count + 1 where id = new.room_id;
    return new;
  else
    update public.rooms set member_count = greatest(member_count - 1, 0) where id = old.room_id;
    return old;
  end if;
end;
$$;

create trigger trg_room_members_count
  after insert or delete on public.room_members
  for each row execute function app.sync_room_member_count();
