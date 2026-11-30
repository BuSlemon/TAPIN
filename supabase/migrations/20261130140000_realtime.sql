-- TAPIN 0006 · Realtime 发布（仅聊天室消息）
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.room_messages;
    exception
      when duplicate_object then null;
    end;
  end if;
end
$$;

alter table public.room_messages replica identity full;
