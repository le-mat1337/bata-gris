-- Operator-only deployment checkpoint. Not exposed through the Data API.
create schema deployment_private;
revoke all on schema deployment_private from public, anon, authenticated, service_role;
create table deployment_private.voice_rollout (
 singleton boolean primary key default true check(singleton),
 maintenance boolean not null default false,
 allow_demo boolean not null default false,
 demo_id uuid,
 checkpoint jsonb,
 reset_at timestamptz,
 seed_at timestamptz,
 finished_at timestamptz
);
insert into deployment_private.voice_rollout(singleton) values(true);
revoke all on all tables in schema deployment_private from public, anon, authenticated, service_role;
create function deployment_private.block_during_rollout() returns trigger
language plpgsql security definer set search_path='' as $$
declare state deployment_private.voice_rollout%rowtype;
begin
 if session_user <> 'authenticator' then return null; end if;
 select * into state from deployment_private.voice_rollout where singleton;
 if state.maintenance and not coalesce((
  state.allow_demo and (coalesce(auth.uid()=state.demo_id,false) or
   (auth.role()='service_role' and tg_table_name='consultations'))
 ),false) then raise exception 'Maintenance in progress' using errcode='55000'; end if;
 return null;
end $$;
revoke all on function deployment_private.block_during_rollout() from public,anon,authenticated,service_role;
do $$ declare t record; begin
 for t in select tablename from pg_tables where schemaname='public' loop
  execute format('create trigger voice_rollout_guard before insert or update or delete or truncate on public.%I for each statement execute function deployment_private.block_during_rollout()',t.tablename);
 end loop;
end $$;
