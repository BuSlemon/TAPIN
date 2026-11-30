-- TAPIN 0101 · 审计触发器账号删除保护
-- 背景：通过管理 API / 控制台直接删除 auth.users 时，级联删除的领域行会触发
-- app.log_change() 写入 change_log；此时用户主体可能已被删除，导致外键失败。
-- 产品内的 delete_my_account() 已通过 tapin.skip_log 规避，这里补齐管理侧路径。

create or replace function app.log_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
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

  -- 账号删除中的级联清理：主体已不存在则不再写入审计
  if not exists (select 1 from auth.users where id = v_user) then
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
$function$;
