begin;
alter table public.staff_profiles add column default_minutes int not null default 30 check(default_minutes between 5 and 480);
create table public.schedule_rules (
 id uuid primary key, hospital_id uuid not null references public.hospitals,doctor_id uuid not null references public.doctors,
 weekday int not null check(weekday between 0 and 6), start_time time not null,end_time time not null,
 valid_from date not null, valid_until date,version int not null default 1,
 check(start_time<end_time),check(valid_until is null or valid_until>=valid_from)
);
create table public.schedule_exceptions (
 id uuid primary key,hospital_id uuid not null references public.hospitals,doctor_id uuid not null references public.doctors,
 day date not null,start_time time not null,end_time time not null,kind text not null check(kind in ('open','blocked')),
 reason text not null check(length(btrim(reason)) between 1 and 300),version int not null default 1,check(start_time<end_time)
);
create table public.schedule_appointments (
 id uuid primary key,hospital_id uuid not null references public.hospitals,doctor_id uuid not null references public.doctors,
 patient_id uuid not null references public.patients,kind text not null check(kind in ('scheduled','walk_in')),
 service_day date not null,starts_at timestamptz,ends_at timestamptz,
 state text not null default 'scheduled' check(state in ('scheduled','waiting','in_progress','attended','absent','left','cancelled')),
 room text not null default '' check(length(room)<=120),overbook boolean not null default false,
 reason text not null default '' check(length(reason)<=300),needs_rescheduling boolean not null default false,
 source_consultation_id uuid references public.consultations,consultation_id uuid unique references public.consultations,
 created_by uuid not null references auth.users,version int not null default 1,created_at timestamptz not null default now(),
 arrived_at timestamptz,started_at timestamptz,finished_at timestamptz,
 check((kind='scheduled' and starts_at is not null and ends_at>starts_at and ends_at<=starts_at+interval '8 hours') or (kind='walk_in' and starts_at is null and ends_at is null and not overbook))
);
create index schedule_day on public.schedule_appointments(hospital_id,service_day,doctor_id);
create index schedule_patient on public.schedule_appointments(patient_id,starts_at);
create unique index one_doctor_attending on public.schedule_appointments(doctor_id) where state='in_progress';
create unique index one_patient_attending on public.schedule_appointments(patient_id) where state='in_progress';
create table public.schedule_requests (
 id uuid primary key,hospital_id uuid not null references public.hospitals,patient_id uuid not null references public.patients,
 requester_id uuid not null references public.doctors,source_consultation_id uuid not null references public.consultations,
 due_date date not null,state text not null default 'pending' check(state in ('pending','in_progress','resolved','cancelled')),
 contact text not null default '' check(length(contact)<=300),appointment_id uuid unique references public.schedule_appointments,
 legacy_id uuid unique,legacy_schedule jsonb,version int not null default 1,created_at timestamptz not null default now()
);
create table public.schedule_operations (
 actor_id uuid references auth.users,operation_id uuid,request_hash text not null,response jsonb not null,
 primary key(actor_id,operation_id)
);
-- Imported references are review tasks, never silently converted to occupied slots.
insert into public.schedule_requests(id,hospital_id,patient_id,requester_id,source_consultation_id,due_date,legacy_id,legacy_schedule)
 select a.id,c.hospital_id,c.patient_id,a.doctor_id,a.consultation_id,a.date,a.id,jsonb_build_object('date',a.date,'time',a.time,'zone',a.zone,'status',a.status)
 from public.clinical_appointments a join public.consultations c on c.id=a.consultation_id
 where a.status<>'cancelada' and c.patient_id is not null;

do $$ declare t text; begin
 foreach t in array array['schedule_rules','schedule_exceptions','schedule_appointments','schedule_requests','schedule_operations'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
create function public.schedule_allowed(p_doctor uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(exists(select 1 from public.staff_profiles s where s.user_id=p_doctor and s.role='doctor' and s.hospital_id=public.current_hospital()) and (public.staff_role()='secretary' or p_doctor=auth.uid()),false)
$$;
create function public.schedule_in_hours(p_doctor uuid,p_start timestamptz,p_end timestamptz) returns boolean language sql stable security definer set search_path='' as $$
 with local as (select p_start at time zone h.zone a,p_end at time zone h.zone b from public.staff_profiles s join public.hospitals h on h.id=s.hospital_id where s.user_id=p_doctor)
 select coalesce((select a::date=b::date and (
 exists(select 1 from public.schedule_rules r where r.doctor_id=p_doctor and r.weekday=extract(dow from a) and a::date>=r.valid_from and (r.valid_until is null or a::date<=r.valid_until) and a::time>=r.start_time and b::time<=r.end_time)
 or exists(select 1 from public.schedule_exceptions e where e.doctor_id=p_doctor and e.kind='open' and e.day=a::date and a::time>=e.start_time and b::time<=e.end_time))
 and not exists(select 1 from public.schedule_exceptions e where e.doctor_id=p_doctor and e.kind='blocked' and e.day=a::date and a::time<e.end_time and b::time>e.start_time) from local),false)
$$;
create function public.schedule_read(p_day date,p_days int default 1,p_doctor uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h uuid:=public.current_hospital(); result jsonb;
begin
 if h is null then return '{"status":403}'; end if;
 if p_day is null or p_days not between 1 and 7 then return '{"status":400}'; end if;
 if p_doctor is not null and not public.schedule_allowed(p_doctor) then return '{"status":404}'; end if;
 select jsonb_build_object('status',200,'role',public.staff_role(),'userId',auth.uid(),'hospital',(select to_jsonb(x) from public.hospitals x where id=h),
 'doctors',coalesce((select jsonb_agg(jsonb_build_object('id',s.user_id,'name',s.name,'active',s.deactivated_at is null,'minutes',s.default_minutes) order by s.name) from public.staff_profiles s where s.hospital_id=h and s.role='doctor' and public.schedule_allowed(s.user_id)),'[]'),
 'rules',coalesce((select jsonb_agg(to_jsonb(r)) from public.schedule_rules r where hospital_id=h and public.schedule_allowed(doctor_id) and (p_doctor is null or doctor_id=p_doctor)),'[]'),
 'exceptions',coalesce((select jsonb_agg(to_jsonb(e)) from public.schedule_exceptions e where hospital_id=h and public.schedule_allowed(doctor_id) and (p_doctor is null or doctor_id=p_doctor) and day>=p_day and day<p_day+p_days),'[]'),
 'appointments',coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('patient_name',p.full_name,'patient_document',p.dni,'doctor_name',s.name,'needs_rescheduling',a.needs_rescheduling or s.deactivated_at is not null) order by a.service_day,a.starts_at nulls last,a.created_at)
 from public.schedule_appointments a join public.patients p on p.id=a.patient_id join public.staff_profiles s on s.user_id=a.doctor_id where a.hospital_id=h and public.schedule_allowed(a.doctor_id) and (p_doctor is null or a.doctor_id=p_doctor) and service_day>=p_day and service_day<p_day+p_days),'[]'),
 'requests',coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object('patient_name',p.full_name,'requester_name',s.name) order by r.due_date,r.id)
 from public.schedule_requests r join public.patients p on p.id=r.patient_id join public.staff_profiles s on s.user_id=r.requester_id
 where r.hospital_id=h and (public.staff_role()='secretary' or r.requester_id=auth.uid()) and r.state in ('pending','in_progress')),'[]')) into result;
 return result;
end $$;

create function public.schedule_slots(p_doctor uuid,p_day date,p_minutes int) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare z text; slots jsonb;
begin
 if not public.schedule_allowed(p_doctor) then return '{"status":404}'; end if;
 if p_minutes not between 5 and 480 or p_day is null then return '{"status":400}'; end if;
 select h.zone into z from public.hospitals h where h.id=public.current_hospital();
 select coalesce(jsonb_agg(jsonb_build_object('start',t,'label',to_char(t at time zone z,'HH24:MI')) order by t),'[]') into slots
 from generate_series(p_day::timestamp at time zone z,((p_day+1)::timestamp at time zone z)-interval '5 minutes',interval '5 minutes') t
 where t>=now() and public.schedule_in_hours(p_doctor,t,t+make_interval(mins=>p_minutes))
 and exists(select 1 from public.staff_profiles where user_id=p_doctor and deactivated_at is null)
 and not exists(select 1 from public.schedule_appointments a where a.doctor_id=p_doctor and state not in ('cancelled','absent','left') and starts_at<t+make_interval(mins=>p_minutes) and ends_at>t);
 return jsonb_build_object('status',200,'slots',slots);
end $$;

create function public.schedule_command(p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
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
  state:=d->>'state'; cid:=a.consultation_id;
  if state='waiting' then
   if a.state not in ('scheduled','absent','left') or a.service_day<>(now() at time zone z)::date then return '{"status":409,"code":"state_conflict"}'; end if;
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
-- Avoid variable/column ambiguity explicitly, and keep all mutations in the above hospital lock.
alter function public.voice_command(uuid,jsonb) rename to hospital_voice_command_internal;
revoke all on function public.hospital_voice_command_internal(uuid,jsonb) from public,anon,authenticated,service_role;
create function public.voice_command(p_id uuid,p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; item record;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(public.current_hospital()::text,930));
 result:=public.hospital_voice_command_internal(p_id,p_request);
 if result->>'status'='200' and p_request->>'kind'='finalize' then
  for item in update public.schedule_appointments set state='attended',finished_at=now(),version=version+1 where consultation_id=p_id and doctor_id=auth.uid() and state='in_progress' returning id,hospital_id loop
   insert into public.hospital_audit(hospital_id,actor_id,entity_id,action) values(item.hospital_id,auth.uid(),item.id,'attended_on_finalize');
  end loop;
 end if;
 return result;
end $$;
revoke all on function public.voice_command(uuid,jsonb) from public,anon,service_role;
grant execute on function public.voice_command(uuid,jsonb) to authenticated;
alter function public.clinical_command(uuid,jsonb) rename to hospital_clinical_command_internal;
revoke all on function public.hospital_clinical_command_internal(uuid,jsonb) from public,anon,authenticated,service_role;
create function public.clinical_command(p_id uuid,p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_request->>'kind'='appointment' then return '{"status":409,"code":"use_shared_schedule"}'; end if;
 return public.hospital_clinical_command_internal(p_id,p_request);
end $$;
revoke all on function public.clinical_command(uuid,jsonb) from public,anon,service_role;
grant execute on function public.clinical_command(uuid,jsonb) to authenticated;
revoke all on function public.schedule_in_hours(uuid,timestamptz,timestamptz),public.schedule_allowed(uuid) from public,anon,authenticated,service_role;
revoke all on function public.schedule_read(date,int,uuid),public.schedule_slots(uuid,date,int),public.schedule_command(jsonb) from public,anon,service_role;
grant execute on function public.schedule_read(date,int,uuid),public.schedule_slots(uuid,date,int),public.schedule_command(jsonb) to authenticated;
commit;
