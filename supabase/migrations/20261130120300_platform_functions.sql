-- TAPIN 0004 · 平台内核函数与触发器

-- 注册：自动建档案与通知偏好（含匿名访客）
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

  insert into audit.events (actor_id, action, entity, entity_id)
  values (new.id, 'account.created', 'auth.users', new.id::text);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- 通用变更日志
create or replace function app.log_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_user uuid;
  v_entity text := tg_table_name;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;

  v_user := (v_row ->> 'user_id')::uuid;
  if v_user is null then
    return coalesce(new, old);
  end if;

  insert into public.change_log (user_id, entity, record_id, op, version, payload)
  values (
    v_user,
    v_entity,
    v_row ->> 'id',
    lower(tg_op),
    coalesce((v_row ->> 'version')::bigint, 1),
    v_row
  );

  return coalesce(new, old);
end;
$$;

-- 客户端增量拉取
create or replace function public.sync_pull(p_since bigint default 0, p_limit integer default 200)
returns setof public.change_log
language sql
security invoker
set search_path = ''
as $$
  select *
  from public.change_log
  where user_id = (select auth.uid())
    and seq > p_since
  order by seq
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
$$;

-- 设备注册 / 心跳
create or replace function public.record_device(
  p_device_id text,
  p_platform text default 'web',
  p_app_version text default null
)
returns public.user_devices
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_row public.user_devices;
begin
  if (select auth.uid()) is null then
    raise exception '未登录' using errcode = '28000';
  end if;
  if p_platform not in ('web', 'android') then
    raise exception '不支持的平台' using errcode = '22023';
  end if;

  insert into public.user_devices (user_id, device_id, platform, app_version, last_seen_at)
  values ((select auth.uid()), p_device_id, p_platform, p_app_version, now())
  on conflict (user_id, device_id)
  do update set platform = excluded.platform,
                app_version = coalesce(excluded.app_version, public.user_devices.app_version),
                last_seen_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

-- 一键已读
create or replace function public.mark_notifications_read()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.notifications
     set read_at = now()
   where user_id = (select auth.uid())
     and read_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 注销账号：删除 auth.users，级联清理全部业务数据
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception '未登录' using errcode = '28000';
  end if;

  insert into audit.events (actor_id, action, entity, entity_id, meta)
  values (v_uid, 'account.deleted', 'auth.users', v_uid::text, jsonb_build_object('at', now()));

  delete from auth.users where id = v_uid;
end;
$$;
