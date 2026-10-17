-- CU-06 additive local verification fixes: subscription expiry and concurrent claims.
begin;
alter table public.care_reminder_devices add column expires_at timestamptz;
create or replace function public.care_reminder_device(p_actor uuid,p_binding text,p_command jsonb) returns jsonb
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
 insert into public.care_reminder_devices(actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,expires_at)
 values(p_actor,p_binding,eh,ep,p_command->'subscription'->'keys'->>'p256dh',p_command->'subscription'->'keys'->>'auth',pk,btrim(p_command->>'name'),true,to_timestamp((p_command->'subscription'->>'expirationTime')::numeric/1000))
 on conflict(actor_id,binding_hash) do update set endpoint_hash=excluded.endpoint_hash,endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth_key=excluded.auth_key,
  public_key=excluded.public_key,name=excluded.name,expires_at=excluded.expires_at,enabled=true,version=care_reminder_devices.version+1,
  since=case when care_reminder_devices.enabled and care_reminder_devices.endpoint_hash=excluded.endpoint_hash then care_reminder_devices.since else now() end,updated_at=now()
 returning * into d;
 result:=jsonb_build_object('status',200,'deviceId',d.id,'version',d.version,'replayed',false);
 insert into public.care_reminder_operations values(p_actor,op,rh,result,now());
 return result;
end $$;

create or replace function public.care_reminder_reason(j public.care_reminder_jobs,n timestamptz) returns text language plpgsql stable security definer set search_path='' as $$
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
 if d.expires_at<=n then return 'subscription_expired'; end if;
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

create or replace function public.care_reminder_claim(p_public_key text) returns jsonb language plpgsql security definer set search_path='' as $$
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
  from chosen c where j.id=c.id and j.state in ('scheduled','temporary_failure') returning j.id,j.lease
 ) select coalesce(jsonb_agg(jsonb_build_object('id',id,'lease',lease)),'[]') into result from claimed;
 return result;
end $$;

create or replace function public.care_reminder_materialize(n timestamptz) returns int language plpgsql security definer set search_path='' as $$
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
     (care_reminder_jobs.state in ('scheduled','temporary_failure') or (care_reminder_jobs.state='cancelled' and care_reminder_jobs.reason in ('preference_changed','result_recorded','account_paused','patient_paused','selection_disabled','device_removed','before_activation','access_revoked')))
     and (care_reminder_jobs.membership_id=excluded.membership_id or care_reminder_jobs.preference_id<>excluded.preference_id);
    count_rows:=count_rows+1;
   end loop;
  end loop;
 end loop;
 return count_rows;
end $$;

create or replace function public.care_reminder_maintenance(n timestamptz) returns void language plpgsql security definer set search_path='' as $$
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
 update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=n where enabled and expires_at<=n;
 -- Secrets disappear at deactivation; only bounded technical metadata remains.
 update public.care_reminder_devices set name='Dispositivo desvinculado' where not enabled and updated_at<n-interval '30 days' and name<>'Dispositivo desvinculado';
 delete from public.care_reminder_jobs where id in (select id from public.care_reminder_jobs where expires_at<n-interval '90 days' and state not in ('scheduled','processing','temporary_failure') limit 1000);
 delete from public.care_reminder_revisions where (preference_id,version) in (select preference_id,version from public.care_reminder_revisions where at<n-interval '90 days' limit 1000);
 delete from public.care_reminder_operations where (actor_id,operation_id) in (select actor_id,operation_id from public.care_reminder_operations where at<n-interval '90 days' limit 1000);
 delete from public.care_reminder_devices d where not enabled and updated_at<n-interval '90 days' and not exists(select 1 from public.care_reminder_jobs where device_id=d.id);
end $$;
commit;
