-- Include newly created hospital/scheduling tables in the operator maintenance gate.
begin;
do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='public' loop
  if not exists(select 1 from pg_trigger where tgrelid=format('public.%I',t.tablename)::regclass and tgname='voice_rollout_guard') then
   execute format('create trigger voice_rollout_guard before insert or update or delete or truncate on public.%I for each statement execute function deployment_private.block_during_rollout()',t.tablename);
  end if;
 end loop;
end $$;
commit;
