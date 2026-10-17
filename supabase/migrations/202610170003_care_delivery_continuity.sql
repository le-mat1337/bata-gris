-- CU-07 source invalidation participates in CU-03 and final CU-06 authorization.
begin;
create function public.care_delivery_stop(p_instruction uuid) returns timestamptz language sql stable security definer set search_path='' as $$
 select x.at from public.care_delivery_incorporations inc join public.care_delivery_invalidations x on x.item_id=inc.item_id where inc.instruction_id=p_instruction;
$$;
create function public.care_delivery_closure(s public.care_schedules) returns table(at timestamptz,reason text) language sql stable security definer set search_path='' as $$
 select t.at,t.reason from (
 select cl.at,cl.reason from public.care_schedule_closures cl where cl.schedule_id=s.id
 union all select x.at,'Fuente profesional '||case x.kind when 'withdrawn' then 'retirada' else 'reemplazada' end||': revisar organización. No indica suspender el tratamiento.'
 from public.care_delivery_incorporations inc join public.care_delivery_invalidations x on x.item_id=inc.item_id where inc.instruction_id=s.instruction_id
 ) t order by t.at limit 1;
$$;
create or replace function public.care_follow_occasions(s public.care_schedules, lo date, hi date)
returns jsonb language sql stable security definer set search_path='' as $$
 with occasions as (
  select * from public.care_generate(s.config,lo,hi)
  union all select key,day,'Condición informada',at,false from public.care_condition_occasions where schedule_id=s.id and day between lo and hi
 ), entries as (
 select o.*, (o.anomaly or (cl.at is not null and case when o.at is not null then o.at>=cl.at else o.day>(cl.at at time zone (s.config->>'zone'))::date or (o.day=(cl.at at time zone (s.config->>'zone'))::date and (cl.at at time zone (s.config->>'zone'))::time='00:00'::time) end)) as cancelled,
 coalesce((select jsonb_agg(snapshot order by version desc) from public.care_declarations where schedule_id=s.id and key=o.key),'[]'::jsonb) history
 from occasions o left join lateral public.care_delivery_closure(s) cl on true
 ) select coalesce(jsonb_agg(jsonb_build_object('key',key,'date',day,'label',label,'at',at,'anomaly',anomaly,'cancelled',cancelled,
 'version',coalesce((history->0->>'version')::int,0),'history',history) order by day,at nulls last,key),'[]'::jsonb) from entries;
$$;
alter function public.care_follow_list(uuid,uuid) rename to care_follow_list_before_delivery;
create function public.care_follow_list(p_circle uuid,p_cursor uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 result:=public.care_follow_list_before_delivery(p_circle,p_cursor);
 if result is null then return null; end if;
 return result||jsonb_build_object('schedules',coalesce((select jsonb_agg(e||jsonb_build_object('closedAt',cl.at,'reason',cl.reason) order by ord)
 from jsonb_array_elements(result->'schedules') with ordinality t(e,ord) join public.care_schedules s on s.id=(e->>'id')::uuid left join lateral public.care_delivery_closure(s) cl on true),'[]'));
end $$;
alter function public.care_follow_command(uuid,jsonb) rename to care_follow_command_before_delivery;
create function public.care_follow_command(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare iid uuid; f text; stop timestamptz; result jsonb; sid uuid; d date; stamp timestamptz; z text;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 if not public.care_instruction_valid('follow',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 perform public.care_summary_lock(p_circle);
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 iid:=(p_command->>'instructionId')::uuid;
 -- Preserve recovery of an already committed operation even after source invalidation.
 if exists(select 1 from public.care_follow_operations where actor_id=auth.uid() and operation_id=(p_command->>'operationId')::uuid) then return public.care_follow_command_before_delivery(p_circle,p_command); end if;
 select i.field into f from public.care_delivery_incorporations inc join public.care_delivery_items i on i.id=inc.item_id join public.care_instructions ci on ci.id=inc.instruction_id where ci.circle_id=p_circle and inc.instruction_id=iid;
 stop:=public.care_delivery_stop(iid);
 if p_command->>'action' in ('preview','activate') then
  if stop is not null then return '{"status":409,"code":"source_invalidated"}'; end if;
  if (f='alarms' and p_command->'config'->>'mode' is distinct from 'conditional') or (f='followUp' and coalesce(p_command->'config'->>'mode','') not in ('once','conditional')) then return '{"status":400,"code":"conditional_source"}'; end if;
 elsif stop is not null and p_command->>'action'='condition' then
  sid:=(p_command->>'scheduleId')::uuid; d:=(p_command->>'date')::date; stamp:=(p_command->>'at')::timestamptz;
  select config->>'zone' into z from public.care_schedules where id=sid and circle_id=p_circle and instruction_id=iid;
  if (case when stamp is not null then stamp>=stop else d>(stop at time zone z)::date or (d=(stop at time zone z)::date and (stop at time zone z)::time='00:00'::time) end) then return '{"status":409,"code":"source_invalidated"}'; end if;
 end if;
 return public.care_follow_command_before_delivery(p_circle,p_command);
end $$;
alter function public.care_reminder_reason(public.care_reminder_jobs,timestamptz) rename to care_reminder_reason_before_delivery;
create function public.care_reminder_reason(j public.care_reminder_jobs,n timestamptz) returns text language plpgsql stable security definer set search_path='' as $$
begin
 if exists(select 1 from public.care_schedules s where s.id=j.schedule_id and public.care_delivery_stop(s.instruction_id)<=n) then return 'source_invalidated'; end if;
 return public.care_reminder_reason_before_delivery(j,n);
end $$;
-- Future summaries capture source status at their cutoff. Stored v1 documents are untouched.
alter function public.care_summary_compose(uuid,jsonb,timestamptz) rename to care_summary_compose_before_delivery;
create function public.care_summary_compose(p_circle uuid,p_period jsonb,p_cutoff timestamptz) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; states jsonb;
begin
 result:=public.care_summary_compose_before_delivery(p_circle,p_period,p_cutoff);
 select coalesce(jsonb_agg(jsonb_build_object('instructionId',inc.instruction_id,'publicationId',i.publication_id,'itemId',i.id,'status',public.care_delivery_state(i.id)) order by inc.instruction_id),'[]') into states
 from public.care_delivery_incorporations inc join public.care_delivery_items i on i.id=inc.item_id where exists(select 1 from jsonb_array_elements(result->'instructions') e where e->>'id'=inc.instruction_id::text);
 result:=result||jsonb_build_object('contract','care-summary.v2','deliveries',states,
 'schedules',coalesce((select jsonb_agg(e||jsonb_build_object('closedAt',cl.at,'reason',cl.reason) order by ord) from jsonb_array_elements(result->'schedules') with ordinality t(e,ord) join public.care_schedules s on s.id=(e->>'id')::uuid left join lateral public.care_delivery_closure(s) cl on true),'[]'));
 if octet_length(result::text)>4194304 then raise exception 'Volume exceeded' using errcode='54000'; end if;
 return result;
end $$;
-- Content change hints include invalidations but do not reveal unrelated circle changes to doctors.
alter function public.care_summary_fingerprint(uuid) rename to care_summary_fingerprint_before_delivery;
create function public.care_summary_fingerprint(p_circle uuid) returns text language sql stable security definer set search_path='' as $$
 select public.care_summary_fingerprint_before_delivery(p_circle)||':'||(select count(*) from public.care_delivery_invalidations x join public.care_delivery_items i on i.id=x.item_id join public.care_deliveries d on d.id=i.publication_id where d.circle_id=p_circle);
$$;
revoke all on function public.care_delivery_stop(uuid),public.care_delivery_closure(public.care_schedules),public.care_follow_list_before_delivery(uuid,uuid),public.care_follow_command_before_delivery(uuid,jsonb),
 public.care_reminder_reason_before_delivery(public.care_reminder_jobs,timestamptz),public.care_reminder_reason(public.care_reminder_jobs,timestamptz),
 public.care_summary_compose_before_delivery(uuid,jsonb,timestamptz),public.care_summary_compose(uuid,jsonb,timestamptz),public.care_summary_fingerprint_before_delivery(uuid),public.care_summary_fingerprint(uuid) from public,anon,authenticated,service_role;
revoke all on function public.care_follow_command(uuid,jsonb),public.care_follow_list(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.care_follow_command(uuid,jsonb),public.care_follow_list(uuid,uuid) to authenticated;
commit;
