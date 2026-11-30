-- TAPIN 0101 · 领域模块 RLS（默认拒绝）

-- 房间辅助函数（security definer，避免 RLS 递归；仅返回布尔）
create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = p_room_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.can_read_room(p_room_id uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1 from public.rooms r
    where r.id = p_room_id
      and (
        r.visibility = 'public'
        or r.owner_id = (select auth.uid())
        or exists (
          select 1 from public.room_members m
          where m.room_id = r.id and m.user_id = (select auth.uid())
        )
      )
  );
$$;

revoke all on function public.is_room_member(uuid) from public, anon;
revoke all on function public.can_read_room(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;
grant execute on function public.can_read_room(uuid) to authenticated;

alter table public.content_datasets enable row level security;
alter table public.content_versions enable row level security;
alter table public.study_plans enable row level security;
alter table public.study_plan_days enable row level security;
alter table public.review_items enable row level security;
alter table public.study_sessions enable row level security;
alter table public.study_answers enable row level security;
alter table public.daily_stats enable row level security;
alter table public.notes enable row level security;
alter table public.note_links enable row level security;
alter table public.custom_entries enable row level security;
alter table public.hidden_entries enable row level security;
alter table public.ai_threads enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_runs enable row level security;
alter table public.ai_usage_daily enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.room_messages enable row level security;
alter table public.room_read_state enable row level security;

-- 内容：登录用户可读已发布内容
create policy content_datasets_select_published on public.content_datasets
  for select to authenticated using (status = 'published');
create policy content_versions_select_published on public.content_versions
  for select to authenticated using (
    status = 'published'
    and exists (
      select 1 from public.content_datasets d
      where d.id = content_versions.dataset_id and d.status = 'published'
    )
  );

-- 学习计划
create policy study_plans_all_own on public.study_plans
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy study_plan_days_all_own on public.study_plan_days
  for all to authenticated
  using (exists (select 1 from public.study_plans p where p.id = plan_id and p.user_id = (select auth.uid())))
  with check (exists (select 1 from public.study_plans p where p.id = plan_id and p.user_id = (select auth.uid())));

-- 复习
create policy review_items_all_own on public.review_items
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 学习记录
create policy study_sessions_all_own on public.study_sessions
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy study_answers_select_own on public.study_answers
  for select to authenticated using (user_id = (select auth.uid()));
create policy study_answers_insert_own on public.study_answers
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.study_sessions s
      where s.id = session_id and s.user_id = (select auth.uid())
    )
  );

create policy daily_stats_select_own on public.daily_stats
  for select to authenticated using (user_id = (select auth.uid()));

-- 笔记
create policy notes_all_own on public.notes
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy note_links_all_own on public.note_links
  for all to authenticated
  using (exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid())))
  with check (exists (select 1 from public.notes n where n.id = note_id and n.user_id = (select auth.uid())));

-- 自定义词 / 隐藏词
create policy custom_entries_all_own on public.custom_entries
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy hidden_entries_all_own on public.hidden_entries
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- AI
create policy ai_threads_all_own on public.ai_threads
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ai_messages_select_own on public.ai_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy ai_messages_insert_own on public.ai_messages
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.ai_threads t
      where t.id = thread_id and t.user_id = (select auth.uid())
    )
  );
create policy ai_runs_all_own on public.ai_runs
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy ai_usage_daily_select_own on public.ai_usage_daily
  for select to authenticated using (user_id = (select auth.uid()));

-- 聊天室
create policy rooms_select_visible on public.rooms
  for select to authenticated using (
    visibility = 'public' or owner_id = (select auth.uid()) or public.is_room_member(id)
  );
create policy rooms_insert_own on public.rooms
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy rooms_update_owner on public.rooms
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy rooms_delete_owner on public.rooms
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy room_members_select_member on public.room_members
  for select to authenticated using (
    user_id = (select auth.uid()) or public.is_room_member(room_id)
  );
create policy room_members_insert_self on public.room_members
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.rooms r
      where r.id = room_id and (r.visibility = 'public' or r.owner_id = (select auth.uid()))
    )
  );
create policy room_members_delete_self on public.room_members
  for delete to authenticated using (user_id = (select auth.uid()));

create policy room_messages_select_readable on public.room_messages
  for select to authenticated using (public.can_read_room(room_id));
create policy room_messages_insert_member on public.room_messages
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and kind = 'text'
    and public.is_room_member(room_id)
  );
create policy room_messages_delete_own on public.room_messages
  for delete to authenticated using (user_id = (select auth.uid()));

create policy room_read_state_all_own on public.room_read_state
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
