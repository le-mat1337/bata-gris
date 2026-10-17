-- CU-06 additive: review after relink, channel match, bounded diagnostic and exact opening.
begin;
alter table public.care_reminder_config add column last_request_id bigint;
create index care_reminder_attempt_time on public.care_reminder_attempts(authorized_at);
create index care_reminder_actor_authorized on public.care_reminder_jobs(actor_id,authorized_at);
create or replace function public.care_reminder_device(p_actor uuid,p_binding text,p_command jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare d public.care_reminder_devices; rh text; prior public.care_reminder_operations; op uuid; ep text; eh text; result jsonb; pk text; rebind boolean;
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
 perform 1 from public.care_reminder_accounts where actor_id=p_actor for update;
 select * into d from public.care_reminder_devices where binding_hash=p_binding and actor_id=p_actor for update;
 rebind:=d.id is not null and (not d.enabled or d.endpoint_hash<>eh or d.public_key<>pk);
 if (d.id is null or not d.enabled) and (select count(*) from public.care_reminder_devices where actor_id=p_actor and enabled)>=5 then return '{"status":429,"code":"device_limit"}'; end if;
 update public.care_reminder_devices set enabled=false,endpoint=null,p256dh=null,auth_key=null,version=version+1,updated_at=now()
  where binding_hash=p_binding and enabled and actor_id<>p_actor;
 insert into public.care_reminder_devices(actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,expires_at)
 values(p_actor,p_binding,eh,ep,p_command->'subscription'->'keys'->>'p256dh',p_command->'subscription'->'keys'->>'auth',pk,btrim(p_command->>'name'),true,to_timestamp((p_command->'subscription'->>'expirationTime')::numeric/1000))
 on conflict(actor_id,binding_hash) do update set endpoint_hash=excluded.endpoint_hash,endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth_key=excluded.auth_key,
  public_key=excluded.public_key,name=excluded.name,expires_at=excluded.expires_at,enabled=true,version=care_reminder_devices.version+1,
  since=case when care_reminder_devices.enabled and care_reminder_devices.endpoint_hash=excluded.endpoint_hash then care_reminder_devices.since else now() end,updated_at=now()
 returning * into d;
 if rebind then
  update public.care_reminder_preferences set devices=array_remove(devices,d.id),enabled=enabled and cardinality(array_remove(devices,d.id))>0,version=version+1,since=now(),generated_at=null where actor_id=p_actor and d.id=any(devices);
 end if;
 result:=jsonb_build_object('status',200,'deviceId',d.id,'version',d.version,'replayed',false);
 insert into public.care_reminder_operations values(p_actor,op,rh,result,now());
 return result;
end $$;

create or replace function public.care_reminder_read(p_circle uuid,p_cursor uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
 return jsonb_build_object('now',now(),'ready',coalesce(ready,false),'channelKey',(select public_key from public.care_reminder_config),
  'account',coalesce((select jsonb_build_object('enabled',enabled,'version',version) from public.care_reminder_accounts where actor_id=uid),'{"enabled":false,"version":0}'),
  'patient',coalesce((select jsonb_build_object('enabled',enabled and membership_id=mid,'version',version) from public.care_reminder_patients where actor_id=uid and circle_id=p_circle),'{"enabled":false,"version":0}'),
  'devices',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'enabled',enabled,'version',version,'publicKey',public_key,'updatedAt',updated_at) order by updated_at desc) from public.care_reminder_devices where actor_id=uid),'[]'),
  'preferences',coalesce((select jsonb_agg(jsonb_build_object('id',id,'scheduleId',schedule_id,'version',version,'enabled',enabled,'times',times,'devices',devices)) from public.care_reminder_preferences where actor_id=uid and circle_id=p_circle and membership_id=mid),'[]'),
  'jobs',jobs,'next',case when exists(select 1 from public.care_reminder_jobs where actor_id=uid and circle_id=p_circle and membership_id=mid and id>last_id) then last_id else null end);
end $$;

create or replace function public.care_reminder_open(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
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
  'noticeAt',j.due_at,'expiresAt',j.expires_at,'zone',s.config->>'zone','state',j.state,'reason',coalesce(why,j.reason));
end $$;

create or replace function public.care_reminder_tick() returns void language plpgsql security definer set search_path='' as $$
declare c public.care_reminder_config; n timestamptz:=clock_timestamp(); request_id bigint;
begin
 if not pg_try_advisory_xact_lock(6060606) then return; end if;
 perform public.care_reminder_maintenance(n);
 update public.care_reminder_config set last_tick=n where singleton returning * into c;
 if c.enabled then
  perform public.care_reminder_materialize(n);
  if c.url is not null and length(c.secret)>=32 and c.public_key is not null then
   select net.http_post(url:=c.url,headers:=jsonb_build_object('Content-Type','application/json','x-care-worker-secret',c.secret),body:='{}'::jsonb,timeout_milliseconds:=55000) into request_id;
   update public.care_reminder_config set last_request_id=request_id where singleton;
  end if;
 end if;
end $$;
commit;
