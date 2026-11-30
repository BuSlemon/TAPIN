-- TAPIN 0005 · 平台内核授权（最小权限）

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke all on all functions in schema public from public;
revoke all on all functions in schema public from anon;

grant select, insert, update, delete on
  public.profiles,
  public.user_devices,
  public.sync_conflicts,
  public.notification_preferences,
  public.push_subscriptions,
  public.notifications
to authenticated;

grant select on
  public.change_log,
  public.notification_jobs,
  public.notification_deliveries
to authenticated;

grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.sync_pull(bigint, integer) to authenticated;
grant execute on function public.record_device(text, text, text) to authenticated;
grant execute on function public.mark_notifications_read() to authenticated;
grant execute on function public.delete_my_account() to authenticated;

-- audit 完全不对客户端开放
revoke all on all tables in schema audit from anon, authenticated;
revoke all on all sequences in schema audit from anon, authenticated;
