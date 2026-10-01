begin;
-- Patient mutations must use the versioned administrative RPC, including doctors.
revoke insert,update on public.patients from authenticated;
drop function public.schedule_slots(uuid,date,int);
create or replace function public.schedule_slots(p_doctor uuid,p_day date,p_minutes int,p_exclude uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare z text; slots jsonb;
begin
 if not public.schedule_allowed(p_doctor) then return '{"status":404}'; end if;
 if p_exclude is not null and not exists(select 1 from public.schedule_appointments where id=p_exclude and hospital_id=public.current_hospital() and public.schedule_allowed(doctor_id)) then return '{"status":404}'; end if;
 if p_minutes not between 5 and 480 or p_day is null then return '{"status":400}'; end if;
 select h.zone into z from public.hospitals h where h.id=public.current_hospital();
 select coalesce(jsonb_agg(jsonb_build_object('start',t,'label',to_char(t at time zone z,'HH24:MI')) order by t),'[]') into slots
 from generate_series(p_day::timestamp at time zone z,((p_day+1)::timestamp at time zone z)-interval '5 minutes',interval '5 minutes') t
 where t>=now() and public.schedule_in_hours(p_doctor,t,t+make_interval(mins=>p_minutes))
 and exists(select 1 from public.staff_profiles where user_id=p_doctor and deactivated_at is null)
 and not exists(select 1 from public.schedule_appointments a where a.doctor_id=p_doctor and (p_exclude is null or a.id<>p_exclude) and state not in ('cancelled','absent','left') and starts_at<t+make_interval(mins=>p_minutes) and ends_at>t);
 return jsonb_build_object('status',200,'slots',slots);
end $$;


revoke all on function public.schedule_slots(uuid,date,int,uuid) from public,anon,service_role;
grant execute on function public.schedule_slots(uuid,date,int,uuid) to authenticated;
create or replace function public.consultation_appointment(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('appointment',(select jsonb_build_object('id',a.id,'version',a.version,'state',a.state) from public.schedule_appointments a where a.consultation_id=c.id and a.doctor_id=auth.uid()),
 'waiting',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'version',a.version,'label',case when a.starts_at is null then 'Llegada sin turno' else to_char(a.starts_at at time zone h.zone,'HH24:MI') end))
 from public.schedule_appointments a join public.hospitals h on h.id=a.hospital_id where a.patient_id=c.patient_id and a.doctor_id=auth.uid() and a.state='waiting' and a.consultation_id is null and a.service_day=(now() at time zone h.zone)::date),'[]'))
 from public.consultations c where c.id=p_id and c.doctor_id=auth.uid() and c.hospital_id=public.current_hospital() and public.clinical_active()
$$;

create function public.personal_patient_metrics(p_after uuid default null,p_since timestamptz default null) returns setof jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',p.id,'gender',p.gender,'birth_date',p.birth_date,'age',p.age,'created_at',p.created_at)
 from public.patients p where public.clinical_active() and (p.doctor_id=auth.uid() or exists(select 1 from public.consultations c where c.patient_id=p.id and c.doctor_id=auth.uid()))
 and (p_after is null or p.id>p_after) and (p_since is null or p.created_at>=p_since) order by p.id limit 500
$$;
revoke all on function public.personal_patient_metrics(uuid,timestamptz) from public,anon,service_role;
grant execute on function public.personal_patient_metrics(uuid,timestamptz) to authenticated;
create or replace function public.schedule_command(p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
<<cmd>>
declare h uuid:=public.current_hospital(); role text:=public.staff_role(); k text:=p_request->>'kind'; d jsonb:=p_request->'data';
 op uuid:=(p_request->>'operationId')::uuid; eid uuid:=(d->>'id')::uuid; old public.schedule_appointments%rowtype; a public.schedule_appointments%rowtype;
 req public.schedule_requests%rowtype; prev public.schedule_operations%rowtype; response jsonb; hid uuid; doc uuid; pid uuid; z text;
 day date; st timestamptz; en timestamptz; ver int; minute int; state text; reason text:=coalesce(d->>'reason',''); hash text; cid uuid;
begin
 if h is null then return '{"status":403}'; end if;
 if op is null or eid is null or jsonb_typeof(d)<>'object' then return '{"status":400}'; end if;
 -- Serialize administrative mutations per hospital, including vacancy checks and closures.
 -- This deliberately favors correctness over throughput at the current scale.
 perform pg_advisory_xact_lock(hashtextextended(h::text,930));
 hash:=encode(sha256(convert_to(p_request::text,'UTF8')),'hex');
 select * into prev from public.schedule_operations where actor_id=auth.uid() and operation_id=op;
 if found then
  if prev.request_hash<>hash then return '{"status":409,"code":"operation_mismatch"}'; end if;
  return prev.response;
 end if;
 select zone into z from public.hospitals where id=h;
 if k in ('appointment','walk_in') then
  select * into old from public.schedule_appointments where id=eid for update;
  if found then
   if old.hospital_id<>h or not public.schedule_allowed(old.doctor_id) then return '{"status":404}'; end if;
   if old.version<>coalesce((d->>'version')::int,-1) or old.state not in ('scheduled','waiting') or old.consultation_id is not null then return '{"status":409,"code":"version_conflict"}'; end if;
   if old.kind='walk_in' then return '{"status":409,"code":"state_conflict"}'; end if;
   if length(btrim(reason))=0 then return '{"status":400,"code":"reason_required"}'; end if;
  elsif coalesce((d->>'version')::int,0)<>0 then return '{"status":409}'; end if;
  doc:=(d->>'doctorId')::uuid; pid:=(d->>'patientId')::uuid;
  if not public.schedule_allowed(doc) or not exists(select 1 from public.staff_profiles where user_id=doc and deactivated_at is null) or not exists(select 1 from public.patients where id=pid and hospital_id=h) then return '{"status":404}'; end if;
  if old.id is not null and old.patient_id<>pid then return '{"status":409,"code":"patient_immutable"}'; end if;
  if nullif(d->>'sourceConsultationId','') is not null and not exists(select 1 from public.consultations c where c.id=(d->>'sourceConsultationId')::uuid and c.doctor_id=auth.uid() and c.patient_id=pid and c.hospital_id=h and exists(select 1 from public.voice_revisions where consultation_id=c.id)) then return '{"status":404}'; end if;
  if k='walk_in' then
   day:=(now() at time zone z)::date;
   if exists(select 1 from public.schedule_appointments where hospital_id=h and patient_id=pid and service_day=day and schedule_appointments.state in ('waiting','in_progress')) then return '{"status":409,"code":"already_waiting"}'; end if;
   if exists(select 1 from public.schedule_appointments where doctor_id=doc and patient_id=pid and service_day=day and schedule_appointments.state='scheduled') then return '{"status":409,"code":"existing_booking"}'; end if;
  else
   st:=case when d ? 'localStart' then (d->>'localStart')::timestamp at time zone z else (d->>'start')::timestamptz end; minute:=(d->>'minutes')::int; en:=st+make_interval(mins=>minute); day:=(st at time zone z)::date;
   if st is null or st<now() or minute is null or minute not between 5 and 480 or (en at time zone z)::date<>day then return '{"status":400,"code":"invalid_time"}'; end if;
   if exists(select 1 from public.schedule_exceptions where doctor_id=doc and kind='blocked' and schedule_exceptions.day=cmd.day and start_time<(en at time zone z)::time and end_time>(st at time zone z)::time) then return '{"status":409,"code":"blocked"}'; end if;
   if coalesce((d->>'overbook')::boolean,false) then
    if role<>'doctor' or doc<>auth.uid() or length(btrim(reason))=0 then return '{"status":403}'; end if;
   else
    if not public.schedule_in_hours(doc,st,en) then return '{"status":409,"code":"outside_hours"}'; end if;
    if exists(select 1 from public.schedule_appointments where doctor_id=doc and id<>eid and schedule_appointments.state not in ('cancelled','absent','left') and starts_at<en and ends_at>st) then return '{"status":409,"code":"slot_taken"}'; end if;
   end if;
   if exists(select 1 from public.schedule_appointments where patient_id=pid and id<>eid and schedule_appointments.state not in ('cancelled','absent','left') and starts_at<en and ends_at>st) then return '{"status":409,"code":"patient_overlap"}'; end if;
  end if;
  if nullif(d->>'requestId','') is not null then
   select * into req from public.schedule_requests where id=(d->>'requestId')::uuid and hospital_id=h for update;
   if not found or req.patient_id<>pid or (role<>'secretary' and req.requester_id<>auth.uid()) then return '{"status":404}'; end if;
   if req.state not in ('pending','in_progress') or req.version<>coalesce((d->>'requestVersion')::int,-1) then return '{"status":409,"code":"version_conflict"}'; end if;
   if req.requester_id<>doc and btrim(reason)='' then return '{"status":400,"code":"reason_required"}'; end if;
  end if;
  if req.id is null and nullif(d->>'sourceConsultationId','') is not null then
   select * into req from public.schedule_requests where source_consultation_id=(d->>'sourceConsultationId')::uuid and hospital_id=h and schedule_requests.state in ('pending','in_progress') for update;
  end if;
  if coalesce(req.source_consultation_id,(d->>'sourceConsultationId')::uuid) is not null and exists(select 1 from public.schedule_appointments x where x.id<>eid and x.source_consultation_id=coalesce(req.source_consultation_id,(d->>'sourceConsultationId')::uuid) and x.state in ('scheduled','waiting','in_progress')) then return '{"status":409,"code":"followup_exists"}'; end if;
  if old.id is null then
   insert into public.schedule_appointments(id,hospital_id,doctor_id,patient_id,kind,service_day,starts_at,ends_at,state,room,overbook,reason,source_consultation_id,created_by,arrived_at)
    values(eid,h,doc,pid,case when k='walk_in' then 'walk_in' else 'scheduled' end,day,st,en,case when k='walk_in' then 'waiting' else 'scheduled' end,coalesce(d->>'room',''),coalesce((d->>'overbook')::boolean,false),reason,coalesce(req.source_consultation_id,(d->>'sourceConsultationId')::uuid),auth.uid(),case when k='walk_in' then now() end) returning * into a;
  else
   update public.schedule_appointments set doctor_id=doc,service_day=day,starts_at=st,ends_at=en,state='scheduled',arrived_at=null,room=coalesce(d->>'room',''),overbook=coalesce((d->>'overbook')::boolean,false),reason=cmd.reason,needs_rescheduling=false,version=version+1 where id=eid returning * into a;
  end if;
  if req.id is not null then update public.schedule_requests set appointment_id=eid,state='resolved',version=version+1 where id=req.id; end if;
  response:=jsonb_build_object('status',200,'appointment',to_jsonb(a));
 elsif k='status' then
  select * into a from public.schedule_appointments where id=eid and hospital_id=h for update;
  if not found or not public.schedule_allowed(a.doctor_id) then return '{"status":404}'; end if;
  if a.version<>coalesce((d->>'version')::int,-1) then return '{"status":409,"code":"version_conflict"}'; end if;
  old:=a; state:=d->>'state'; cid:=a.consultation_id;
  if state='waiting' then
   if a.state not in ('scheduled','absent','left') or a.service_day<>(now() at time zone z)::date then return '{"status":409,"code":"state_conflict"}'; end if;
   if a.state in ('absent','left') and not a.overbook and exists(select 1 from public.schedule_appointments x where x.id<>eid and x.doctor_id=a.doctor_id and x.state not in ('cancelled','absent','left') and x.starts_at<a.ends_at and x.ends_at>a.starts_at) then return '{"status":409,"code":"slot_taken"}'; end if;
   if a.state<>'scheduled' and btrim(reason)='' then return '{"status":400,"code":"reason_required"}'; end if;
   if exists(select 1 from public.schedule_appointments x where x.id<>eid and x.patient_id=a.patient_id and (x.state in ('waiting','in_progress') or (a.starts_at is not null and x.state not in ('cancelled','absent','left') and x.starts_at<a.ends_at and x.ends_at>a.starts_at))) then return '{"status":409,"code":"patient_overlap"}'; end if;
  elsif state='in_progress' then
   if role<>'doctor' or a.doctor_id<>auth.uid() then return '{"status":403}'; end if;
   if a.state<>'waiting' or a.service_day<>(now() at time zone z)::date then return '{"status":409,"code":"state_conflict"}'; end if;
   if exists(select 1 from public.schedule_appointments where schedule_appointments.state='in_progress' and (doctor_id=a.doctor_id or patient_id=a.patient_id)) then return '{"status":409,"code":"attention_active"}'; end if;
   if nullif(d->>'consultationId','') is not null then
    cid:=(d->>'consultationId')::uuid;
    if not exists(select 1 from public.consultations c where c.id=cid and c.doctor_id=auth.uid() and c.patient_id=a.patient_id and c.status='draft' and c.hospital_id=h) or exists(select 1 from public.schedule_appointments where consultation_id=cid and id<>eid) then return '{"status":404}'; end if;
   elsif cid is null then
    cid:=gen_random_uuid(); response:=public.voice_start(cid,a.patient_id);
    if response->>'status'<>'200' then return response; end if;
   end if;
  elsif state='attended' then
   if role<>'doctor' or a.doctor_id<>auth.uid() then return '{"status":403}'; end if;
   if a.state<>'in_progress' then return '{"status":409,"code":"state_conflict"}'; end if;
  elsif state='absent' then
   if a.state<>'scheduled' or a.starts_at>now() then return '{"status":409,"code":"state_conflict"}'; end if;
  elsif state='left' then
   if a.state<>'waiting' then return '{"status":409,"code":"state_conflict"}'; end if;
  elsif state='cancelled' then
   if a.state not in ('scheduled','waiting') or a.consultation_id is not null then return '{"status":409,"code":"state_conflict"}'; end if;
   if btrim(reason)='' then return '{"status":400,"code":"reason_required"}'; end if;
  else return '{"status":400}'; end if;
  update public.schedule_appointments set state=cmd.state,reason=cmd.reason,consultation_id=cid,version=version+1,
   arrived_at=case when cmd.state='waiting' then now() else arrived_at end,
   started_at=case when cmd.state='in_progress' then now() else started_at end,
   finished_at=case when cmd.state='attended' then now() else finished_at end where id=eid returning * into a;
  if state in ('cancelled','absent','left') then update public.schedule_requests set state='pending',appointment_id=null,version=version+1 where appointment_id=eid and schedule_requests.state='resolved'; end if;
  response:=jsonb_build_object('status',200,'appointment',to_jsonb(a));
 elsif k in ('rule','exception','remove_rule','remove_exception','duration') then
  doc:=(d->>'doctorId')::uuid;
  if not public.schedule_allowed(doc) then return '{"status":404}'; end if;
  if k='duration' then
   minute:=(d->>'minutes')::int;
   if minute is null or minute not between 5 and 480 then return '{"status":400}'; end if;
   update public.staff_profiles set default_minutes=minute where user_id=doc;
  elsif k in ('rule','remove_rule') then
   select version,hospital_id,doctor_id into ver,hid,pid from public.schedule_rules where id=eid for update;
   if ver is not null and (hid<>h or pid<>doc) then return '{"status":404}'; end if;
   if coalesce(ver,0)<>coalesce((d->>'version')::int,0) then return '{"status":409,"code":"version_conflict"}'; end if;
   if k='remove_rule' then delete from public.schedule_rules where id=eid;
   else
    insert into public.schedule_rules values(eid,h,doc,(d->>'weekday')::int,(d->>'from')::time,(d->>'until')::time,(d->>'validFrom')::date,nullif(d->>'validUntil','')::date,coalesce(ver,0)+1)
    on conflict(id) do update set weekday=excluded.weekday,start_time=excluded.start_time,end_time=excluded.end_time,valid_from=excluded.valid_from,valid_until=excluded.valid_until,version=excluded.version;
   end if;
  else
   select version,hospital_id,doctor_id into ver,hid,pid from public.schedule_exceptions where id=eid for update;
   if ver is not null and (hid<>h or pid<>doc) then return '{"status":404}'; end if;
   if coalesce(ver,0)<>coalesce((d->>'version')::int,0) then return '{"status":409,"code":"version_conflict"}'; end if;
   if k='remove_exception' then delete from public.schedule_exceptions where id=eid;
   else
    insert into public.schedule_exceptions values(eid,h,doc,(d->>'day')::date,(d->>'from')::time,(d->>'until')::time,d->>'type',reason,coalesce(ver,0)+1)
    on conflict(id) do update set day=excluded.day,start_time=excluded.start_time,end_time=excluded.end_time,kind=excluded.kind,reason=excluded.reason,version=excluded.version;
   end if;
  end if;
  update public.schedule_appointments set needs_rescheduling=(not overbook and not public.schedule_in_hours(doc,starts_at,ends_at)) or exists(select 1 from public.schedule_exceptions e where e.doctor_id=doc and e.kind='blocked' and e.day=service_day and (starts_at at time zone z)::time<e.end_time and (ends_at at time zone z)::time>e.start_time),version=version+1 where doctor_id=doc and schedule_appointments.state in ('scheduled','waiting') and starts_at>=now();
  response:='{"status":200}';
 elsif k='request' then
  if role<>'doctor' then return '{"status":403}'; end if;
  select patient_id into pid from public.consultations c where c.id=(d->>'consultationId')::uuid and c.doctor_id=auth.uid() and c.hospital_id=h and exists(select 1 from public.voice_revisions where consultation_id=c.id);
  if pid is null then return '{"status":404}'; end if;
  if exists(select 1 from public.schedule_appointments x where x.source_consultation_id=(d->>'consultationId')::uuid and x.state in ('scheduled','waiting','in_progress')) then return '{"status":409,"code":"followup_exists"}'; end if;
  if exists(select 1 from public.schedule_requests where source_consultation_id=(d->>'consultationId')::uuid and schedule_requests.state in ('pending','in_progress')) then return '{"status":409,"code":"request_exists"}'; end if;
  insert into public.schedule_requests(id,hospital_id,patient_id,requester_id,source_consultation_id,due_date) values(eid,h,pid,auth.uid(),(d->>'consultationId')::uuid,(d->>'dueDate')::date);
  response:='{"status":200}';
 elsif k='request_status' then
  select * into req from public.schedule_requests where id=eid and hospital_id=h for update;
  if not found or (role<>'secretary' and req.requester_id<>auth.uid()) then return '{"status":404}'; end if;
  if req.version<>coalesce((d->>'version')::int,-1) or req.state not in ('pending','in_progress') then return '{"status":409,"code":"version_conflict"}'; end if;
  if d->>'state' not in ('pending','in_progress','cancelled') then return '{"status":400}'; end if;
  update public.schedule_requests set state=d->>'state',contact=coalesce(d->>'contact',''),version=version+1 where id=eid;
  response:='{"status":200}';
 else return '{"status":400}'; end if;
 insert into public.hospital_audit(hospital_id,actor_id,entity_id,action,details) values(h,auth.uid(),eid,k,jsonb_build_object('before',case when old.id is not null then to_jsonb(old) end,'after',case when a.id is not null then to_jsonb(a) else d end));
 insert into public.schedule_operations values(auth.uid(),op,hash,response);
 return response;
exception when invalid_text_representation or datetime_field_overflow or check_violation or not_null_violation then return '{"status":400}';
 when unique_violation then return '{"status":409,"code":"conflict"}';
end $$;

CREATE OR REPLACE FUNCTION public.patient_directory(p_query text, p_filter text, p_sort text, p_day date, p_before timestamp with time zone, p_pending text[], p_cursor jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE sql SECURITY DEFINER
 STABLE
 SET search_path TO 'public'
AS $function$
with own as materialized (
  select id, full_name, first_name, last_name, dni, document_type, document_country, birth_date, age,
    coverage, coverage_status, created_at
  from public.patients where hospital_id = public.current_hospital()
), counts as (
  select patient_id, count(*) filter (where status::text = any(p_pending)) as pending_count,
    bool_or(follow_up_required = true and follow_up_date >= p_day) as has_followup
  from public.consultations where public.clinical_active() and doctor_id = auth.uid() and created_at <= p_before
  group by patient_id
), latest as (
  select distinct on (patient_id) patient_id, id, created_at, case when doctor_id=auth.uid() then status else 'validated'::public.consultation_status end status
  from public.consultations where public.clinical_active() and hospital_id=public.current_hospital() and (doctor_id=auth.uid() or exists(select 1 from public.voice_revisions vr where vr.consultation_id=consultations.id)) and created_at <= p_before
  order by patient_id, created_at desc, id desc
), filtered as materialized (
  select p.*, coalesce(c.pending_count,0) as pending_count,
    case when l.id is not null then jsonb_build_object('id',l.id,'created_at',l.created_at,'status',l.status) end as latest,
    case when p_sort = 'recent' then p.created_at else l.created_at end as sort_date,
    nullif(lower(btrim(coalesce(p.full_name, concat_ws(' ',p.first_name,p.last_name)))), '') collate "C" as sort_name
  from own p left join counts c on c.patient_id = p.id left join latest l on l.patient_id = p.id
  where p.created_at <= p_before
    and (p_filter = 'all' or (p_filter = 'pending' and c.pending_count > 0)
      or (p_filter = 'followup' and c.has_followup))
    and (p_query = '' or strpos(lower(coalesce(p.full_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.first_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.last_name,'')),lower(p_query)) > 0
      or strpos(lower(coalesce(p.dni,'')),lower(p_query)) > 0)
), page as (
  select * from filtered f where p_cursor is null or
    case when p_sort = 'name' then
      ((p_cursor->>'name') is not null and (f.sort_name > (p_cursor->>'name') collate "C" or f.sort_name is null))
      or (f.sort_name is not distinct from (p_cursor->>'name') collate "C" and f.id > (p_cursor->>'id')::uuid)
    else
      ((p_cursor->>'date') is not null and (f.sort_date < (p_cursor->>'date')::timestamptz or f.sort_date is null))
      or (f.sort_date is not distinct from (p_cursor->>'date')::timestamptz and f.id > (p_cursor->>'id')::uuid)
    end
  order by case when p_sort = 'name' then sort_name end collate "C" asc nulls last,
    case when p_sort <> 'name' then sort_date end desc nulls last, id asc
  limit 11
)
select jsonb_build_object('total', (select count(*) from own),
  'filtered', (select count(*) from filtered),
  'patients', coalesce((select jsonb_agg(to_jsonb(page) order by
    case when p_sort = 'name' then sort_name end collate "C" asc nulls last,
    case when p_sort <> 'name' then sort_date end desc nulls last, id asc) from page),'[]'::jsonb));
$function$;


commit;
