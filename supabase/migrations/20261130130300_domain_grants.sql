-- TAPIN 0103 · 领域模块授权

revoke all on all functions in schema public from public, anon;

grant select on
  public.content_datasets,
  public.content_versions,
  public.daily_stats,
  public.ai_usage_daily
to authenticated;

grant select, insert, update, delete on
  public.study_plans,
  public.study_plan_days,
  public.review_items,
  public.study_sessions,
  public.notes,
  public.note_links,
  public.custom_entries,
  public.hidden_entries,
  public.ai_threads,
  public.rooms,
  public.room_read_state
to authenticated;

grant select, insert on public.study_answers, public.ai_messages, public.room_members to authenticated;
grant select, insert, update on public.ai_runs to authenticated;
grant select, insert, delete on public.room_messages to authenticated;
grant delete on public.room_members to authenticated;

grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.create_room(text, text, text) to authenticated;
grant execute on function public.join_room(uuid) to authenticated;
grant execute on function public.leave_room(uuid) to authenticated;
grant execute on function public.send_room_message(uuid, jsonb) to authenticated;
grant execute on function public.mark_room_read(uuid) to authenticated;
grant execute on function public.finish_study_session(uuid, bigint) to authenticated;

-- 客户端不可直接写入：change_log / 通知队列 / 审计
revoke all on public.change_log, public.notification_jobs, public.notification_deliveries from authenticated;
grant select on public.change_log, public.notification_jobs, public.notification_deliveries to authenticated;
