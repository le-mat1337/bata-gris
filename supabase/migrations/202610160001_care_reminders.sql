-- CU-06. Additive. No clinical/voice policies or historical contracts are changed.
begin;
create table public.care_reminder_accounts(
 actor_id uuid primary key references auth.users, enabled boolean not null default false,
 version int not null default 0, since timestamptz not null default now()
);
create table public.care_reminder_patients(
 actor_id uuid not null references auth.users, circle_id uuid not null references public.care_circles,
 membership_id uuid not null references public.care_memberships, enabled boolean not null default false,
 version int not null default 0, since timestamptz not null default now(), primary key(actor_id,circle_id)
);
create table public.care_reminder_devices(
 id uuid primary key default gen_random_uuid(), actor_id uuid not null references auth.users,
 binding_hash text not null, endpoint_hash text not null, endpoint text, p256dh text, auth_key text,
 public_key text not null, name text not null, enabled boolean not null, version int not null default 1,
 since timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(actor_id,binding_hash)
);
create unique index care_reminder_endpoint_active on public.care_reminder_devices(endpoint_hash) where enabled;
create unique index care_reminder_browser_active on public.care_reminder_devices(binding_hash) where enabled;
create table public.care_reminder_preferences(
 id uuid primary key default gen_random_uuid(), actor_id uuid not null references auth.users,
 circle_id uuid not null references public.care_circles, membership_id uuid not null references public.care_memberships,
 schedule_id uuid not null references public.care_schedules, version int not null,
 enabled boolean not null, times jsonb not null, devices uuid[] not null,
 since timestamptz not null default now(), generated_at timestamptz,
 unique(actor_id,membership_id,schedule_id)
);
create index care_reminder_generation on public.care_reminder_preferences(generated_at nulls first) where enabled;
create table public.care_reminder_revisions(
 preference_id uuid not null references public.care_reminder_preferences, version int not null,
 choice jsonb not null, at timestamptz not null default now(), primary key(preference_id,version)
);
create table public.care_reminder_operations(
 actor_id uuid not null references auth.users, operation_id uuid not null, request_hash text not null,
 receipt jsonb not null, at timestamptz not null default now(), primary key(actor_id,operation_id)
);
create table public.care_reminder_jobs(
 id uuid primary key default gen_random_uuid(), preference_id uuid not null references public.care_reminder_preferences,
 preference_version int not null, actor_id uuid not null references auth.users,
 circle_id uuid not null references public.care_circles, membership_id uuid not null references public.care_memberships,
 instruction_id uuid not null, source_version int not null, schedule_id uuid not null references public.care_schedules,
 occasion_key text not null, day date not null, device_id uuid not null references public.care_reminder_devices,
 due_at timestamptz not null, expires_at timestamptz not null,
 state text not null check(state in ('scheduled','processing','accepted','temporary_failure','permanent_failure','uncertain','cancelled','expired')),
 reason text, attempts int not null default 0, next_attempt timestamptz not null,
 lease uuid, lease_until timestamptz, authorized_at timestamptz, accepted_at timestamptz, opened_at timestamptz,
 updated_at timestamptz not null default now(),
 unique(schedule_id,occasion_key,actor_id,device_id),
 foreign key(instruction_id,source_version) references public.care_instruction_revisions(instruction_id,version)
);
create index care_reminder_due on public.care_reminder_jobs(next_attempt,due_at) where state in ('scheduled','temporary_failure');
create index care_reminder_own on public.care_reminder_jobs(actor_id,circle_id,due_at,id);
create table public.care_reminder_attempts(
 job_id uuid not null references public.care_reminder_jobs on delete cascade, number int not null,
 lease uuid not null unique, authorized_at timestamptz not null, finished_at timestamptz,
 result text, primary key(job_id,number)
);
create table public.care_reminder_events(
 id bigint generated always as identity primary key, job_id uuid not null references public.care_reminder_jobs on delete cascade,
 state text not null, reason text, at timestamptz not null default now()
);
create table public.care_reminder_config(
 singleton boolean primary key default true check(singleton), enabled boolean not null default false,
 url text, secret text, public_key text, last_tick timestamptz, last_worker timestamptz
);
insert into public.care_reminder_config(singleton) values(true);
do $$ declare t text; begin
 foreach t in array array['accounts','patients','devices','preferences','revisions','operations','jobs','attempts','events','config'] loop
  execute format('alter table public.care_reminder_%I enable row level security',t);
  execute format('revoke all on public.care_reminder_%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
revoke all on sequence public.care_reminder_events_id_seq from public,anon,authenticated,service_role;

create function public.care_reminder_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' or (old.state,old.reason,old.preference_version,old.due_at) is distinct from (new.state,new.reason,new.preference_version,new.due_at) then
  insert into public.care_reminder_events(job_id,state,reason) values(new.id,new.state,new.reason);
 end if;
 return new;
end $$;
create trigger care_reminder_event after insert or update on public.care_reminder_jobs for each row execute function public.care_reminder_event();
create function public.care_reminder_revision() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' or old.version<>new.version then
  insert into public.care_reminder_revisions values(new.id,new.version,jsonb_build_object('enabled',new.enabled,'times',new.times,'devices',new.devices,'since',new.since),now());
 end if;
 return new;
end $$;
create trigger care_reminder_revision after insert or update on public.care_reminder_preferences for each row execute function public.care_reminder_revision();

-- Same allowlist as the server. No user-supplied redirect, IP, port or query.
create function public.care_reminder_endpoint(e text) returns boolean language sql immutable set search_path='' as $$
 select length(e)<=2048 and (e ~ '^https://fcm\.googleapis\.com/(fcm/send|wp)/[A-Za-z0-9_:-]+$'
 or e ~ '^https://updates\.push\.services\.mozilla\.com/wpush/v[12]/[A-Za-z0-9_=-]+$'
 or e ~ '^https://([a-z0-9-]+\.)*push\.apple\.com/[A-Za-z0-9_/-]+$');
$$;

-- Server-only browser binding. Cookie proof is never accepted from an API body.
create function public.care_reminder_device(p_actor uuid,p_binding text,p_command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d public.care_reminder_devices; rh text; prior public.care_reminder_operations; op uuid; ep text; eh text; result jsonb; pk text;
begin
 if p_binding is null or p_binding !~ '^[a-f0-9]{64}$' then return '{"status":400}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_binding,606));
 if p_command->>'action' in ('logout','switch') then
  update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=now()
   where binding_hash=p_binding and enabled and (p_command->>'action'='logout' or actor_id is distinct from p_actor);
  return '{"status":200}';
 end if;
 if not public.care_account_enabled(p_actor) or not exists(select 1 from public.care_profiles where user_id=p_actor) then return '{"status":404}'; end if;
 if p_command->>'action'='inspect' then
  select * into d from public.care_reminder_devices where binding_hash=p_binding and actor_id=p_actor and enabled;
  return jsonb_build_object('status',200,'deviceId',d.id);
 end if;
 if not public.care_instruction_valid('reminder_register',p_command) then return '{"status":400}'; end if;
 select public_key into pk from public.care_reminder_config where enabled and last_tick>now()-interval '3 minutes' and last_worker>now()-interval '3 minutes';
 if pk is null then return '{"status":503,"code":"dispatch_disabled"}'; end if;
 ep:=p_command->'subscription'->>'endpoint'; eh:=encode(extensions.digest(ep,'sha256'),'hex');
 if not public.care_reminder_endpoint(ep) or (p_command->'subscription'->>'expirationTime' is not null and (p_command->'subscription'->>'expirationTime')::numeric<=extract(epoch from now())*1000) then return '{"status":400}'; end if;
 op:=(p_command->>'operationId')::uuid; rh:=encode(extensions.digest(p_binding||p_command::text,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,606));
 select * into prior from public.care_reminder_operations where actor_id=p_actor and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 -- Endpoint reuse requires the original browser proof, even if its old account logged out.
 perform pg_advisory_xact_lock(hashtextextended(eh,606));
 if exists(select 1 from public.care_reminder_devices where endpoint_hash=eh and binding_hash<>p_binding) then return '{"status":409,"code":"subscription_conflict"}'; end if;
 select * into d from public.care_reminder_devices where binding_hash=p_binding and actor_id=p_actor for update;
 if (d.id is null or not d.enabled) and (select count(*) from public.care_reminder_devices where actor_id=p_actor and enabled)>=5 then return '{"status":429,"code":"device_limit"}'; end if;
 update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=now()
  where binding_hash=p_binding and enabled and actor_id<>p_actor;
 insert into public.care_reminder_devices(actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled)
 values(p_actor,p_binding,eh,ep,p_command->'subscription'->'keys'->>'p256dh',p_command->'subscription'->'keys'->>'auth',pk,btrim(p_command->>'name'),true)
 on conflict(actor_id,binding_hash) do update set endpoint_hash=excluded.endpoint_hash,endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth_key=excluded.auth_key,
  public_key=excluded.public_key,name=excluded.name,enabled=true,version=care_reminder_devices.version+1,
  since=case when care_reminder_devices.enabled and care_reminder_devices.endpoint_hash=excluded.endpoint_hash then care_reminder_devices.since else now() end,updated_at=now()
 returning * into d;
 result:=jsonb_build_object('status',200,'deviceId',d.id,'version',d.version,'replayed',false);
 insert into public.care_reminder_operations values(p_actor,op,rh,result,now());
 return result;
end $$;

create function public.care_reminder_times_valid(s public.care_schedules,t jsonb) returns boolean language sql immutable set search_path='' as $$
 select s.config->>'mode'<>'conditional' and jsonb_typeof(t)='array' and jsonb_array_length(t)=jsonb_array_length(s.config->'slots')
 and not exists(select 1 from jsonb_array_elements(s.config->'slots') with ordinality x(v,n)
 where case when v->>'time' is null then coalesce(t->>(n::int-1),'') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' else t->>(n::int-1) is not null end);
$$;
-- Resolve reminder times with the CU-03 generator, never another DST/recurrence implementation.
create function public.care_reminder_occasions(s public.care_schedules,t jsonb,lo date,hi date)
returns table(occasion jsonb,due_at timestamptz,anomaly boolean) language plpgsql stable security definer set search_path='' as $$
declare o jsonb; c jsonb; g record; idx int;
begin
 for o in select value from jsonb_array_elements(public.care_follow_occasions(s,lo,hi)) loop
  occasion:=o; due_at:=(o->>'at')::timestamptz; anomaly:=(o->>'anomaly')::boolean;
  if due_at is null and not anomaly and s.config->>'mode' not in ('conditional','interval') then
   idx:=split_part(o->>'key',':',2)::int;
   c:=jsonb_build_object('zone',s.config->>'zone','start',o->>'date','end',o->>'date','mode','once',
    'slots',jsonb_build_array(jsonb_build_object('label','Aviso personal','time',t->>(idx-1))),'weekdays','[]'::jsonb,'hours',null,'anchor',null);
   select * into g from public.care_generate(c,(o->>'date')::date,(o->>'date')::date);
   due_at:=g.at; anomaly:=g.anomaly;
  end if;
  return next;
 end loop;
end $$;

create function public.care_reminder_preview(p_circle uuid,p_selection jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.care_schedules; d date;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('reminder_selection',p_selection) then return '{"status":400}'; end if;
 select * into s from public.care_schedules where id=(p_selection->>'scheduleId')::uuid and circle_id=p_circle;
 if not found then return '{"status":404}'; end if;
 if not public.care_reminder_times_valid(s,p_selection->'times') then return '{"status":400,"code":"missing_time"}'; end if;
 if exists(select 1 from jsonb_array_elements_text(p_selection->'devices') x where not exists(select 1 from public.care_reminder_devices where id=x::uuid and actor_id=auth.uid() and enabled)) then return '{"status":404}'; end if;
 d:=(now() at time zone (s.config->>'zone'))::date;
 return jsonb_build_object('status',200,'now',now(),'items',coalesce((select jsonb_agg(jsonb_build_object('key',occasion->>'key','date',occasion->>'date','label',occasion->>'label','at',due_at,
 'reason',case when anomaly then 'calendar_anomaly' when (occasion->>'cancelled')::boolean then 'occasion_cancelled'
 when occasion->'history'->0->>'outcome' is not null then 'result_recorded' when due_at<now() then 'before_activation' else null end) order by due_at nulls last,occasion->>'key')
 from public.care_reminder_occasions(s,p_selection->'times',d,d+6)),'[]'::jsonb));
end $$;

create function public.care_reminder_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mid uuid; op uuid; rh text; prior public.care_reminder_operations; a text; sel jsonb; s public.care_schedules;
 p public.care_reminder_preferences; ver int; r jsonb; devs uuid[]; en boolean;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('reminder_command',p_command) then return '{"status":400}'; end if;
 perform 1 from public.care_circles where id=p_circle for update;
 perform 1 from public.hospitals where id=(select hospital_id from public.care_circles where id=p_circle) for share;
 perform 1 from auth.users where id=uid for share;
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,606));
 op:=(p_command->>'operationId')::uuid; rh:=encode(extensions.digest(p_circle::text||p_command::text,'sha256'),'hex');
 select * into prior from public.care_reminder_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 select id into mid from public.care_memberships where circle_id=p_circle and user_id=uid and revoked_at is null;
 a:=p_command->>'action'; en:=(p_command->>'enabled')::boolean;
 insert into public.care_reminder_accounts(actor_id) values(uid) on conflict do nothing;
 perform 1 from public.care_reminder_accounts where actor_id=uid for update;
 if a='account' then
  select version into ver from public.care_reminder_accounts where actor_id=uid;
  if ver<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  update public.care_reminder_accounts set enabled=en,version=version+1,since=now() where actor_id=uid;
 elsif a='patient' then
  select version into ver from public.care_reminder_patients where actor_id=uid and circle_id=p_circle for update;
  if coalesce(ver,0)<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  insert into public.care_reminder_patients values(uid,p_circle,mid,en,1,now()) on conflict(actor_id,circle_id) do update
   set membership_id=mid,enabled=en,version=care_reminder_patients.version+1,since=now();
 elsif a='remove_device' then
  select version into ver from public.care_reminder_devices where id=(p_command->>'deviceId')::uuid and actor_id=uid for update;
  if ver is null then return '{"status":404}'; end if;
  if ver<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=now() where id=(p_command->>'deviceId')::uuid;
 else
  sel:=p_command->'selection';
  select * into s from public.care_schedules where id=(sel->>'scheduleId')::uuid and circle_id=p_circle;
  if not found then return '{"status":404}'; end if;
  select * into p from public.care_reminder_preferences where actor_id=uid and membership_id=mid and schedule_id=s.id for update;
  if coalesce(p.version,0)<>(p_command->>'expectedVersion')::int then return '{"status":409,"code":"version_conflict"}'; end if;
  en:=(sel->>'enabled')::boolean;
  if en and (not public.care_reminder_times_valid(s,sel->'times') or jsonb_array_length(sel->'devices')=0) then return '{"status":400,"code":"missing_time"}'; end if;
  if en and (exists(select 1 from public.care_schedule_closures where schedule_id=s.id and at<=now()) or
   (select r.snapshot->>'state' from public.care_instructions i join public.care_instruction_revisions r on r.instruction_id=i.id and r.version=i.version where i.id=s.instruction_id)<>'active') then return '{"status":409,"code":"instruction_closed"}'; end if;
  select coalesce(array_agg(value::uuid),'{}'::uuid[]) into devs from jsonb_array_elements_text(sel->'devices');
  if (select count(distinct x) from unnest(devs) x)<>cardinality(devs) then return '{"status":400}'; end if;
  if exists(select 1 from unnest(devs) x where not exists(select 1 from public.care_reminder_devices where id=x and actor_id=uid and (enabled or not en))) then return '{"status":404}'; end if;
  if en and (p.id is null or not p.enabled) and (select count(*) from public.care_reminder_preferences where actor_id=uid and enabled)>=200 then return '{"status":429,"code":"selection_limit"}'; end if;
  insert into public.care_reminder_preferences(actor_id,circle_id,membership_id,schedule_id,version,enabled,times,devices)
   values(uid,p_circle,mid,s.id,1,en,sel->'times',devs)
   on conflict(actor_id,membership_id,schedule_id) do update set version=care_reminder_preferences.version+1,enabled=en,times=excluded.times,devices=devs,since=now(),generated_at=null
   returning * into p;
  ver:=p.version-1;
 end if;
 r:=jsonb_build_object('status',200,'version',coalesce(ver,0)+1,'replayed',false);
 insert into public.care_reminder_operations values(uid,op,rh,r,now());
 return r;
end $$;

-- Private eligibility helper: accepts clock only for operator tests, no app grants.
create function public.care_reminder_reason(j public.care_reminder_jobs,n timestamptz) returns text language plpgsql stable security definer set search_path='' as $$
declare p public.care_reminder_preferences; s public.care_schedules; d public.care_reminder_devices; a public.care_reminder_accounts; cp public.care_reminder_patients; o jsonb;
begin
 if not public.care_assist_member(j.actor_id,j.circle_id,j.membership_id) then return 'access_revoked'; end if;
 select * into a from public.care_reminder_accounts where actor_id=j.actor_id;
 if not coalesce(a.enabled,false) then return 'account_paused'; end if;
 select * into cp from public.care_reminder_patients where actor_id=j.actor_id and circle_id=j.circle_id;
 if not coalesce(cp.enabled,false) or cp.membership_id<>j.membership_id then return 'patient_paused'; end if;
 select * into p from public.care_reminder_preferences where id=j.preference_id;
 if not p.enabled then return 'selection_disabled'; end if;
 if p.version<>j.preference_version then return 'preference_changed'; end if;
 select * into d from public.care_reminder_devices where id=j.device_id;
 if not d.enabled or d.actor_id<>j.actor_id or not j.device_id=any(p.devices) then return 'device_removed'; end if;
 if d.public_key is distinct from (select public_key from public.care_reminder_config) then return 'subscription_expired'; end if;
 if j.due_at<greatest(a.since,cp.since,p.since,d.since) then return 'before_activation'; end if;
 select * into s from public.care_schedules where id=j.schedule_id;
 if exists(select 1 from public.care_schedule_closures where schedule_id=s.id and at<=n) or
  (select r.snapshot->>'state' from public.care_instructions i join public.care_instruction_revisions r on r.instruction_id=i.id and r.version=i.version where i.id=s.instruction_id)<>'active'
 then return 'instruction_closed'; end if;
 select value into o from jsonb_array_elements(public.care_follow_occasions(s,j.day,j.day)) where value->>'key'=j.occasion_key;
 if o is null or (o->>'cancelled')::boolean then return 'occasion_cancelled'; end if;
 if o->'history'->0->>'outcome' in ('done','not_done') then return 'result_recorded'; end if;
 if j.expires_at<=n then return 'expired'; end if;
 return null;
end $$;

create function public.care_reminder_materialize(n timestamptz) returns int language plpgsql security definer set search_path='' as $$
declare p public.care_reminder_preferences; s public.care_schedules; d public.care_reminder_devices; o record; lo date; floor_at timestamptz; count_rows int:=0;
begin
 for p in select pr.* from public.care_reminder_preferences pr where pr.enabled and (pr.generated_at is null or pr.generated_at<n-interval '30 seconds')
  order by pr.generated_at nulls first,pr.id limit 50 for update skip locked loop
  update public.care_reminder_preferences set generated_at=n where id=p.id;
  if not public.care_assist_member(p.actor_id,p.circle_id,p.membership_id) then continue; end if;
  if not exists(select 1 from public.care_reminder_accounts where actor_id=p.actor_id and enabled) or
   not exists(select 1 from public.care_reminder_patients where actor_id=p.actor_id and circle_id=p.circle_id and membership_id=p.membership_id and enabled) then continue; end if;
  select * into s from public.care_schedules where id=p.schedule_id;
  if not public.care_reminder_times_valid(s,p.times) or exists(select 1 from public.care_schedule_closures where schedule_id=s.id and at<=n) then continue; end if;
  lo:=(n at time zone (s.config->>'zone'))::date;
  for d in select * from public.care_reminder_devices where id=any(p.devices) and actor_id=p.actor_id and enabled loop
   floor_at:=greatest(p.since,d.since,(select since from public.care_reminder_accounts where actor_id=p.actor_id),(select since from public.care_reminder_patients where actor_id=p.actor_id and circle_id=p.circle_id));
   for o in select * from public.care_reminder_occasions(s,p.times,lo-1,lo+6) loop
    if o.due_at is null or o.anomaly or o.due_at<floor_at or o.due_at+interval '15 minutes'<=n or (o.occasion->>'cancelled')::boolean or o.occasion->'history'->0->>'outcome' is not null then continue; end if;
    insert into public.care_reminder_jobs(preference_id,preference_version,actor_id,circle_id,membership_id,instruction_id,source_version,schedule_id,occasion_key,day,device_id,due_at,expires_at,state,next_attempt)
    values(p.id,p.version,p.actor_id,p.circle_id,p.membership_id,s.instruction_id,s.source_version,s.id,o.occasion->>'key',(o.occasion->>'date')::date,d.id,o.due_at,o.due_at+interval '15 minutes','scheduled',o.due_at)
    on conflict(schedule_id,occasion_key,actor_id,device_id) do update set preference_id=excluded.preference_id,preference_version=excluded.preference_version,
     membership_id=excluded.membership_id,due_at=excluded.due_at,expires_at=excluded.expires_at,next_attempt=excluded.due_at,state='scheduled',reason=null,updated_at=n
    where care_reminder_jobs.attempts=0 and care_reminder_jobs.authorized_at is null and excluded.due_at>n and
     (care_reminder_jobs.state in ('scheduled','temporary_failure') or (care_reminder_jobs.state='cancelled' and care_reminder_jobs.reason in ('preference_changed','result_recorded','account_paused','patient_paused','selection_disabled','device_removed','before_activation')))
     and care_reminder_jobs.membership_id=excluded.membership_id;
    count_rows:=count_rows+1;
   end loop;
  end loop;
 end loop;
 return count_rows;
end $$;

create function public.care_reminder_maintenance(n timestamptz) returns void language plpgsql security definer set search_path='' as $$
declare j public.care_reminder_jobs; why text;
begin
 for j in select * from public.care_reminder_jobs where state in ('scheduled','processing','temporary_failure') order by updated_at limit 2000 for update skip locked loop
  why:=public.care_reminder_reason(j,n);
  if why is not null then
   update public.care_reminder_jobs set state=case when authorized_at is not null and state='processing' then 'uncertain' when why='expired' then 'expired' else 'cancelled' end,reason=why,updated_at=n where id=j.id;
  elsif j.state='processing' and j.lease_until<=n then
   update public.care_reminder_jobs set state=case when authorized_at is null then 'scheduled' else 'uncertain' end,
    reason=case when authorized_at is null then null else 'lease_lost' end,next_attempt=n,updated_at=n where id=j.id;
  else
   update public.care_reminder_jobs set updated_at=n where id=j.id;
  end if;
 end loop;
 -- Secrets disappear at deactivation; only bounded technical metadata remains.
 update public.care_reminder_devices set name='Dispositivo desvinculado' where not enabled and updated_at<n-interval '30 days' and name<>'Dispositivo desvinculado';
 delete from public.care_reminder_jobs where id in (select id from public.care_reminder_jobs where expires_at<n-interval '90 days' and state not in ('scheduled','processing','temporary_failure') limit 1000);
 delete from public.care_reminder_revisions where (preference_id,version) in (select preference_id,version from public.care_reminder_revisions where at<n-interval '90 days' limit 1000);
 delete from public.care_reminder_operations where (actor_id,operation_id) in (select actor_id,operation_id from public.care_reminder_operations where at<n-interval '90 days' limit 1000);
 delete from public.care_reminder_devices d where not enabled and updated_at<n-interval '90 days' and not exists(select 1 from public.care_reminder_jobs where device_id=d.id);
end $$;

create function public.care_reminder_claim(p_public_key text) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; n timestamptz:=clock_timestamp();
begin
 if not exists(select 1 from public.care_reminder_config where enabled and public_key=p_public_key) then return '[]'; end if;
 update public.care_reminder_config set last_worker=n where singleton;
 -- Round-robin by last authorization per account; only one job per account per round.
 with ranked as (
  select id,row_number() over(partition by actor_id order by due_at,id) rn,
   (select max(authorized_at) from public.care_reminder_jobs hist where hist.actor_id=j.actor_id) last_sent
  from public.care_reminder_jobs j where state in ('scheduled','temporary_failure') and next_attempt<=n and due_at<=n and expires_at>n and attempts<3
 ), chosen as (
  select j.id from public.care_reminder_jobs j join ranked r on r.id=j.id
  order by r.rn,r.last_sent nulls first,j.due_at,j.id limit 8 for update of j skip locked
 ), claimed as (
  update public.care_reminder_jobs j set state='processing',lease=gen_random_uuid(),lease_until=n+interval '60 seconds',authorized_at=null,updated_at=n
  from chosen c where j.id=c.id returning j.id,j.lease
 ) select coalesce(jsonb_agg(jsonb_build_object('id',id,'lease',lease)),'[]') into result from claimed;
 return result;
end $$;

create function public.care_reminder_authorize(p_id uuid,p_lease uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.care_reminder_jobs; d public.care_reminder_devices; why text; n timestamptz;
begin
 select * into j from public.care_reminder_jobs where id=p_id and lease=p_lease;
 if not found then return null; end if;
 perform 1 from public.care_circles where id=j.circle_id for update;
 perform 1 from public.hospitals where id=(select hospital_id from public.care_circles where id=j.circle_id) for share;
 perform 1 from auth.users where id=j.actor_id for share;
 perform 1 from public.care_reminder_accounts where actor_id=j.actor_id for update;
 perform 1 from public.care_reminder_patients where actor_id=j.actor_id and circle_id=j.circle_id for share;
 perform 1 from public.care_reminder_preferences where id=j.preference_id for share;
 perform 1 from public.care_reminder_devices where id=j.device_id for share;
 select * into j from public.care_reminder_jobs where id=p_id and lease=p_lease for update;
 n:=clock_timestamp();
 if not found or j.state<>'processing' or j.lease_until<=n or j.authorized_at is not null then return null; end if;
 why:=public.care_reminder_reason(j,n);
 if not exists(select 1 from public.care_reminder_config where enabled) then why:='dispatch_disabled'; end if;
 if why is null and ((select count(*) from public.care_reminder_attempts a join public.care_reminder_jobs x on x.id=a.job_id where x.device_id=j.device_id and a.authorized_at>n-interval '1 day')>=120 or
  (select count(*) from public.care_reminder_attempts a join public.care_reminder_jobs x on x.id=a.job_id where x.actor_id=j.actor_id and a.authorized_at>n-interval '1 day')>=300) then why:='quota'; end if;
 if why is not null then
  update public.care_reminder_jobs set state=case when why='expired' then 'expired' else 'cancelled' end,reason=why,updated_at=n where id=j.id; return null;
 end if;
 update public.care_reminder_jobs set authorized_at=n,attempts=attempts+1,updated_at=n where id=j.id;
 insert into public.care_reminder_attempts values(j.id,j.attempts+1,p_lease,n,null,null);
 select * into d from public.care_reminder_devices where id=j.device_id;
 return jsonb_build_object('id',j.id,'deviceId',j.device_id,'expiresAt',j.expires_at,'ttl',greatest(0,floor(extract(epoch from j.expires_at-n)))::int,
  'locale',coalesce((select locale from public.care_assist_preferences where actor_id=j.actor_id),'es-AR'),
  'subscription',jsonb_build_object('endpoint',d.endpoint,'keys',jsonb_build_object('p256dh',d.p256dh,'auth',d.auth_key)));
end $$;

create function public.care_reminder_finish(p_id uuid,p_lease uuid,p_result text) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.care_reminder_jobs; st text; why text; n timestamptz:=clock_timestamp();
begin
 if p_result not in ('accepted','temporary','rejected','gone','network_unknown','invalid_response') then return false; end if;
 select * into j from public.care_reminder_jobs where id=p_id and lease=p_lease;
 if not found then return false; end if;
 -- Device before job, matching authorization and detach paths.
 perform 1 from public.care_reminder_devices where id=j.device_id for update;
 select * into j from public.care_reminder_jobs where id=p_id and lease=p_lease for update;
 if j.authorized_at is null or not exists(select 1 from public.care_reminder_attempts where job_id=p_id and lease=p_lease and finished_at is null) then return false; end if;
 st:=case p_result when 'accepted' then 'accepted' when 'temporary' then case when j.attempts<3 and j.expires_at>n+interval '60 seconds' then 'temporary_failure' else 'permanent_failure' end
 when 'gone' then 'permanent_failure' when 'rejected' then 'permanent_failure' else 'uncertain' end;
 why:=case p_result when 'accepted' then null when 'temporary' then 'provider_temporary' when 'gone' then 'subscription_expired' when 'rejected' then 'provider_rejected' else p_result end;
 update public.care_reminder_attempts set finished_at=n,result=p_result where job_id=p_id and lease=p_lease;
 update public.care_reminder_jobs set state=st,reason=coalesce(j.reason,why),accepted_at=case when p_result='accepted' then n else accepted_at end,
  next_attempt=n+case when j.attempts=1 then interval '60 seconds' else interval '180 seconds' end,updated_at=n where id=p_id;
 if p_result='gone' then update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=n where id=j.device_id; end if;
 return true;
end $$;

-- Invalidation is durable even if a hospital/account is reenabled before the next tick.
create function public.care_reminder_invalidate() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='care_memberships' then
  if new.revoked_at is not null and old.revoked_at is null then
  update public.care_reminder_preferences set enabled=false,version=version+1,since=now() where membership_id=new.id and enabled;
  update public.care_reminder_patients set enabled=false,version=version+1,since=now() where membership_id=new.id and enabled;
   end if;
 elsif tg_table_name='hospitals' then
  if not new.active and old.active then
  update public.care_reminder_patients set enabled=false,version=version+1,since=now() where circle_id in (select id from public.care_circles where hospital_id=new.id) and enabled;
   end if;
 elsif tg_table_name='users' then
  if new.deleted_at is not null or new.banned_until>now() then
  update public.care_reminder_accounts set enabled=false,version=version+1,since=now() where actor_id=new.id and enabled;
  update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=now() where actor_id=new.id and enabled;
  end if;
 end if;
 return new;
end $$;
create trigger care_reminder_membership after update on public.care_memberships for each row execute function public.care_reminder_invalidate();
create trigger care_reminder_hospital after update on public.hospitals for each row execute function public.care_reminder_invalidate();
create trigger care_reminder_account after update of banned_until,deleted_at on auth.users for each row execute function public.care_reminder_invalidate();

create function public.care_reminder_read(p_circle uuid,p_cursor uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mid uuid; jobs jsonb; last_id uuid; ready boolean;
begin
 if not public.care_instruction_access(p_circle) then return null; end if;
 select id into mid from public.care_memberships where circle_id=p_circle and user_id=uid and revoked_at is null;
 select enabled and public_key is not null and last_tick>now()-interval '3 minutes' and last_worker>now()-interval '3 minutes' into ready from public.care_reminder_config;
 select coalesce(jsonb_agg(item order by id),'[]') into jobs from (
  select id,jsonb_build_object('id',id,'scheduleId',schedule_id,'key',occasion_key,'date',day,'at',due_at,'expiresAt',expires_at,'deviceId',device_id,
   'state',state,'reason',reason,'attempts',attempts,'authorizedAt',authorized_at,'acceptedAt',accepted_at,'openedAt',opened_at) item
  from public.care_reminder_jobs where actor_id=uid and circle_id=p_circle and membership_id=mid and (p_cursor is null or id>p_cursor) order by id limit 100) x;
 last_id:=(jobs->-1->>'id')::uuid;
 return jsonb_build_object('now',now(),'ready',coalesce(ready,false),
  'account',coalesce((select jsonb_build_object('enabled',enabled,'version',version) from public.care_reminder_accounts where actor_id=uid),'{"enabled":false,"version":0}'),
  'patient',coalesce((select jsonb_build_object('enabled',enabled and membership_id=mid,'version',version) from public.care_reminder_patients where actor_id=uid and circle_id=p_circle),'{"enabled":false,"version":0}'),
  'devices',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'enabled',enabled,'version',version,'publicKey',public_key,'updatedAt',updated_at) order by updated_at desc) from public.care_reminder_devices where actor_id=uid),'[]'),
  'preferences',coalesce((select jsonb_agg(jsonb_build_object('id',id,'scheduleId',schedule_id,'version',version,'enabled',enabled,'times',times,'devices',devices)) from public.care_reminder_preferences where actor_id=uid and circle_id=p_circle and membership_id=mid),'[]'),
  'jobs',jobs,'next',case when exists(select 1 from public.care_reminder_jobs where actor_id=uid and circle_id=p_circle and membership_id=mid and id>last_id) then last_id else null end);
end $$;

create function public.care_reminder_open(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.care_reminder_jobs; s public.care_schedules; o jsonb; why text;
begin
 select * into j from public.care_reminder_jobs where id=p_id and actor_id=auth.uid();
 if not found then return null; end if;
 perform 1 from public.care_circles where id=j.circle_id for share;
 if not public.care_assist_member(auth.uid(),j.circle_id,j.membership_id) then return null; end if;
 select * into s from public.care_schedules where id=j.schedule_id;
 select value into o from jsonb_array_elements(public.care_follow_occasions(s,j.day,j.day)) where value->>'key'=j.occasion_key;
 why:=public.care_reminder_reason(j,now());
 update public.care_reminder_jobs set opened_at=coalesce(opened_at,now()) where id=j.id;
 return jsonb_build_object('patient',public.care_circle_read(j.circle_id),'scheduleId',j.schedule_id,'date',j.day,'key',j.occasion_key,'occasion',o,
  'source',(select snapshot from public.care_instruction_revisions where instruction_id=s.instruction_id and version=s.source_version),
  'zone',s.config->>'zone','state',j.state,'reason',coalesce(why,j.reason));
end $$;

create function public.care_reminder_tick() returns void language plpgsql security definer set search_path='' as $$
declare c public.care_reminder_config; n timestamptz:=clock_timestamp();
begin
 if not pg_try_advisory_xact_lock(6060606) then return; end if;
 perform public.care_reminder_maintenance(n);
 update public.care_reminder_config set last_tick=n where singleton returning * into c;
 if c.enabled then
  perform public.care_reminder_materialize(n);
  if c.url is not null and length(c.secret)>=32 and c.public_key is not null then
   perform net.http_post(url:=c.url,headers:=jsonb_build_object('Content-Type','application/json','x-care-worker-secret',c.secret),body:='{}'::jsonb,timeout_milliseconds:=55000);
  end if;
 end if;
end $$;

do $$ declare f record; begin
 for f in select oid::regprocedure signature,proname from pg_proc where pronamespace='public'::regnamespace and proname like 'care_reminder_%' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f.signature);
  if f.proname in ('care_reminder_read','care_reminder_preview','care_reminder_command','care_reminder_open') then execute format('grant execute on function %s to authenticated',f.signature); end if;
  if f.proname in ('care_reminder_device','care_reminder_claim','care_reminder_authorize','care_reminder_finish') then execute format('grant execute on function %s to service_role',f.signature); end if;
 end loop;
end $$;
select cron.schedule('care-reminders','* * * * *','select public.care_reminder_tick()');
commit;
