-- TAPIN 0106 · 站内通知生成
-- 1) 新账号欢迎通知
-- 2) 新成员加入房间时通知房主
-- 3) 每日复习提醒 / 每周学习摘要（pg_cron 每分钟检查本地时间）

create extension if not exists pg_cron;

-- ---------- 注册欢迎通知 ----------
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
  if v_name is null and new.email is not null then
    v_name := nullif(split_part(new.email, '@', 1), '');
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(v_name, '学习者'), 60))
  on conflict (id) do nothing;

  insert into public.notification_preferences (user_id, timezone)
  values (new.id, 'Asia/Shanghai')
  on conflict (user_id) do nothing;

  insert into public.notifications (user_id, kind, title, body, link)
  values (
    new.id,
    'system',
    '欢迎来到 TAPIN',
    '从 200 词的 N5–N4 核心词库开始，建立每天十分钟的学习节奏。先去辞书挑第一个词吧。',
    '/dictionary'
  );

  insert into audit.events (actor_id, action, entity, entity_id)
  values (new.id, 'account.created', 'auth.users', new.id::text);

  return new;
end;
$$;

-- ---------- 房间新成员通知 ----------
create or replace function app.notify_room_join()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.rooms;
  v_name text;
begin
  select * into v_room from public.rooms where id = new.room_id;
  if v_room.id is null or v_room.owner_id = new.user_id then
    return new;
  end if;

  select display_name into v_name from public.profiles where id = new.user_id;

  insert into public.notifications (user_id, kind, title, body, link)
  values (
    v_room.owner_id,
    'community',
    '新成员加入「' || v_room.name || '」',
    coalesce(v_name, '一位学习者') || ' 加入了你的房间。',
    '/community/' || v_room.id
  );

  return new;
end;
$$;

drop trigger if exists on_room_member_created on public.room_members;
create trigger on_room_member_created
  after insert on public.room_members
  for each row execute function app.notify_room_join();

-- ---------- 定时提醒 ----------
create or replace function app.generate_scheduled_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pref record;
  v_local timestamp;
  v_hour integer;
  v_dnd boolean;
  v_due integer;
  v_new integer;
  v_reviewed integer;
  v_correct integer;
  v_wrong integer;
  v_rate integer;
  v_count integer := 0;
begin
  for v_pref in
    select p.user_id, p.daily_reminder, p.daily_reminder_at, p.weekly_summary,
           p.weekly_day, p.weekly_hour, p.dnd_start, p.dnd_end, p.timezone
      from public.notification_preferences p
  loop
    v_local := now() at time zone v_pref.timezone;
    v_hour := extract(hour from v_local)::integer;

    if v_pref.dnd_start < v_pref.dnd_end then
      v_dnd := v_hour >= v_pref.dnd_start and v_hour < v_pref.dnd_end;
    else
      v_dnd := v_hour >= v_pref.dnd_start or v_hour < v_pref.dnd_end;
    end if;

    if v_dnd then
      continue;
    end if;

    -- 每日提醒：本地时间匹配，且今天还没有发过
    if v_pref.daily_reminder
       and to_char(v_local, 'HH24:MI') = to_char(v_pref.daily_reminder_at, 'HH24:MI')
       and not exists (
         select 1 from public.notifications n
          where n.user_id = v_pref.user_id
            and n.kind = 'study.daily'
            and n.created_at >= (date_trunc('day', v_local) at time zone v_pref.timezone)
       )
    then
      select count(*) into v_due
        from public.review_items r
       where r.user_id = v_pref.user_id
         and r.state <> 'suspended'
         and r.due_at <= now();

      if v_due > 0 then
        insert into public.notifications (user_id, kind, title, body, link)
        values (
          v_pref.user_id,
          'study.daily',
          '今天有 ' || v_due || ' 张卡片待复习',
          '用十分钟完成到期复习，保持连续学习。',
          '/study'
        );
        v_count := v_count + 1;
      end if;
    end if;

    -- 每周摘要：本地星期与小时匹配，且本周还没有发过
    if v_pref.weekly_summary
       and extract(dow from v_local)::integer = v_pref.weekly_day
       and v_hour = v_pref.weekly_hour
       and extract(minute from v_local)::integer = 0
       and not exists (
         select 1 from public.notifications n
          where n.user_id = v_pref.user_id
            and n.kind = 'study.weekly'
            and n.created_at >= (date_trunc('day', v_local) at time zone v_pref.timezone) - interval '6 days'
       )
    then
      select coalesce(sum(d.new_learned), 0),
             coalesce(sum(d.reviewed), 0),
             coalesce(sum(d.correct), 0),
             coalesce(sum(d.wrong), 0)
        into v_new, v_reviewed, v_correct, v_wrong
        from public.daily_stats d
       where d.user_id = v_pref.user_id
         and d.stat_date >= v_local::date - 6;

      if v_new + v_reviewed > 0 then
        v_rate := case when v_correct + v_wrong > 0
                       then round(v_correct * 100.0 / (v_correct + v_wrong))
                       else 0 end;

        insert into public.notifications (user_id, kind, title, body, link)
        values (
          v_pref.user_id,
          'study.weekly',
          '本周学习摘要',
          '新学 ' || v_new || ' 张 · 复习 ' || v_reviewed || ' 张 · 正确率 ' || v_rate || '%。',
          '/stats'
        );
        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  return v_count;
end;
$$;

revoke all on function app.generate_scheduled_notifications() from public;

do $$
begin
  perform cron.unschedule('tapin-scheduled-notifications');
exception
  when others then null;
end
$$;

select cron.schedule(
  'tapin-scheduled-notifications',
  '* * * * *',
  $cron$select app.generate_scheduled_notifications();$cron$
);
