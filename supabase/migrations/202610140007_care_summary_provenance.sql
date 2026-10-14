-- CU-04: changes visible to a recipient are limited to incorporated sources.
begin;
create function public.care_summary_source_changes(p_document jsonb) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(
  select 1 from jsonb_array_elements(p_document->'news') n
  join public.care_news current on current.id=(n->>'id')::uuid
  where current.version<>(n->'current'->>'version')::int
 ) or exists(
  select 1 from jsonb_array_elements(p_document->'instructions') i
  join public.care_instructions current on current.id=(i->>'id')::uuid
  where current.version<>(i->'current'->>'version')::int
 ) or exists(
  select 1 from jsonb_array_elements(p_document->'schedules') s
  left join public.care_schedule_closures cl on cl.schedule_id=(s->>'id')::uuid
  where cl.at is distinct from (s->>'closedAt')::timestamptz
 ) or exists(
  select 1 from jsonb_array_elements(p_document->'schedules') s
  cross join jsonb_array_elements(s->'occasions') o
  where coalesce((select max(d.version) from public.care_declarations d
    where d.schedule_id=(s->>'id')::uuid and d.key=o->>'key'),0)
    <>coalesce((o->'history'->0->>'version')::int,0)
 )
$$;
revoke all on function public.care_summary_source_changes(jsonb) from public,anon,authenticated,service_role;

create or replace function public.care_summary_publication_meta(p_circle uuid,p_doctor uuid default null) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'summaryId',p.summary_id,'version',s.version,
  'from',s.document->'period'->'from','to',s.document->'period'->'to',
  'name',p.name,'at',p.created_at,'recipient',sp.name,'authorizationId',a.id,
  'state',case when w.publication_id is not null then 'withdrawn' when exists(select 1 from public.care_summary_publications where replaces_id=p.id) then 'replaced' else 'active' end,
  'replacesId',p.replaces_id,'affected',public.care_summary_source_changes(s.document)) order by p.created_at desc,p.id),'[]')
 from public.care_summary_publications p join public.care_summaries s on s.id=p.summary_id
 join public.care_summary_authorizations a on a.id=p.authorization_id join public.staff_profiles sp on sp.user_id=a.doctor_id
 left join public.care_summary_withdrawals w on w.publication_id=p.id
 where p.circle_id=p_circle and (p_doctor is null or (a.doctor_id=p_doctor and not exists(select 1 from public.care_summary_revocations where authorization_id=a.id)))
$$;

create or replace function public.care_summary_medical_read(p_patient uuid,p_publication uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid; p public.care_summary_publications; s public.care_summaries; begin
 select cc.id into c from public.care_circles cc join public.patients pp on pp.id=cc.patient_id and pp.hospital_id=public.current_hospital()
 where pp.id=p_patient and public.clinical_active();
 if c is null or not public.care_summary_doctor(auth.uid(),c) or not exists(select 1 from public.care_summary_authorizations a where circle_id=c and doctor_id=auth.uid() and not exists(select 1 from public.care_summary_revocations where authorization_id=a.id)) then return null; end if;
 if p_publication is null then return jsonb_build_object('publications',public.care_summary_publication_meta(c,auth.uid())); end if;
 select pp.* into p from public.care_summary_publications pp join public.care_summary_authorizations a on a.id=pp.authorization_id
 where pp.id=p_publication and pp.circle_id=c and a.doctor_id=auth.uid() and not exists(select 1 from public.care_summary_revocations where authorization_id=a.id)
 and not exists(select 1 from public.care_summary_withdrawals where publication_id=pp.id);
 if not found then return null; end if;
 select * into s from public.care_summaries where id=p.summary_id;
 return jsonb_build_object('id',s.id,'version',s.version,'previousId',s.previous_id,'document',s.document,'savedAt',s.created_at,'hasChanges',public.care_summary_source_changes(s.document));
end $$;
commit;
