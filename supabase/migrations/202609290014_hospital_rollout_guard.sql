-- Extend the existing operator-only maintenance gate to voice and hospital rollout checks.
begin;
create table deployment_private.hospital_rollout (
 singleton boolean primary key default true check(singleton),
 allowed_users uuid[] not null default '{}',
 checkpoint jsonb,
 started_at timestamptz,
 finished_at timestamptz
);
insert into deployment_private.hospital_rollout(singleton) values(true);
revoke all on deployment_private.hospital_rollout from public,anon,authenticated,service_role;
create or replace function deployment_private.block_during_rollout() returns trigger
language plpgsql security definer set search_path='' as $$
declare state deployment_private.voice_rollout%rowtype; allowed uuid[];
begin
 if session_user <> 'authenticator' then return null; end if;
 select * into state from deployment_private.voice_rollout where singleton;
 select allowed_users into allowed from deployment_private.hospital_rollout where singleton;
 if state.maintenance and not coalesce((state.allow_demo and (
  auth.uid()=state.demo_id or auth.uid()=any(allowed) or
  (auth.role()='service_role' and tg_table_name='consultations')
 )),false) then raise exception 'Maintenance in progress' using errcode='55000'; end if;
 return null;
end $$;
-- Tables added after the original voice deployment gate also need protection.
do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='public' loop
  if not exists(select 1 from pg_trigger where tgrelid=format('public.%I',t.tablename)::regclass and tgname='voice_rollout_guard') then
   execute format('create trigger voice_rollout_guard before insert or update or delete or truncate on public.%I for each statement execute function deployment_private.block_during_rollout()',t.tablename);
  end if;
 end loop;
end $$;
commit;
