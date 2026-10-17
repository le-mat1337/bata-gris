-- Read-only projection beside CU03 occasions. The generator and snapshots remain unchanged.
begin;
create function public.care_coordination_periods(s public.care_schedules) returns table(member uuid,name text,accepted_at timestamptz,since timestamptz,until timestamptz) language sql stable security definer set search_path='' as $$
 select (e.holder->>'member')::uuid,e.holder->>'name',(e.holder->>'acceptedAt')::timestamptz,(e.holder->>'since')::timestamptz,
 least((e.holder->>'until')::timestamptz,public.care_coordination_closure(s),public.care_coordination_stop((e.holder->>'member')::uuid,(e.holder->>'acceptedAt')::timestamptz),
 (select min(x.at) from public.care_coordination_events x where x.schedule_id=s.id and x.version>e.version and x.holder->>'acceptedAt' is distinct from e.holder->>'acceptedAt'))
 from public.care_coordination_events e where e.schedule_id=s.id and e.action in ('assume','accept') and e.holder is not null;
$$;
alter function public.care_follow_read(uuid,uuid,date,date) rename to care_follow_read_before_coordination;
create function public.care_follow_read(p_circle uuid,p_schedule uuid,p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r jsonb; s public.care_schedules; begin
 r:=public.care_follow_read_before_coordination(p_circle,p_schedule,p_from,p_to);
 if r is null then return null; end if;
 select * into s from public.care_schedules where id=p_schedule and circle_id=p_circle;
 if (select count(*) from public.care_coordination_events where schedule_id=p_schedule)>5000 then raise exception 'Coordination volume limit' using errcode='54000'; end if;
 return r||jsonb_build_object('occasions',coalesce((select jsonb_agg(o||jsonb_build_object('coordination',coalesce((
 select jsonb_agg(jsonb_build_object('member',p.member,'name',p.name,'acceptedAt',p.accepted_at,'since',p.since,'until',p.until) order by p.since)
 from public.care_coordination_periods(s) p where p.since<p.until and
 case when o->>'at' is not null then (o->>'at')::timestamptz>=p.since and (o->>'at')::timestamptz<p.until
 else p.since<(((o->>'date')::date+1)::timestamp at time zone (s.config->>'zone')) and p.until>((o->>'date')::date::timestamp at time zone (s.config->>'zone')) end
 ),'[]')) order by ord) from jsonb_array_elements(r->'occasions') with ordinality t(o,ord)),'[]'));
end $$;
revoke all on function public.care_coordination_periods(public.care_schedules),public.care_follow_read_before_coordination(uuid,uuid,date,date),public.care_follow_read(uuid,uuid,date,date) from public,anon,authenticated,service_role;
grant execute on function public.care_follow_read(uuid,uuid,date,date) to authenticated;
commit;
