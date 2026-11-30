-- TAPIN 0003 · 平台内核 RLS（默认拒绝）

alter table public.profiles enable row level security;
alter table public.user_devices enable row level security;
alter table public.change_log enable row level security;
alter table public.sync_conflicts enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_jobs enable row level security;
alter table public.notification_deliveries enable row level security;
alter table public.notifications enable row level security;
alter table audit.events enable row level security;

-- profiles：仅本人可读可改
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_insert_own on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_update_own on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- devices
create policy user_devices_all_own on public.user_devices
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- 同步
create policy change_log_select_own on public.change_log
  for select to authenticated using (user_id = (select auth.uid()));
create policy sync_conflicts_select_own on public.sync_conflicts
  for select to authenticated using (user_id = (select auth.uid()));
create policy sync_conflicts_insert_own on public.sync_conflicts
  for insert to authenticated with check (user_id = (select auth.uid()));

-- 通知
create policy notification_preferences_all_own on public.notification_preferences
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy push_subscriptions_all_own on public.push_subscriptions
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy notification_jobs_select_own on public.notification_jobs
  for select to authenticated using (user_id = (select auth.uid()));

create policy notification_deliveries_select_own on public.notification_deliveries
  for select to authenticated using (
    exists (
      select 1 from public.notification_jobs j
      where j.id = notification_deliveries.job_id
        and j.user_id = (select auth.uid())
    )
  );

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete_own on public.notifications
  for delete to authenticated using (user_id = (select auth.uid()));

-- audit.events 不建任何策略：客户端完全不可见
