-- TAPIN 0102 · 领域模块函数

-- 创建房间
create or replace function public.create_room(
  p_name text,
  p_topic text default '',
  p_visibility text default 'public'
)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_room public.rooms;
  v_slug text;
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '28000';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception '房间名称需为 1–60 个字符' using errcode = '22023';
  end if;
  if p_visibility not in ('public', 'private') then
    raise exception '房间可见性不合法' using errcode = '22023';
  end if;

  v_slug := 'room-' || encode(extensions.gen_random_bytes(6), 'hex');

  insert into public.rooms (slug, name, topic, visibility, owner_id)
  values (v_slug, btrim(p_name), coalesce(p_topic, ''), p_visibility, v_uid)
  returning * into v_room;

  insert into public.room_members (room_id, user_id, role)
  values (v_room.id, v_uid, 'owner')
  on conflict do nothing;

  select * into v_room from public.rooms where id = v_room.id;
  return v_room;
end;
$$;

-- 加入房间
create or replace function public.join_room(p_room_id uuid)
returns public.rooms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_room public.rooms;
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '28000';
  end if;

  select * into v_room from public.rooms where id = p_room_id;
  if not found then
    raise exception '房间不存在' using errcode = 'P0002';
  end if;
  if v_room.visibility = 'private' and v_room.owner_id <> v_uid then
    raise exception '私有房间不可直接加入' using errcode = '42501';
  end if;

  insert into public.room_members (room_id, user_id, role)
  values (p_room_id, v_uid, 'member')
  on conflict (room_id, user_id) do nothing;

  select * into v_room from public.rooms where id = p_room_id;
  return v_room;
end;
$$;

-- 退出房间（房主自动转让；最后一人退出则删除房间）
create or replace function public.leave_room(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner uuid;
  v_next uuid;
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '28000';
  end if;

  select owner_id into v_owner from public.rooms where id = p_room_id;
  if v_owner is null then
    return;
  end if;

  if v_owner = v_uid then
    select user_id into v_next
    from public.room_members
    where room_id = p_room_id and user_id <> v_uid
    order by joined_at
    limit 1;

    if v_next is null then
      delete from public.rooms where id = p_room_id;
      return;
    end if;

    update public.rooms set owner_id = v_next where id = p_room_id;
    update public.room_members set role = 'owner' where room_id = p_room_id and user_id = v_next;
  end if;

  delete from public.room_members where room_id = p_room_id and user_id = v_uid;
end;
$$;

-- 发送消息
create or replace function public.send_room_message(p_room_id uuid, p_body jsonb)
returns public.room_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_text text;
  v_row public.room_messages;
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.room_members m where m.room_id = p_room_id and m.user_id = v_uid
  ) then
    raise exception '请先加入房间' using errcode = '42501';
  end if;

  v_text := btrim(coalesce(p_body ->> 'text', ''));
  if char_length(v_text) not between 1 and 4000 then
    raise exception '消息长度需为 1–4000 个字符' using errcode = '22023';
  end if;

  insert into public.room_messages (room_id, user_id, kind, body)
  values (p_room_id, v_uid, 'text', jsonb_build_object('text', v_text))
  returning * into v_row;

  insert into public.room_read_state (room_id, user_id, last_read_seq)
  values (p_room_id, v_uid, v_row.seq)
  on conflict (room_id, user_id)
  do update set last_read_seq = greatest(public.room_read_state.last_read_seq, excluded.last_read_seq),
                updated_at = now();

  return v_row;
end;
$$;

-- 标记已读
create or replace function public.mark_room_read(p_room_id uuid)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_seq bigint;
begin
  select coalesce(max(seq), 0) into v_seq from public.room_messages where room_id = p_room_id;

  insert into public.room_read_state (room_id, user_id, last_read_seq)
  values (p_room_id, (select auth.uid()), v_seq)
  on conflict (room_id, user_id)
  do update set last_read_seq = greatest(public.room_read_state.last_read_seq, excluded.last_read_seq),
                updated_at = now();

  return v_seq;
end;
$$;

-- 结束学习会话并写入每日统计
create or replace function public.finish_study_session(
  p_session_id uuid,
  p_duration_ms bigint default null
)
returns public.study_sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.study_sessions;
  v_tz text;
  v_date date;
  v_new integer := 0;
  v_review integer := 0;
  v_correct integer := 0;
  v_wrong integer := 0;
  v_prev_streak integer := 0;
  v_duration bigint;
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '28000';
  end if;

  select * into v_session from public.study_sessions
  where id = p_session_id and user_id = v_uid;

  if not found then
    raise exception '会话不存在' using errcode = 'P0002';
  end if;
  if v_session.status <> 'active' then
    return v_session;
  end if;

  select coalesce(
           (select p.timezone from public.profiles p where p.id = v_uid),
           'Asia/Shanghai'
         ) into v_tz;

  v_date := (now() at time zone v_tz)::date;

  select count(*) filter (where mode = 'new'),
         count(*) filter (where mode = 'review'),
         count(*) filter (where correct),
         count(*) filter (where not correct)
    into v_new, v_review, v_correct, v_wrong
  from public.study_answers
  where session_id = p_session_id;

  v_duration := coalesce(
    p_duration_ms,
    (extract(epoch from (now() - v_session.started_at)) * 1000)::bigint
  );

  update public.study_sessions
     set status = 'completed',
         ended_at = now(),
         new_count = v_new,
         review_count = v_review,
         correct_count = v_correct,
         wrong_count = v_wrong,
         duration_ms = greatest(v_duration, 0)
   where id = p_session_id
  returning * into v_session;

  select coalesce(streak, 0) into v_prev_streak
  from public.daily_stats
  where user_id = v_uid and stat_date = v_date - 1;

  insert into public.daily_stats (
    user_id, stat_date, timezone, new_learned, reviewed, correct, wrong, study_ms, streak
  )
  values (
    v_uid, v_date, v_tz, v_new, v_review, v_correct, v_wrong,
    greatest(v_duration, 0), coalesce(v_prev_streak, 0) + 1
  )
  on conflict (user_id, stat_date) do update
    set new_learned = public.daily_stats.new_learned + excluded.new_learned,
        reviewed = public.daily_stats.reviewed + excluded.reviewed,
        correct = public.daily_stats.correct + excluded.correct,
        wrong = public.daily_stats.wrong + excluded.wrong,
        study_ms = public.daily_stats.study_ms + excluded.study_ms,
        timezone = excluded.timezone,
        streak = greatest(public.daily_stats.streak, excluded.streak),
        updated_at = now();

  return v_session;
end;
$$;
