-- Effective coordination periods. Never rewrite CU03 history or an earlier snapshot.
begin;
create function public.care_coordination_closure(s public.care_schedules) returns timestamptz language sql stable security definer set search_path='' as $$
 select min(t.at) from (
 select at from public.care_delivery_closure(s)
 union all select (r.snapshot->'reviewer'->>'at')::timestamptz from public.care_instruction_revisions r
 join public.care_instruction_revisions prev on prev.instruction_id=r.instruction_id and prev.version=r.version-1
 where r.instruction_id=s.instruction_id and r.version>s.source_version and
 (r.snapshot->>'state'<>'active' or r.snapshot->'content'->'medication' is distinct from prev.snapshot->'content'->'medication'
 or r.snapshot->'content'->'receivedText' is distinct from prev.snapshot->'content'->'receivedText')
 union all select (((s.config->>'end')::date+1)::timestamp at time zone (s.config->>'zone')) where s.config->>'end' is not null
 union all select (((s.config->>'start')::date+1)::timestamp at time zone (s.config->>'zone')) where s.config->>'mode'='once'
 ) t;
$$;
alter function public.care_coordination_state(public.care_schedules,timestamptz) rename to care_coordination_state_initial;
create function public.care_coordination_state(s public.care_schedules,n timestamptz) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare st jsonb; closed timestamptz; begin
 st:=public.care_coordination_state_initial(s,n); closed:=public.care_coordination_closure(s);
 if closed<=n then return st||'{"holder":null,"proposal":null,"available":false,"reason":"No disponible por cierre o cambio de fuente."}'::jsonb; end if;
 if st->'holder'<>'null'::jsonb and closed is not null then st:=jsonb_set(st,'{holder,until}',to_jsonb(least(closed,(st->'holder'->>'until')::timestamptz))); end if;
 if st->'proposal'<>'null'::jsonb and closed is not null then
  st:=jsonb_set(st,'{proposal,expires}',to_jsonb(least(closed,(st->'proposal'->>'expires')::timestamptz)));
  st:=jsonb_set(st,'{proposal,until}',to_jsonb(least(closed,(st->'proposal'->>'until')::timestamptz)));
 end if;
 return st;
end $$;
alter function public.care_coordination_read(uuid,uuid,integer) rename to care_coordination_read_initial;
create function public.care_coordination_read(p_circle uuid,p_schedule uuid default null,p_before integer default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb; s public.care_schedules; begin
 r:=public.care_coordination_read_initial(p_circle,p_schedule,p_before);
 if r is null then return null; end if;
 select * into s from public.care_schedules where id=p_schedule and circle_id=p_circle;
 return r||jsonb_build_object('history',coalesce((select jsonb_agg(e||jsonb_build_object('effectiveUntil',case when e->'holder'<>'null'::jsonb then
 least((e->'holder'->>'until')::timestamptz, public.care_coordination_closure(s), public.care_coordination_stop((e->'holder'->>'member')::uuid,(e->'holder'->>'acceptedAt')::timestamptz),
 (select min(x.at) from public.care_coordination_events x where x.schedule_id=s.id and x.version>(e->>'version')::int and x.holder->>'acceptedAt' is distinct from e->'holder'->>'acceptedAt')) end) order by ord)
 from jsonb_array_elements(r->'history') with ordinality t(e,ord)),'[]'));
end $$;
revoke all on function public.care_coordination_closure(public.care_schedules),public.care_coordination_state_initial(public.care_schedules,timestamptz),public.care_coordination_state(public.care_schedules,timestamptz),public.care_coordination_read_initial(uuid,uuid,integer),public.care_coordination_read(uuid,uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.care_coordination_read(uuid,uuid,integer) to authenticated;
commit;
