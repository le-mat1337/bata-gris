-- ADR-024. Additive, opt-in; existing consultations retain their original contract.
alter table public.consultations add column workflow_version text not null default 'legacy'
  check (workflow_version in ('legacy','record.v1'));
alter table public.consultations alter column interconsultation_decision drop not null;
alter table public.consultations add constraint legacy_referral_decision_required check (workflow_version='record.v1' or interconsultation_decision is not null);
alter table public.consultations drop constraint consultations_follow_up_date_check;
alter table public.consultations add constraint consultations_follow_up_date_check check (
  (workflow_version='record.v1' or follow_up_required is not true or follow_up_date is not null)
  and (follow_up_required is not false or follow_up_date is null));
create table public.record_runtime (singleton boolean primary key default true check(singleton), enabled boolean not null default false);
insert into public.record_runtime values(true,false);
alter table public.record_runtime enable row level security;
revoke all on public.record_runtime from public,anon,authenticated,service_role;
create function public.record_available() returns boolean language sql stable security definer set search_path='' as $$
 select public.clinical_active() and coalesce((select enabled from public.record_runtime where singleton),false);
$$;

create table public.consultation_records (
 consultation_id uuid primary key references public.consultations(id) on delete cascade,
 doctor_id uuid not null references public.doctors(id), patient_id uuid references public.patients(id),
 version integer not null default 0, content jsonb not null,
 cycle_started_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default clock_timestamp()+interval '7 days',
 expired boolean not null default false, latest_revision uuid,
 signed_at timestamptz, final jsonb,
 check ((signed_at is null) = (final is null))
);
create table public.record_revisions (
 id uuid primary key, consultation_id uuid not null references public.consultation_records(consultation_id) on delete cascade,
 doctor_id uuid not null references public.doctors(id), created_at timestamptz not null default clock_timestamp(),
 input jsonb not null, source_ids jsonb not null, state text not null check(state in ('processing','completed','failed')),
 output jsonb, prompt_version text not null default 'record-review.v1', model text,
 request_hash text not null, completed_at timestamptz
);
create table public.record_operations (
 consultation_id uuid not null references public.consultation_records(consultation_id) on delete cascade,
 operation_id uuid not null, request_hash text not null, version integer not null,
 primary key(consultation_id,operation_id)
);
create table public.record_starts (
 operation_id uuid primary key references public.consultations(id) on delete cascade,
 doctor_id uuid not null references public.doctors(id), request_hash text not null
);
alter table public.consultation_records enable row level security;
alter table public.record_revisions enable row level security;
alter table public.record_operations enable row level security;
alter table public.record_starts enable row level security;
revoke all on public.consultation_records,public.record_revisions,public.record_operations,public.record_starts from public,anon,authenticated,service_role;
grant select on public.consultation_records,public.record_revisions to authenticated;
create policy own_record on public.consultation_records for select to authenticated using(doctor_id=auth.uid() and public.clinical_active() and (signed_at is not null or expires_at>clock_timestamp()));
create policy own_record_revision on public.record_revisions for select to authenticated using(doctor_id=auth.uid() and public.clinical_active() and exists(select 1 from public.consultation_records r where r.consultation_id=record_revisions.consultation_id));

create function public.record_empty() returns jsonb language sql immutable set search_path='' as $$
 select '{"text":"","sources":[],"captureVersion":0,"decisions":[],"plan":{"control":null,"referral":null},"captures":[]}'::jsonb;
$$;
create function public.record_text(d jsonb) returns text language sql immutable set search_path='' as $$
 select concat_ws(E'\n\n',nullif(d->>'text',''),
 case when d->'plan'->'control'<>'null'::jsonb then 'Control: '||coalesce(nullif(d->'plan'->'control'->>'timing',''),d->'plan'->'control'->>'date','')||case when coalesce(d->'plan'->'control'->>'note','')<>'' then E'\n'||(d->'plan'->'control'->>'note') else '' end end,
 case when d->'plan'->'referral'<>'null'::jsonb then 'Derivación: '||(d->'plan'->'referral'->>'destination')||E'\nMotivo: '||(d->'plan'->'referral'->>'reason') end);
$$;

create function public.record_start(p_operation uuid,p_patient uuid default null,p_identity jsonb default null,p_matches uuid[] default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.consultations%rowtype; pid uuid:=p_patient; result jsonb; fingerprint text;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_operation::text,0));
 fingerprint:=encode(sha256(convert_to(jsonb_build_object('patient',p_patient,'identity',p_identity)::text,'UTF8')),'hex');
 select * into c from public.consultations where id=p_operation;
 if found then
  if c.doctor_id<>auth.uid() or not exists(select 1 from public.record_starts where operation_id=p_operation and request_hash=fingerprint) then return '{"status":409}'; end if;
  return jsonb_build_object('status',200,'consultationId',c.id,'patientId',c.patient_id);
 end if;
 if not public.record_available() then return '{"status":503,"code":"disabled"}'; end if;
 if p_identity is not null then
  if pid is not null or not public.record_identity_valid(p_identity) then return '{"status":400}'; end if;
  result:=public.register_patient(p_identity,p_operation,p_matches);
  if result ? 'code' then return result||jsonb_build_object('status',case when result->>'code'='document_match' then 409 else 400 end); end if;
  pid:=(result->>'patientId')::uuid;
 end if;
 if pid is not null and not exists(select 1 from public.patients where id=pid and doctor_id=auth.uid()) then return '{"status":404}'; end if;
 insert into public.consultations(id,doctor_id,patient_id,workflow_version,interconsultation_decision) values(p_operation,auth.uid(),pid,'record.v1',null);
 insert into public.consultation_records(consultation_id,doctor_id,patient_id,content) values(p_operation,auth.uid(),pid,public.record_empty());
 insert into public.record_starts values(p_operation,auth.uid(),fingerprint);
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_operation,auth.uid(),'consultation_created','{"workflow":"record.v1"}');
 insert into public.consultation_usage_events(doctor_id,consultation_id,event_type,metadata) values(auth.uid(),p_operation,'consultation_created','{"status":"draft"}');
 return jsonb_build_object('status',200,'consultationId',p_operation,'patientId',pid);
end $$;

-- The old initiation route remains valid, including retries after rollout/rollback.
alter function public.consultation_start(uuid,uuid) rename to consultation_start_legacy;
create function public.consultation_start(p_operation uuid,p_patient uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare flow text;
begin
 select workflow_version into flow from public.consultations where id=p_operation;
 if flow='record.v1' or (flow is null and public.record_available()) then return public.record_start(p_operation,p_patient); end if;
 return public.consultation_start_legacy(p_operation,p_patient);
end $$;

create function public.record_expire(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 -- Caller holds the consultation lock; purge follows the same lock order.
 if exists(select 1 from public.consultation_records where consultation_id=p_id and signed_at is null and not expired and expires_at<=clock_timestamp()) then
  update public.consultation_records set content=public.record_empty(),latest_revision=null,expired=true,version=version+1 where consultation_id=p_id;
  delete from public.record_revisions where consultation_id=p_id;
  insert into public.audit_logs(consultation_id,actor_id,action,after) select p_id,doctor_id,'record_expired','{}' from public.consultation_records where consultation_id=p_id;
 end if;
end $$;
create function public.record_read(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.consultation_records%rowtype;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform 1 from public.consultations where id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 perform public.record_expire(p_id);
 select * into r from public.consultation_records where consultation_id=p_id;
 if not found then return '{"status":404}'; end if;
 return jsonb_build_object('status',200,'record',to_jsonb(r),'revisions',coalesce((select jsonb_agg(to_jsonb(a)-'request_hash' order by a.created_at) from public.record_revisions a where a.consultation_id=p_id),'[]'::jsonb));
end $$;

create function public.record_command(p_id uuid,p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.consultation_records%rowtype; c public.consultations%rowtype; a public.record_revisions%rowtype;
 op uuid; fingerprint text; previous public.record_operations%rowtype; d jsonb; s jsonb; item jsonb; seen text[]:='{}'; key text;
 stamp timestamptz:=clock_timestamp(); final_doc jsonb; kind text:=p_request->>'kind';
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform 1 from public.doctors where id=auth.uid() and deactivated_at is null for share;
 if not found then return '{"status":403}'; end if;
 select * into c from public.consultations where id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 perform public.record_expire(p_id);
 select * into r from public.consultation_records where consultation_id=p_id;
 if not found then return '{"status":404}'; end if;
 if not public.record_command_valid(p_request) then return '{"status":400}'; end if;
 op:=(p_request->>'operationId')::uuid;
 fingerprint:=encode(sha256(convert_to(p_request::text,'UTF8')),'hex');
 select * into previous from public.record_operations where consultation_id=p_id and operation_id=op;
 if found then
  if previous.request_hash<>fingerprint then return '{"status":409,"code":"operation_mismatch"}'; end if;
  return public.record_read(p_id)||jsonb_build_object('appliedVersion',previous.version);
 end if;
 if r.signed_at is not null or r.version<>(p_request->>'version')::integer then return '{"status":409,"code":"version_conflict"}'; end if;
 if r.expired and kind<>'restart' then return '{"status":409,"code":"expired"}'; end if;
 if kind='restart' then
  if not r.expired then return '{"status":409}'; end if;
  update public.consultation_records set content=public.record_empty(),expired=false,cycle_started_at=stamp,expires_at=stamp+interval '7 days' where consultation_id=p_id;
 elsif kind='link' then
  if r.patient_id is not null then return '{"status":409}'; end if;
  if not exists(select 1 from public.patients where id=(p_request->>'patientId')::uuid and doctor_id=auth.uid()) then return '{"status":404}'; end if;
  update public.consultation_records set patient_id=(p_request->>'patientId')::uuid,latest_revision=null where consultation_id=p_id;
  update public.consultations set patient_id=(p_request->>'patientId')::uuid where id=p_id;
 elsif kind='save' then
  d:=p_request->'content';
  if not public.record_content_valid(d) then return '{"status":400}'; end if;
  if (d->>'captureVersion')::integer<(r.content->>'captureVersion')::integer then return '{"status":409}'; end if;
  if d->'captures' is distinct from r.content->'captures' and (d->>'captureVersion')::integer<=(r.content->>'captureVersion')::integer then return '{"status":400}'; end if;
  for s in select value from jsonb_array_elements(d->'sources') loop
   if r.patient_id is null or not exists(select 1 from public.consultations where id=(s#>>'{}')::uuid and id<>p_id and doctor_id=auth.uid() and patient_id=r.patient_id and status='validated') then return '{"status":400,"code":"source_unavailable"}'; end if;
  end loop;
  for s in select value from jsonb_array_elements(d->'decisions') loop
   key:=(s->>'revisionId')||':'||(s->>'itemId');
   if key=any(seen) then return '{"status":400}'; end if; seen:=array_append(seen,key);
   select * into a from public.record_revisions where id=(s->>'revisionId')::uuid and consultation_id=p_id and state='completed';
   if not found then return '{"status":400}'; end if;
   select value into item from jsonb_array_elements(a.output->'proposals') where value->>'id'=s->>'itemId';
   if found then
    if s->>'action' not in ('incorporated','omitted') or (s->>'action'='incorporated' and (length(public.ux04b_trim(s->>'text'))=0 or (item->>'kind'='differential' and s->>'diagnosisState' is null))) then return '{"status":400}'; end if;
    if item->>'kind'<>'differential' and s->>'diagnosisState' is not null then return '{"status":400}'; end if;
   else
    if not exists(select 1 from jsonb_array_elements(a.output->'alerts') where value->>'id'=s->>'itemId') or s->>'action' not in ('corrected','assessed','maintained') or length(public.ux04b_trim(s->>'text'))=0 or s->>'diagnosisState' is not null then return '{"status":400}'; end if;
   end if;
  end loop;
  update public.consultation_records set content=d,expires_at=least(stamp+interval '7 days',cycle_started_at+interval '30 days') where consultation_id=p_id;
 elsif kind='finalize' then
  d:=r.content;
  if length(public.ux04b_trim(d->>'text'))=0 or r.latest_revision is distinct from (p_request->>'revisionId')::uuid then return '{"status":409,"code":"review_required"}'; end if;
  select * into a from public.record_revisions where id=r.latest_revision and consultation_id=p_id and state='completed';
  if not found or a.source_ids<>d->'sources' or a.input->'captureVersion'<>d->'captureVersion' then return '{"status":409,"code":"review_required"}'; end if;
  if exists(select 1 from jsonb_array_elements(a.output->'alerts') alert where not exists(select 1 from jsonb_array_elements(d->'decisions') decision where decision->>'revisionId'=a.id::text and decision->>'itemId'=alert->>'id' and decision->>'action' in ('corrected','assessed','maintained') and length(public.ux04b_trim(decision->>'text'))>0)) then return '{"status":409,"code":"unresolved_alerts"}'; end if;
  if d->'plan'->'control'<>'null'::jsonb and coalesce(nullif(public.ux04b_trim(d->'plan'->'control'->>'timing'),''),d->'plan'->'control'->>'date') is null then return '{"status":400,"code":"control_timing"}'; end if;
  if d->'plan'->'referral'<>'null'::jsonb and (length(public.ux04b_trim(d->'plan'->'referral'->>'destination'))=0 or length(public.ux04b_trim(d->'plan'->'referral'->>'reason'))=0) then return '{"status":400,"code":"referral_details"}'; end if;
  final_doc:=jsonb_build_object('text',public.record_text(d),'plan',d->'plan','signedAt',stamp,'identityPending',r.patient_id is null,'temporaryId',p_id,
   'patient',(select jsonb_build_object('full_name',full_name,'dni',dni,'birth_date',birth_date,'document_type',document_type,'document_country',document_country) from public.patients where id=r.patient_id and doctor_id=auth.uid()),
   'doctor',(select jsonb_build_object('name',name,'license_number',license_number) from public.doctors where id=auth.uid()));
  update public.consultation_records set signed_at=stamp,final=final_doc where consultation_id=p_id;
  update public.consultations set status='validated',validated_at=stamp,clinical_summary=final_doc->>'text',doctor_validated_output=jsonb_build_object('validationVersion','medical-record.v1','record',final_doc),
   follow_up_required=case when d->'plan'->'control'<>'null'::jsonb then true else null end,follow_up_date=(d->'plan'->'control'->>'date')::date,
   follow_up_notes=case when d->'plan'->'control'<>'null'::jsonb then concat_ws(E'\n',d->'plan'->'control'->>'timing',d->'plan'->'control'->>'note') else null end,
   interconsultation_decision=case when d->'plan'->'referral'<>'null'::jsonb then 'accepted' else null end,
   interconsultation_notes=case when d->'plan'->'referral'<>'null'::jsonb then concat_ws(E'\n',d->'plan'->'referral'->>'destination',d->'plan'->'referral'->>'reason') else null end,
   interconsultation_decided_at=case when d->'plan'->'referral'<>'null'::jsonb then stamp else null end
   where id=p_id;
 end if;
 update public.consultation_records set version=version+1 where consultation_id=p_id returning * into r;
 update public.consultations set last_activity_at=stamp where id=p_id;
 insert into public.record_operations values(p_id,op,fingerprint,r.version);
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_id,auth.uid(),'record_'||kind,jsonb_build_object('version',r.version));
 return public.record_read(p_id)||jsonb_build_object('appliedVersion',r.version);
end $$;

create function public.record_review_begin(p_id uuid,p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.consultation_records%rowtype; a public.record_revisions%rowtype; input jsonb; fingerprint text; age_value int; birth date; op uuid;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform 1 from public.consultations where id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 perform public.record_expire(p_id);
 select * into r from public.consultation_records where consultation_id=p_id;
 if not found then return '{"status":404}'; end if;
 if not public.record_review_request_valid(p_request) then return '{"status":400}'; end if;
 op:=(p_request->>'operationId')::uuid; fingerprint:=encode(sha256(convert_to(p_request::text,'UTF8')),'hex');
 select * into a from public.record_revisions where id=op;
 if found then
  if a.consultation_id<>p_id or a.doctor_id<>auth.uid() or a.request_hash<>fingerprint then return '{"status":409}'; end if;
  return jsonb_build_object('status',200,'claimed',false,'revision',to_jsonb(a)-'request_hash');
 end if;
 if r.signed_at is not null or r.expired or r.version<>(p_request->>'version')::integer or length(public.ux04b_trim(r.content->>'text'))=0 then return '{"status":409}'; end if;
 if exists(select 1 from public.record_revisions where consultation_id=p_id and state='processing' and created_at>clock_timestamp()-interval '3 minutes') then return '{"status":409,"code":"processing"}'; end if;
 update public.record_revisions set state='failed',completed_at=clock_timestamp() where consultation_id=p_id and state='processing';
 select birth_date into birth from public.patients where id=r.patient_id and doctor_id=auth.uid();
 age_value:=case when birth is not null then extract(year from age(current_date,birth))::integer end;
 input:=jsonb_build_object('text',public.record_text(r.content),'captureVersion',r.content->'captureVersion','age',age_value,'ageSource',case when birth is not null then 'Edad calculada desde nacimiento registrado en ficha; no reevaluada hoy' end,
  'sources',coalesce((select jsonb_agg(jsonb_build_object('consultationId',c.id,'date',c.created_at,'text',public.clinical_source_text(c)) order by x.ordinality) from jsonb_array_elements_text(r.content->'sources') with ordinality x(id,ordinality) join public.consultations c on c.id=x.id::uuid and c.doctor_id=auth.uid() and c.patient_id=r.patient_id and c.status='validated'),'[]'::jsonb));
 if jsonb_array_length(input->'sources')<>jsonb_array_length(r.content->'sources') then return '{"status":409,"code":"source_unavailable"}'; end if;
 insert into public.record_revisions(id,consultation_id,doctor_id,input,source_ids,state,request_hash) values(op,p_id,auth.uid(),input,r.content->'sources','processing',fingerprint) returning * into a;
 update public.consultation_records set latest_revision=op,version=version+1 where consultation_id=p_id;
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_id,auth.uid(),'record_review_requested','{}');
 return jsonb_build_object('status',200,'claimed',true,'revision',to_jsonb(a)-'request_hash');
end $$;

-- Server attestation under the user's session; no service-role clinical client.
create function public.record_review_complete(p_id uuid,p_revision uuid,p_output jsonb,p_model text,p_secret text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.record_revisions%rowtype;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 if p_secret is null or length(p_secret)<32 or not exists(select 1 from public.clinical_runtime where verification_secret_hash=encode(extensions.digest(p_secret,'sha256'),'hex')) then return '{"status":403}'; end if;
 perform 1 from public.consultations where id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 perform public.record_expire(p_id);
 if not exists(select 1 from public.consultation_records where consultation_id=p_id and signed_at is null and not expired and latest_revision=p_revision) then return '{"status":409}'; end if;
 select * into a from public.record_revisions where id=p_revision and consultation_id=p_id and doctor_id=auth.uid();
 if not found then return '{"status":404}'; end if;
 if a.state='completed' and a.output=p_output then return '{"status":200}'; end if;
 if a.state<>'processing' then return '{"status":409}'; end if;
 if p_output is not null and not public.record_analysis_valid(p_output) then return '{"status":400}'; end if;
 update public.record_revisions set output=p_output,state=case when p_output is null then 'failed' else 'completed' end,model=p_model,completed_at=clock_timestamp() where id=p_revision;
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_id,auth.uid(),'record_review_completed',jsonb_build_object('success',p_output is not null));
 return '{"status":200}';
end $$;

create function public.record_history(p_id uuid,p_query text default '',p_page integer default 0) returns jsonb language plpgsql security definer set search_path='' as $$
declare pid uuid; items jsonb;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 select patient_id into pid from public.consultations where id=p_id and doctor_id=auth.uid();
 if not found then return '{"status":404}'; end if;
 if p_page<0 or p_page>100000 or length(p_query)>200 then return '{"status":400}'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('consultationId',c.id,'date',c.created_at,'text',public.clinical_source_text(c)) order by c.created_at desc,c.id desc),'[]') into items
 from (select * from public.consultations c where c.patient_id=pid and c.doctor_id=auth.uid() and c.status='validated' and c.id<>p_id and (p_query='' or strpos(lower(public.clinical_source_text(c)),lower(p_query))>0) order by c.created_at desc,c.id desc limit 21 offset p_page*20)c;
 return jsonb_build_object('status',200,'items',items);
end $$;

-- Protect the workflow pin and ensure old mutation endpoints cannot alter new records.
create function public.record_consultation_guard() returns trigger language plpgsql set search_path='' as $$
declare r public.consultation_records%rowtype;
begin
 if tg_op='INSERT' then
  if new.workflow_version='record.v1' and (current_user in ('authenticated','anon','service_role') or new.status<>'draft') then raise exception 'Use record_start'; end if;
  return new;
 end if;
 if new.workflow_version<>old.workflow_version then raise exception 'Recorrido inmutable'; end if;
 if old.workflow_version<>'record.v1' then return new; end if;
 select * into r from public.consultation_records where consultation_id=old.id;
 if current_user in ('authenticated','anon','service_role') and (to_jsonb(new)-array['last_activity_at','ai_feedback_rating','ai_feedback_comment','ai_feedback_at']) is distinct from (to_jsonb(old)-array['last_activity_at','ai_feedback_rating','ai_feedback_comment','ai_feedback_at']) then raise exception 'Use record_command'; end if;
 if new.doctor_id<>old.doctor_id or new.created_at<>old.created_at or new.patient_id is distinct from r.patient_id
 or new.status::text is distinct from (case when r.signed_at is not null then 'validated' else 'draft' end)
 or new.validated_at is distinct from r.signed_at or new.clinical_summary is distinct from r.final->>'text'
 or new.doctor_validated_output is distinct from (case when r.final is not null then jsonb_build_object('validationVersion','medical-record.v1','record',r.final) end)
 or new.ai_output<>'{}'::jsonb or new.structured_data<>'{}'::jsonb or new.analysis_context_id is not null or new.summary_confirmed_at is not null
 then raise exception 'Contrato de registro incompatible'; end if;
 if old.status='validated' and (to_jsonb(new)-array['last_activity_at','ai_feedback_rating','ai_feedback_comment','ai_feedback_at']) is distinct from (to_jsonb(old)-array['last_activity_at','ai_feedback_rating','ai_feedback_comment','ai_feedback_at']) then raise exception 'Registro firmado inmutable'; end if;
 return new;
end $$;
create trigger record_consultation_guard before insert or update on public.consultations for each row execute function public.record_consultation_guard();

-- Preserve all legacy checks, excluding only the pinned new contract.
do $migration$
declare definition text;
begin
 select pg_get_functiondef('public.ux04b_consultation_guard()'::regprocedure) into definition;
 definition:=replace(definition,E'begin\n',E'begin\n  if old.workflow_version=''record.v1'' then return new; end if;\n');
 execute definition;
end $migration$;

-- Las herramientas opcionales también reconocen el recorrido fijado, sin activar el editor anterior.
do $migration$
declare definition text;
begin
 select pg_get_functiondef('public.clinical_command(uuid,jsonb)'::regprocedure) into definition;
 definition:=replace(definition,'if not public.clinical_result_available() then','if c.workflow_version<>''record.v1'' and not public.clinical_result_available() then');
 execute definition;
end $migration$;

create function public.record_purge() returns void language plpgsql security definer set search_path='' as $$
declare cid uuid;
begin
 for cid in select c.id from public.consultations c join public.consultation_records r on r.consultation_id=c.id where r.signed_at is null and not r.expired and r.expires_at<=clock_timestamp() for update of c skip locked loop
  perform public.record_expire(cid);
 end loop;
end $$;
select cron.schedule('record-purge-expired','*/5 * * * *','select public.record_purge();');

revoke all on function public.record_empty(),public.record_text(jsonb),public.record_expire(uuid),public.record_purge(),public.record_consultation_guard() from public,anon,authenticated,service_role;
revoke all on function public.record_available(),public.record_start(uuid,uuid,jsonb,uuid[]),public.consultation_start(uuid,uuid),public.record_read(uuid),public.record_command(uuid,jsonb),public.record_review_begin(uuid,jsonb),public.record_review_complete(uuid,uuid,jsonb,text,text),public.record_history(uuid,text,integer) from public,anon,service_role;
grant execute on function public.record_available(),public.record_start(uuid,uuid,jsonb,uuid[]),public.consultation_start(uuid,uuid),public.record_read(uuid),public.record_command(uuid,jsonb),public.record_review_begin(uuid,jsonb),public.record_review_complete(uuid,uuid,jsonb,text,text),public.record_history(uuid,text,integer) to authenticated;
