-- No weekly rules means unrestricted hours; explicit absences still take precedence.
begin;
create or replace function public.schedule_in_hours(p_doctor uuid,p_start timestamptz,p_end timestamptz) returns boolean language sql stable security definer set search_path='' as $$
 with local as (select p_start at time zone h.zone a,p_end at time zone h.zone b from public.staff_profiles s join public.hospitals h on h.id=s.hospital_id where s.user_id=p_doctor)
 select coalesce((select b>a and a::date=b::date and (
 not exists(select 1 from public.schedule_rules r where r.doctor_id=p_doctor)
 or exists(select 1 from public.schedule_rules r where r.doctor_id=p_doctor and r.weekday=extract(dow from a) and a::date>=r.valid_from and (r.valid_until is null or a::date<=r.valid_until) and a::time>=r.start_time and b::time<=r.end_time)
 or exists(select 1 from public.schedule_exceptions e where e.doctor_id=p_doctor and e.kind='open' and e.day=a::date and a::time>=e.start_time and b::time<=e.end_time))
 and not exists(select 1 from public.schedule_exceptions e where e.doctor_id=p_doctor and e.kind='blocked' and e.day=a::date and a::time<e.end_time and b::time>e.start_time) from local),false)
$$;

-- Called only inside schedule_command's hospital lock, operation replay and audit boundary.
create function public.schedule_save_weekly(p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare doc uuid:=(p_data->>'doctorId')::uuid; h uuid:=public.current_hospital(); z text; before_rules jsonb; expected jsonb; actual jsonb; intervals jsonb:=p_data->'intervals';
begin
 if not public.schedule_allowed(doc) or not exists(select 1 from public.staff_profiles where user_id=doc and deactivated_at is null) then return '{"status":404}'; end if;
 if p_data->>'mode' is null or p_data->>'mode' not in ('weekly','unrestricted') or jsonb_typeof(intervals) is distinct from 'array' or jsonb_typeof(p_data->'expectedRules') is distinct from 'array' then return '{"status":400}'; end if;
 if jsonb_array_length(intervals)>56 or (p_data->>'mode'='weekly' and jsonb_array_length(intervals)=0) or (p_data->>'mode'='unrestricted' and jsonb_array_length(intervals)<>0) then return '{"status":400}'; end if;
 if exists(select 1 from jsonb_array_elements(intervals) x where jsonb_typeof(x) is distinct from 'object' or (x->>'weekday')::int not between 0 and 6 or x->>'weekday' is null or coalesce(x->>'from','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(x->>'until','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (x->>'from')::time>=(x->>'until')::time) then return '{"status":400}'; end if;
 if exists(select 1 from jsonb_array_elements(intervals) with ordinality a(x,n) join jsonb_array_elements(intervals) with ordinality b(x,n) on a.n<b.n and a.x->>'weekday'=b.x->>'weekday' and a.x->>'from'<b.x->>'until' and a.x->>'until'>b.x->>'from') then return '{"status":400,"code":"overlapping_hours"}'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'version',r.version) order by r.id),'[]'),coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]') into actual,before_rules from public.schedule_rules r where doctor_id=doc;
 select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'version',x.version) order by x.id),'[]') into expected from jsonb_to_recordset(p_data->'expectedRules') x(id uuid,version int);
 if actual<>expected then return '{"status":409,"code":"version_conflict"}'; end if;
 select zone into z from public.hospitals where id=h;
 delete from public.schedule_rules where doctor_id=doc;
 insert into public.schedule_rules(id,hospital_id,doctor_id,weekday,start_time,end_time,valid_from,version)
 select gen_random_uuid(),h,doc,(x->>'weekday')::int,(x->>'from')::time,(x->>'until')::time,(now() at time zone z)::date,1 from jsonb_array_elements(intervals) x;
 update public.schedule_appointments set needs_rescheduling=(not overbook and not public.schedule_in_hours(doc,starts_at,ends_at)) or exists(select 1 from public.schedule_exceptions e where e.doctor_id=doc and e.kind='blocked' and e.day=service_day and (starts_at at time zone z)::time<e.end_time and (ends_at at time zone z)::time>e.start_time),version=version+1 where doctor_id=doc and state in ('scheduled','waiting') and starts_at>=now();
 insert into public.hospital_audit(hospital_id,actor_id,entity_id,action,details) values(h,auth.uid(),doc,'weekly_hours_changed',jsonb_build_object('before',before_rules,'mode',p_data->>'mode','intervals',intervals));
 return '{"status":200}';
end $$;
revoke all on function public.schedule_save_weekly(jsonb) from public,anon,authenticated,service_role;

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
 elsif k='weekly_hours' then
  response:=public.schedule_save_weekly(d);
  if response->>'status'<>'200' then return response; end if;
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

create or replace function public.schedule_impact(p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; response jsonb;
begin
 if p_request->>'kind' not in ('rule','exception','remove_rule','remove_exception','weekly_hours') then return '{"status":400}'; end if;
 begin
  result:=public.schedule_command(p_request);
  if result->>'status'<>'200' then return result; end if;
  select jsonb_build_object('status',200,'total',count(*),'affected',coalesce(jsonb_agg(jsonb_build_object('id',a.id,'patient',p.full_name,'day',a.service_day,'start',a.starts_at)),'[]')) into response
  from public.schedule_appointments a join public.patients p on p.id=a.patient_id
  where a.hospital_id=public.current_hospital() and a.doctor_id=(p_request->'data'->>'doctorId')::uuid and a.needs_rescheduling and a.state in ('scheduled','waiting') and a.starts_at>=now();
  raise exception using errcode='P9301',message='rollback preview';
 exception when sqlstate 'P9301' then return response;
 end;
end $$;
revoke all on function public.schedule_impact(jsonb) from public,anon,service_role;
grant execute on function public.schedule_impact(jsonb) to authenticated;

commit;
