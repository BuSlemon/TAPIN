-- TAPIN 0001 · 扩展与 schema 基线
-- 目标：建立 app / audit 内部 schema，收紧默认权限，保证后续对象默认拒绝。

create schema if not exists app;
create schema if not exists audit;

comment on schema app is 'TAPIN 内部函数与视图，不暴露给 PostgREST';
comment on schema audit is 'TAPIN 安全审计，不暴露给 PostgREST';

-- 内部 schema 不对客户端开放
revoke all on schema app from public;
revoke all on schema audit from public;
revoke all on schema app from anon;
revoke all on schema audit from anon;
revoke all on schema app from authenticated;
revoke all on schema audit from authenticated;

grant usage on schema app to service_role;

-- public 默认拒绝：新表不自动授予 anon
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on functions from anon;

-- 搜索路径工具函数：统一 updated_at
create or replace function app.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- 同步表版本戳：version 自增 + server_updated_at
create or replace function app.stamp_version()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.version := coalesce(old.version, 1) + 1;
    new.server_updated_at := now();
  else
    new.version := 1;
    new.server_updated_at := now();
  end if;
  return new;
end;
$$;
