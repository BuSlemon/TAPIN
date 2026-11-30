-- TAPIN 0104 · 聊天室 AI 策略、成员目录与邀请
-- 仅新增策略与成员协作能力；不存储明文以外的运行态数据。

create table if not exists public.room_ai_configs (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  mode text not null default 'official' check (mode in ('official', 'custom')),
  enabled boolean not null default true,
  endpoint text not null default '',
  model text not null default '',
  format text not null default 'auto' check (format in ('auto', 'openai', 'anthropic')),
  key_hint text not null default '',
  verified_at timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- 第三方密钥单独存放，RLS 开启且不授予任何客户端策略；
-- 仅 security definer 写入，后续由 Edge Function 以 service role 读取。
create table if not exists public.room_ai_secrets (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  api_key text not null,
  updated_at timestamptz not null default now()
);

alter table public.room_ai_configs enable row level security;
alter table public.room_ai_secrets enable row level security;

drop policy if exists room_ai_configs_select_member on public.room_ai_configs;
create policy room_ai_configs_select_member on public.room_ai_configs
  for select to authenticated using (
    public.is_room_member(room_id)
    or exists (select 1 from public.rooms r where r.id = room_id and r.owner_id = (select auth.uid()))
  );

grant select on public.room_ai_configs to authenticated;
revoke all on public.room_ai_secrets from anon, authenticated;

create or replace function public.room_ai_config(p_room_id uuid)
returns table (
  room_id uuid,
  mode text,
  enabled boolean,
  endpoint text,
  model text,
  format text,
  key_hint text,
  has_key boolean,
  verified_at timestamptz,
  updated_at timestamptz,
  can_edit boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    coalesce(c.mode, 'official'),
    coalesce(c.enabled, r.ai_enabled, true),
    coalesce(c.endpoint, ''),
    coalesce(c.model, ''),
    coalesce(c.format, 'auto'),
    coalesce(c.key_hint, ''),
    exists (select 1 from public.room_ai_secrets s where s.room_id = r.id),
    c.verified_at,
    coalesce(c.updated_at, r.updated_at),
    r.owner_id = (select auth.uid())
  from public.rooms r
  left join public.room_ai_configs c on c.room_id = r.id
  where r.id = p_room_id
    and (
      public.is_room_member(r.id)
      or r.owner_id = (select auth.uid())
    );
$$;

create or replace function public.save_room_ai_config(
  p_room_id uuid,
  p_mode text,
  p_enabled boolean,
  p_endpoint text default '',
  p_model text default '',
  p_format text default 'auto',
  p_api_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text := nullif(btrim(coalesce(p_api_key, '')), '');
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '28000';
  end if;
  if not exists (select 1 from public.rooms r where r.id = p_room_id and r.owner_id = v_uid) then
    raise exception '只有聊天室创建者可以配置房间 AI' using errcode = '42501';
  end if;
  if p_mode not in ('official', 'custom') then
    raise exception 'AI 模式不合法' using errcode = '22023';
  end if;
  if p_format not in ('auto', 'openai', 'anthropic') then
    raise exception '接口格式不合法' using errcode = '22023';
  end if;

  insert into public.room_ai_configs (room_id, mode, enabled, endpoint, model, format, key_hint, updated_by)
  values (
    p_room_id,
    p_mode,
    coalesce(p_enabled, true),
    case when p_mode = 'custom' then btrim(coalesce(p_endpoint, '')) else '' end,
    case when p_mode = 'custom' then btrim(coalesce(p_model, '')) else '' end,
    case when p_mode = 'custom' then p_format else 'auto' end,
    case when v_key is null then '' else left(v_key, 4) || '…' || right(v_key, 4) end,
    v_uid
  )
  on conflict (room_id) do update set
    mode = excluded.mode,
    enabled = excluded.enabled,
    endpoint = excluded.endpoint,
    model = excluded.model,
    format = excluded.format,
    key_hint = case when v_key is null then public.room_ai_configs.key_hint else excluded.key_hint end,
    updated_by = v_uid,
    updated_at = now();

  if v_key is not null then
    insert into public.room_ai_secrets (room_id, api_key)
    values (p_room_id, v_key)
    on conflict (room_id) do update set api_key = excluded.api_key, updated_at = now();
  elsif p_mode = 'official' then
    delete from public.room_ai_secrets where room_id = p_room_id;
  end if;

  update public.rooms set ai_enabled = coalesce(p_enabled, true), updated_at = now() where id = p_room_id;
end;
$$;

create or replace function public.room_member_overview(p_room_id uuid)
returns table (user_id uuid, display_name text, role text, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, coalesce(p.display_name, '学习者'), m.role, m.joined_at
  from public.room_members m
  left join public.profiles p on p.id = m.user_id
  where m.room_id = p_room_id
    and (
      public.is_room_member(p_room_id)
      or exists (select 1 from public.rooms r where r.id = p_room_id and r.owner_id = (select auth.uid()))
    )
  order by m.joined_at;
$$;

create or replace function public.invite_room_member(p_room_id uuid, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target uuid;
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '28000';
  end if;
  if not exists (select 1 from public.rooms r where r.id = p_room_id and r.owner_id = v_uid) then
    raise exception '只有聊天室创建者可以邀请成员' using errcode = '42501';
  end if;

  select id into v_target from auth.users where lower(email) = lower(btrim(coalesce(p_email, ''))) limit 1;
  if v_target is null then
    raise exception '没有找到该邮箱对应的账号' using errcode = 'P0002';
  end if;

  insert into public.room_members (room_id, user_id, role)
  values (p_room_id, v_target, 'member')
  on conflict (room_id, user_id) do nothing;

  return v_target;
end;
$$;

grant execute on function public.room_ai_config(uuid) to authenticated;
grant execute on function public.save_room_ai_config(uuid, text, boolean, text, text, text, text) to authenticated;
grant execute on function public.room_member_overview(uuid) to authenticated;
grant execute on function public.invite_room_member(uuid, text) to authenticated;
