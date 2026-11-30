-- TAPIN 0007 · 修复注销账号时的变更日志外键冲突
-- 注销过程中级联删除业务行会触发 log_change，向正在删除的用户写 change_log。
-- 通过事务级开关在注销期间跳过变更日志。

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
  if coalesce(current_setting('tapin.skip_log', true), '') = 'on' then
    return coalesce(new, old);
  end if;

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

  perform set_config('tapin.skip_log', 'on', true);

  insert into audit.events (actor_id, action, entity, entity_id, meta)
  values (v_uid, 'account.deleted', 'auth.users', v_uid::text, jsonb_build_object('at', now()));

  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
