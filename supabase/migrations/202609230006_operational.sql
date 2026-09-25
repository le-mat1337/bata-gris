create table public.clinical_episodes(id uuid primary key,doctor_id uuid not null references public.doctors(id),patient_id uuid not null references public.patients(id),procedure text not null,procedure_date date,status text not null check(status in ('abierto','cerrado')),version int not null default 1,created_at timestamptz not null default clock_timestamp());
create table public.clinical_episode_links(consultation_id uuid references public.consultations(id),episode_id uuid references public.clinical_episodes(id),doctor_id uuid not null references public.doctors(id),primary key(consultation_id,episode_id));
create table public.clinical_closures(id uuid primary key,consultation_id uuid not null references public.consultations(id),doctor_id uuid not null references public.doctors(id),version int not null,validated_at timestamptz not null,indications text not null,alarms text not null,follow_up text not null,documents jsonb not null,created_at timestamptz not null default clock_timestamp(),unique(consultation_id,version));
create table public.clinical_appointments(id uuid primary key,consultation_id uuid not null references public.consultations(id),doctor_id uuid not null references public.doctors(id),date date not null,time time,zone text not null,instant timestamptz,status text not null check(status in ('propuesta','confirmada_por_medico','cancelada')),version int not null,check(time is not null or (instant is null and status<>'confirmada_por_medico')));
create table public.clinical_caregivers(id uuid primary key,patient_id uuid not null references public.patients(id),doctor_id uuid not null references public.doctors(id),name text not null,relationship text not null,email text not null,scope jsonb not null,authorization_record text not null,authorized_at timestamptz not null default clock_timestamp(),revoked_at timestamptz);
create table public.clinical_tasks(id uuid primary key,consultation_id uuid not null references public.consultations(id),doctor_id uuid not null references public.doctors(id),due_date date not null,text text not null,status text not null check(status in ('pendiente','completada','cancelada')),version int not null);
create table public.clinical_outbox(id uuid primary key,consultation_id uuid not null references public.consultations(id),doctor_id uuid not null references public.doctors(id),closure_id uuid not null references public.clinical_closures(id),caregiver_id uuid references public.clinical_caregivers(id),destination text not null,correction_reason text not null,payload jsonb not null,provider_key uuid not null unique,status text not null check(status in ('pendiente','aceptado_por_proveedor','entregado','fallido','incierto')),created_at timestamptz not null default clock_timestamp(),unique(closure_id,destination));
create table public.clinical_delivery_events(id bigint generated always as identity primary key,message_id uuid not null references public.clinical_outbox(id),doctor_id uuid not null references public.doctors(id),status text not null,created_at timestamptz not null default clock_timestamp());
create table public.clinical_operations(doctor_id uuid references public.doctors(id),operation_id uuid,consultation_id uuid references public.consultations(id),request jsonb not null,response jsonb not null,primary key(doctor_id,operation_id));
create table public.clinical_runtime(id boolean primary key default true check(id),simulation_enabled boolean not null default false,verification_secret_hash text);
insert into public.clinical_runtime(id) values(true);
alter table public.clinical_runtime enable row level security;
revoke all on public.clinical_runtime from public,anon,authenticated,service_role;
-- Entidades propias, con escritura exclusivamente por RPC. No exponer cuerpos en auditoría técnica.
do $$ declare t text; begin
 foreach t in array array['clinical_episodes','clinical_episode_links','clinical_closures','clinical_appointments','clinical_caregivers','clinical_tasks','clinical_outbox','clinical_delivery_events','clinical_operations'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 if t<>'clinical_operations' then
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy owner_read on public.%I for select to authenticated using(doctor_id=auth.uid() and public.clinical_active())',t);
 end if;
 end loop;
end $$;
create index clinical_episodes_patient on public.clinical_episodes(doctor_id,patient_id,created_at);
create index clinical_tasks_consultation on public.clinical_tasks(doctor_id,consultation_id,due_date);
create index clinical_appointments_consultation on public.clinical_appointments(doctor_id,consultation_id,date);
create index clinical_outbox_consultation on public.clinical_outbox(doctor_id,consultation_id,created_at);

create function public.clinical_operational_read(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.consultations%rowtype;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 select * into c from public.consultations where id=p_id and doctor_id=auth.uid();
 if not found then return '{"status":404}'; end if;
 return jsonb_build_object('status',200,'patientId',c.patient_id,'patientEmail',(select email from public.patients where id=c.patient_id and doctor_id=auth.uid()),
 'episodes',coalesce((select jsonb_agg(to_jsonb(e)||jsonb_build_object('linked',exists(select 1 from public.clinical_episode_links l where l.consultation_id=p_id and l.episode_id=e.id)) order by e.created_at desc) from public.clinical_episodes e where e.patient_id=c.patient_id and e.doctor_id=auth.uid()),'[]'),
 'closures',coalesce((select jsonb_agg(to_jsonb(x) order by version desc) from public.clinical_closures x where consultation_id=p_id and doctor_id=auth.uid()),'[]'),
 'appointments',coalesce((select jsonb_agg(to_jsonb(x) order by date) from public.clinical_appointments x where consultation_id=p_id and doctor_id=auth.uid()),'[]'),
 'caregivers',coalesce((select jsonb_agg(to_jsonb(x) order by authorized_at desc) from public.clinical_caregivers x where patient_id=c.patient_id and doctor_id=auth.uid()),'[]'),
 'tasks',coalesce((select jsonb_agg(to_jsonb(x) order by due_date) from public.clinical_tasks x where consultation_id=p_id and doctor_id=auth.uid()),'[]'),
 'messages',coalesce((select jsonb_agg(to_jsonb(x)-'payload' order by created_at desc) from public.clinical_outbox x where consultation_id=p_id and doctor_id=auth.uid()),'[]'),
 'events',coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from public.clinical_delivery_events e join public.clinical_outbox o on o.id=e.message_id where o.consultation_id=p_id and e.doctor_id=auth.uid()),'[]'));
end $$;
revoke all on function public.clinical_operational_read(uuid) from public,anon,service_role;
grant execute on function public.clinical_operational_read(uuid) to authenticated;

create function public.clinical_command(p_id uuid,p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.consultations%rowtype; prior public.clinical_operations%rowtype; d jsonb:=p_request->'data'; kind text:=p_request->>'kind'; op uuid; eid uuid; v int; result jsonb; row_value jsonb; e public.clinical_episodes%rowtype; caregiver public.clinical_caregivers%rowtype; closing public.clinical_closures%rowtype; msg public.clinical_outbox%rowtype; target text; delivery text;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 select * into c from public.consultations where id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 if not public.clinical_result_available() then return '{"status":503}'; end if;
 if not public.clinical_command_valid(p_request) then return '{"status":400}'; end if;
 op:=(d->>'operationId')::uuid;
 select * into prior from public.clinical_operations where doctor_id=auth.uid() and operation_id=op;
 if found then
  if prior.consultation_id<>p_id or prior.request<>p_request then return '{"status":409}'; end if;
  return prior.response;
 end if;
 if kind<>'episode' and c.status<>'validated' then return '{"status":409}'; end if;
 if c.patient_id is not null and not exists(select 1 from public.patients where id=c.patient_id and doctor_id=auth.uid()) then return '{"status":404}'; end if;
 if kind='episode' then
  if c.patient_id is null then return '{"status":400}'; end if;
  if d->>'action'='create' then
   if d->>'date' is not null and not public.clinical_date_valid(d->>'date') then return '{"status":400}'; end if;
   insert into public.clinical_episodes(id,doctor_id,patient_id,procedure,procedure_date,status) values(op,auth.uid(),c.patient_id,d->>'procedure',(d->>'date')::date,'abierto') returning to_jsonb(clinical_episodes.*) into row_value;
  else
   select * into e from public.clinical_episodes where id=(d->>'episodeId')::uuid and doctor_id=auth.uid() and patient_id=c.patient_id for update;
   if not found then return '{"status":404}'; end if;
   if d->>'action'='status' then
    if e.version<>(d->>'version')::int then return '{"status":409}'; end if;
    update public.clinical_episodes set status=d->>'status',version=version+1 where id=e.id returning to_jsonb(clinical_episodes.*) into row_value;
   elsif (d->>'linked')::boolean then
    insert into public.clinical_episode_links values(p_id,e.id,auth.uid()) on conflict do nothing;
   else delete from public.clinical_episode_links where consultation_id=p_id and episode_id=e.id; end if;
  end if;
 elsif kind='closure' then
  select coalesce(max(version),0) into v from public.clinical_closures where consultation_id=p_id;
  if v<>(d->>'expectedVersion')::int then return '{"status":409}'; end if;
  if (select count(distinct x) from jsonb_array_elements_text(d->'documents') x)<>jsonb_array_length(d->'documents') then return '{"status":400}'; end if;
  insert into public.clinical_closures(id,consultation_id,doctor_id,version,validated_at,indications,alarms,follow_up,documents) values(op,p_id,auth.uid(),v+1,c.validated_at,d->>'indications',d->>'alarms',d->>'followUp',d->'documents') returning to_jsonb(clinical_closures.*) into row_value;
 elsif kind='appointment' then
  if not public.clinical_date_valid(d->>'date') or not exists(select 1 from pg_catalog.pg_timezone_names where name=d->>'zone') or (d->>'time' is not null and d->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') or (d->>'time' is null and d->>'status'='confirmada_por_medico') then return '{"status":400}'; end if;
  eid:=(d->>'id')::uuid;
  select version into v from public.clinical_appointments where id=eid and consultation_id=p_id and doctor_id=auth.uid();
  if coalesce(v,0)<>(d->>'version')::int then return '{"status":409}'; end if;
  if v is null then
   insert into public.clinical_appointments values(eid,p_id,auth.uid(),(d->>'date')::date,(d->>'time')::time,d->>'zone',case when d->>'time' is null then null else ((d->>'date')||' '||(d->>'time'))::timestamp at time zone (d->>'zone') end,d->>'status',1) returning to_jsonb(clinical_appointments.*) into row_value;
  else
   update public.clinical_appointments set date=(d->>'date')::date,time=(d->>'time')::time,zone=d->>'zone',instant=case when d->>'time' is null then null else ((d->>'date')||' '||(d->>'time'))::timestamp at time zone (d->>'zone') end,status=d->>'status',version=v+1 where id=eid returning to_jsonb(clinical_appointments.*) into row_value;
  end if;
 elsif kind='caregiver' then
  if c.patient_id is null then return '{"status":400}'; end if;
  if d->>'action'='authorize' then
   insert into public.clinical_caregivers(id,patient_id,doctor_id,name,relationship,email,scope,authorization_record) values((d->>'id')::uuid,c.patient_id,auth.uid(),d->>'name',d->>'relationship',d->>'email',d->'scope',d->>'authorization') returning to_jsonb(clinical_caregivers.*) into row_value;
  else
   update public.clinical_caregivers set revoked_at=coalesce(revoked_at,clock_timestamp()) where id=(d->>'id')::uuid and patient_id=c.patient_id and doctor_id=auth.uid() returning to_jsonb(clinical_caregivers.*) into row_value;
   if not found then return '{"status":404}'; end if;
  end if;
 elsif kind='task' then
  if not public.clinical_date_valid(d->>'dueDate') then return '{"status":400}'; end if;
  eid:=(d->>'id')::uuid;
  select version into v from public.clinical_tasks where id=eid and consultation_id=p_id and doctor_id=auth.uid();
  if coalesce(v,0)<>(d->>'version')::int then return '{"status":409}'; end if;
  if v is null then insert into public.clinical_tasks values(eid,p_id,auth.uid(),(d->>'dueDate')::date,d->>'text',d->>'status',1) returning to_jsonb(clinical_tasks.*) into row_value;
  else update public.clinical_tasks set due_date=(d->>'dueDate')::date,text=d->>'text',status=d->>'status',version=v+1 where id=eid returning to_jsonb(clinical_tasks.*) into row_value; end if;
 elsif kind='message' then
  if not (select simulation_enabled from public.clinical_runtime where id) then return '{"status":503,"code":"mail_not_configured"}'; end if;
  select * into closing from public.clinical_closures where id=(d->>'closureId')::uuid and consultation_id=p_id and doctor_id=auth.uid();
  if not found or c.patient_id is null then return '{"status":404}'; end if;
  target:=d->>'destination';
  if d->>'recipient'='cuidador' then
   select * into caregiver from public.clinical_caregivers where id=(d->>'caregiverId')::uuid and patient_id=c.patient_id and doctor_id=auth.uid() and revoked_at is null for update;
   if not found or caregiver.email<>target or not caregiver.scope @> closing.documents then return '{"status":409}'; end if;
  else
   if d->>'caregiverId' is not null then return '{"status":400}'; end if;
   if target is distinct from (select email from public.patients where id=c.patient_id) and length(btrim(d->>'correctionReason'))=0 then return '{"status":409}'; end if;
  end if;
  select * into msg from public.clinical_outbox where closure_id=closing.id and destination=target;
  if found then row_value:=to_jsonb(msg)-'payload';
  else
   insert into public.clinical_outbox(id,consultation_id,doctor_id,closure_id,caregiver_id,destination,correction_reason,payload,provider_key,status)
   values(op,p_id,auth.uid(),closing.id,caregiver.id,target,d->>'correctionReason',jsonb_build_object('version',closing.version,'documents',closing.documents,
    'indicaciones',case when closing.documents ? 'indicaciones' then closing.indications else null end,
    'alarmas',case when closing.documents ? 'alarmas' then closing.alarms else null end,
    'seguimiento',case when closing.documents ? 'seguimiento' then closing.follow_up else null end),op,'pendiente') returning to_jsonb(clinical_outbox.*)-'payload' into row_value;
   insert into public.clinical_delivery_events(message_id,doctor_id,status) values(op,auth.uid(),'pendiente');
  end if;
 elsif kind='delivery' then
  if not (select simulation_enabled from public.clinical_runtime where id) then return '{"status":503}'; end if;
  select * into msg from public.clinical_outbox where id=(d->>'id')::uuid and consultation_id=p_id and doctor_id=auth.uid() for update;
  if not found then return '{"status":404}'; end if;
  if msg.status='entregado' or (msg.status='incierto' and d->>'action'<>'reconcile') or (d->>'action'='reconcile' and msg.status<>'incierto') or (d->>'outcome'='pendiente' and d->>'action'<>'reconcile') then return '{"status":409}'; end if;
  delivery:=d->>'outcome';
  if msg.caregiver_id is not null and not exists(select 1 from public.clinical_caregivers g join public.clinical_closures cl on cl.id=msg.closure_id where g.id=msg.caregiver_id and g.revoked_at is null and g.email=msg.destination and g.scope @> cl.documents) then delivery:='fallido'; end if;
  update public.clinical_outbox set status=delivery where id=msg.id returning to_jsonb(clinical_outbox.*)-'payload' into row_value;
  insert into public.clinical_delivery_events(message_id,doctor_id,status) values(msg.id,auth.uid(),delivery);
 else return '{"status":400}'; end if;
 result:=jsonb_build_object('status',200,'value',row_value);
 insert into public.clinical_operations values(auth.uid(),op,p_id,p_request,result);
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_id,auth.uid(),'clinical_'||kind,jsonb_build_object('operationId',op));
 return result;
exception when unique_violation then return '{"status":409}'; when invalid_text_representation or datetime_field_overflow then return '{"status":400}';
end $$;
revoke all on function public.clinical_command(uuid,jsonb) from public,anon,service_role;
grant execute on function public.clinical_command(uuid,jsonb) to authenticated;
