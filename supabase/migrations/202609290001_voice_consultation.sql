-- New MVP contract. Reset encounters explicitly; administrative patient records survive.
do $$ begin
 if exists(select 1 from public.consultations) then
  raise exception 'Reset test consultations explicitly before installing the voice workflow; patients and accounts must be retained';
 end if;
end $$;
create extension if not exists pg_jsonschema with schema extensions;
drop trigger if exists record_consultation_guard on public.consultations;
drop trigger if exists ux04b_consultation_guard on public.consultations;
drop trigger if exists clinical_result_project on public.consultations;
drop trigger if exists clinical_result_insert_guard on public.consultations;
drop trigger if exists clinical_context_guard on public.consultations;
drop trigger if exists guided_signature_guard on public.consultations;
drop trigger if exists consultation_care_plan_guard on public.consultations;
drop trigger if exists consultation_generation_guard on public.consultations;
alter table public.consultations drop constraint consultations_workflow_version_check;
alter table public.consultations drop constraint legacy_referral_decision_required;
alter table public.consultations drop constraint consultations_follow_up_date_check;
alter table public.consultations alter column workflow_version set default 'voice.v1';
alter table public.consultations add constraint voice_workflow check(workflow_version='voice.v1' and status in ('draft','validated'));
alter table public.consultations alter column interconsultation_decision set default null;
revoke insert,update,delete on public.consultations from authenticated;

-- Retire the old RPC entrypoints as well as their UI. Existing migrations remain historical.
do $$ declare f record; begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (
 p.proname like 'record_%' or p.proname like 'ux04b_%' or p.proname like 'guided_%' or p.proname like 'consultation_%' and p.proname not in ('consultation_directory') or
 p.proname in ('clinical_command','clinical_validate','clinical_context_prepare','clinical_review','clinical_finalize')) loop
  execute format('revoke execute on function %s from public,anon,authenticated,service_role',f.signature);
 end loop;
 perform cron.unschedule(jobid) from cron.job where jobname in ('record-purge-expired','ux04b-purge-expired');
end $$;

create table public.voice_sessions (
 consultation_id uuid primary key references public.consultations(id) on delete cascade,
 doctor_id uuid not null references public.doctors(id),
 version integer not null default 0, document jsonb not null,
 sources jsonb not null default '[]', ai_state text not null default 'idle' check(ai_state in ('idle','queued','processing','completed','failed')),
 ai_output jsonb, error_code text, generation integer not null default 0,
 capture_id uuid, capture_expires_at timestamptz, capture_sealed boolean not null default false,
 consent_at timestamptz, expected_segments integer,
 final jsonb, updated_at timestamptz not null default now()
);
create table public.voice_revisions (
 consultation_id uuid not null references public.voice_sessions on delete cascade,
 revision integer not null, snapshot jsonb not null, created_at timestamptz not null default now(),
 primary key(consultation_id,revision)
);
create table public.voice_operations (
 consultation_id uuid not null references public.voice_sessions on delete cascade,
 operation_id uuid not null, request jsonb not null, primary key(consultation_id,operation_id)
);
create table public.voice_segments (
 consultation_id uuid not null references public.voice_sessions on delete cascade,
 capture_id uuid not null, index integer not null check(index between 0 and 999),
 samples integer not null check(samples between 1 and 240000), sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 path text not null unique, state text not null default 'uploading' check(state in ('uploading','queued','completed','failed','expired')),
 transcript text, expires_at timestamptz not null,
 primary key(consultation_id,capture_id,index)
);
create table public.voice_jobs (
 id uuid primary key default gen_random_uuid(), consultation_id uuid not null references public.voice_sessions on delete cascade,
 kind text not null check(kind in ('transcribe','analyze')), generation integer not null,
 segment_index integer, capture_id uuid, state text not null default 'queued' check(state in ('queued','processing','completed','failed','cancelled')),
 attempts integer not null default 0, lease uuid, lease_until timestamptz, available_at timestamptz not null default now(),
 input jsonb, output jsonb, created_at timestamptz not null default now(),
 unique(consultation_id,kind,generation,segment_index)
);
create table public.voice_worker_config(singleton boolean primary key default true check(singleton), url text not null, secret text not null);
create table public.voice_contracts(name text primary key, schema json not null);
alter table public.voice_sessions enable row level security;
alter table public.voice_revisions enable row level security;
alter table public.voice_operations enable row level security;
alter table public.voice_segments enable row level security;
alter table public.voice_jobs enable row level security;
alter table public.voice_worker_config enable row level security;
alter table public.voice_contracts enable row level security;
revoke all on public.voice_sessions,public.voice_revisions,public.voice_operations,public.voice_segments,public.voice_jobs,public.voice_worker_config,public.voice_contracts from public,anon,authenticated,service_role;
grant select on public.voice_sessions,public.voice_revisions to authenticated;
create policy own_voice on public.voice_sessions for select to authenticated using(doctor_id=auth.uid() and public.clinical_active());
create policy own_voice_revision on public.voice_revisions for select to authenticated using(exists(select 1 from public.voice_sessions s where s.consultation_id=voice_revisions.consultation_id));

create function public.voice_valid(p_name text,p_value jsonb) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select extensions.jsonb_matches_schema(schema,p_value) from public.voice_contracts where name=p_name),false);
$$;
create function public.voice_empty() returns jsonb language sql immutable set search_path='' as $$
 select '{"reason":"","summary":"","findings":"","diagnoses":[],"recommendations":"","doctorTreatment":"","medicationOptions":[],"alarms":"","followUp":"","triage":{"level":null,"rationale":"Información insuficiente","missing":[]},"limitations":[]}'::jsonb;
$$;
create function public.voice_kick() returns void language plpgsql security definer set search_path='' as $$
declare config public.voice_worker_config%rowtype;
begin
 select * into config from public.voice_worker_config where singleton;
 if found then perform net.http_post(url:=config.url,headers:=jsonb_build_object('Content-Type','application/json','x-voice-worker-secret',config.secret),body:='{}'::jsonb,timeout_milliseconds:=5000); end if;
end $$;
create function public.voice_start(p_operation uuid,p_patient uuid default null,p_identity jsonb default null,p_matches uuid[] default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare pid uuid:=p_patient; result jsonb; existing public.consultations%rowtype; req jsonb;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_operation::text,0));
 req:=jsonb_build_object('hash',encode(sha256(convert_to(jsonb_build_object('patient',p_patient,'identity',p_identity)::text,'UTF8')),'hex'));
 select * into existing from public.consultations where id=p_operation;
 if found then
  if existing.doctor_id<>auth.uid() or not exists(select 1 from public.voice_operations where consultation_id=p_operation and operation_id=p_operation and request=req) then return '{"status":409}'; end if;
  return jsonb_build_object('status',200,'consultationId',p_operation,'patientId',existing.patient_id);
 end if;
 if p_identity is not null then
  if pid is not null or not public.record_identity_valid(p_identity) then return '{"status":400}'; end if;
  result:=public.register_patient(p_identity,p_operation,p_matches);
  if result ? 'code' then return result||jsonb_build_object('status',case when result->>'code'='document_match' then 409 else 400 end); end if;
  pid:=(result->>'patientId')::uuid;
 end if;
 if pid is null or not exists(select 1 from public.patients where id=pid and doctor_id=auth.uid()) then return '{"status":404}'; end if;
 insert into public.consultations(id,doctor_id,patient_id) values(p_operation,auth.uid(),pid);
 insert into public.voice_sessions(consultation_id,doctor_id,document) values(p_operation,auth.uid(),public.voice_empty());
 insert into public.voice_operations values(p_operation,p_operation,req);
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_operation,auth.uid(),'consultation_created','{"workflow":"voice.v1"}');
 return jsonb_build_object('status',200,'consultationId',p_operation,'patientId',pid);
end $$;
create function public.voice_read(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.voice_sessions%rowtype;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 select * into s from public.voice_sessions where consultation_id=p_id and doctor_id=auth.uid();
 if not found then return '{"status":404}'; end if;
 return jsonb_build_object('status',200,'record',to_jsonb(s)||jsonb_build_object(
 'segments',coalesce((select jsonb_agg(jsonb_build_object('index',index,'samples',samples,'state',case when expires_at<=now() then 'expired' else state end) order by index) from public.voice_segments where consultation_id=p_id and capture_id=s.capture_id),'[]'::jsonb),
 'revisions',coalesce((select jsonb_agg(snapshot order by revision desc) from public.voice_revisions where consultation_id=p_id),'[]'::jsonb)));
end $$;
create function public.voice_command(p_id uuid,p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.voice_sessions%rowtype; c public.consultations%rowtype; command_kind text:=p_request->>'kind'; op uuid; prior jsonb; doc jsonb; snap jsonb; count_segments integer; revision integer; recovering record; response jsonb;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 if not public.voice_valid('command',p_request) then return '{"status":400}'; end if;
 select * into c from public.consultations where id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 select * into s from public.voice_sessions where consultation_id=p_id for update;
 op:=(p_request->>'operationId')::uuid;
 select request into prior from public.voice_operations where consultation_id=p_id and operation_id=op;
 if found then
  if prior<>jsonb_build_object('hash',encode(sha256(convert_to(p_request::text,'UTF8')),'hex')) then return '{"status":409,"code":"operation_mismatch"}'; end if;
  return public.voice_read(p_id);
 end if;
 if s.version<>(p_request->>'version')::integer then return '{"status":409,"code":"version_conflict"}'; end if;
 if s.final is not null and command_kind<>'amend' then return '{"status":409,"code":"confirmed"}'; end if;
 if command_kind='save' then
  update public.voice_sessions set document=p_request->'document' where consultation_id=p_id;
  -- A manual edit cancels the pending generation; a late worker cannot overwrite it.
  update public.voice_jobs set state='cancelled',input=null where consultation_id=p_id and kind='analyze' and state in ('queued','processing');
  update public.voice_sessions set ai_state=case when ai_state in ('queued','processing') then 'failed' else ai_state end,error_code=case when ai_state in ('queued','processing') then 'edited_during_generation' else error_code end where consultation_id=p_id;
 elsif command_kind='capture' then
  if s.capture_id is not null then return '{"status":409,"code":"capture_exists"}'; end if;
  update public.voice_sessions set capture_id=(p_request->>'captureId')::uuid,consent_at=now(),capture_expires_at=now()+interval '24 hours' where consultation_id=p_id;
  update public.consultations set input_mode='audio' where id=p_id;
 elsif command_kind='generate' then
  count_segments:=(p_request->>'segmentCount')::integer;
  if s.ai_state in ('queued','processing') then return '{"status":409,"code":"processing"}'; end if;
  if count_segments>0 then
   if s.capture_expires_at<=now() or s.capture_id is null then return '{"status":409,"code":"audio_expired"}'; end if;
   if (select count(*) from public.voice_segments where consultation_id=p_id and capture_id=s.capture_id and state not in ('uploading','expired'))<>count_segments or
    exists(select 1 from generate_series(0,count_segments-1) i where not exists(select 1 from public.voice_segments where consultation_id=p_id and capture_id=s.capture_id and index=i)) then return '{"status":409,"code":"missing_segments"}'; end if;
  elsif btrim(s.document->>'summary')='' and btrim(s.document->>'reason')='' then return '{"status":400,"code":"empty"}'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',h.id,'date',h.created_at,'document',v.final->'document') order by h.created_at),'[]') into prior
   from public.consultations h join public.voice_sessions v on v.consultation_id=h.id where h.patient_id=c.patient_id and h.doctor_id=auth.uid() and h.id<>p_id and v.final is not null;
  update public.voice_sessions set sources=prior,ai_state='queued',error_code=null,generation=generation+1,capture_sealed=true,expected_segments=count_segments where consultation_id=p_id;
  insert into public.voice_jobs(consultation_id,kind,generation,capture_id,input) values(p_id,'analyze',s.generation+1,case when count_segments>0 then s.capture_id else null end,jsonb_build_object('document',s.document,'sources',prior,'version',s.version+1,
   'age',(select extract(year from age(current_date,birth_date)) from public.patients where id=c.patient_id)));
  update public.consultations set input_mode=case when count_segments=0 then 'manual' else 'audio' end where id=p_id;
  perform public.voice_kick();
 elsif command_kind='recover' then
  if s.capture_sealed or s.capture_expires_at<=now() then return '{"status":409}'; end if;
  for recovering in select * from public.voice_segments where consultation_id=p_id and capture_id=s.capture_id and state='uploading' loop
   if exists(select 1 from storage.objects where bucket_id='consultation-audio' and name=recovering.path) then
    response:=public.voice_segment(p_id,jsonb_build_object('captureId',s.capture_id,'index',recovering.index,'samples',recovering.samples,'sha256',recovering.sha256),true);
    if response->>'status'<>'200' then return response; end if;
   else delete from public.voice_segments where consultation_id=p_id and capture_id=s.capture_id and index=recovering.index;
   end if;
  end loop;
 elsif command_kind='retry' then
  if s.capture_expires_at<=now() then return '{"status":409,"code":"audio_expired"}'; end if;
  update public.voice_jobs set state='queued',attempts=0,lease=null,available_at=now() where consultation_id=p_id and kind='transcribe' and state='failed';
  update public.voice_segments set state='queued' where consultation_id=p_id and state='failed';
  update public.voice_sessions set error_code=null where consultation_id=p_id;
  perform public.voice_kick();
 elsif command_kind='amend' then
  if s.final is null then return '{"status":409}'; end if;
  -- The last confirmed snapshot remains in revisions; an amendment is a new draft.
  update public.voice_sessions set final=null where consultation_id=p_id;
  update public.consultations set status='draft',validated_at=null where id=p_id;
 elsif command_kind='finalize' then
  doc:=s.document;
  if btrim(doc->>'summary')='' then return '{"status":400,"code":"summary_required"}'; end if;
  if doc->'triage'->'level'<>'null'::jsonb and btrim(doc->'triage'->>'rationale')='' then return '{"status":400,"code":"triage_reason_required"}'; end if;
  select coalesce(max(r.revision),0)+1 into revision from public.voice_revisions r where consultation_id=p_id;
  snap:=jsonb_build_object('document',doc,'sources',s.sources,'confirmedAt',now(),'aiState',case when s.ai_state in ('queued','processing') then 'incomplete' else s.ai_state end,'revision',revision,
   'patient',(select jsonb_build_object('full_name',full_name,'dni',dni,'birth_date',birth_date) from public.patients where id=c.patient_id),
   'doctor',(select jsonb_build_object('name',name,'license_number',license_number) from public.doctors where id=auth.uid()));
  insert into public.voice_revisions values(p_id,revision,snap,now());
  update public.voice_sessions set final=snap,capture_expires_at=least(capture_expires_at,now()),capture_sealed=true,ai_state=case when ai_state in ('queued','processing') then 'failed' else ai_state end where consultation_id=p_id;
  update public.voice_jobs set state='cancelled',input=null where consultation_id=p_id and state in ('queued','processing');
  update public.voice_segments set transcript=null,expires_at=now() where consultation_id=p_id;
  update public.consultations set status='validated',validated_at=now(),clinical_summary=doc->>'summary',doctor_validated_output=snap,structured_data=jsonb_build_object('motivoConsulta',doc->>'reason'),
   follow_up_required=case when btrim(doc->>'followUp')<>'' then true else null end,follow_up_notes=nullif(doc->>'followUp','') where id=p_id;
  perform public.voice_kick();
 end if;
 update public.voice_sessions set version=version+1,updated_at=now() where consultation_id=p_id;
 update public.consultations set last_activity_at=now() where id=p_id;
 insert into public.voice_operations values(p_id,op,jsonb_build_object('hash',encode(sha256(convert_to(p_request::text,'UTF8')),'hex')));
 insert into public.audit_logs(consultation_id,actor_id,action,after) values(p_id,auth.uid(),'voice_'||command_kind,jsonb_build_object('version',s.version+1));
 return public.voice_read(p_id);
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('consultation-audio','consultation-audio',false,480044,array['audio/wav']);
create function public.voice_storage_allowed(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select public.clinical_active() and exists(select 1 from public.voice_segments g join public.voice_sessions s using(consultation_id) where g.path=p_path and s.doctor_id=auth.uid() and s.final is null and g.expires_at>now());
$$;
create policy voice_audio_insert on storage.objects for insert to authenticated with check(bucket_id='consultation-audio' and public.voice_storage_allowed(name));
create policy voice_audio_select on storage.objects for select to authenticated using(bucket_id='consultation-audio' and public.voice_storage_allowed(name));
create function public.voice_segment(p_id uuid,p_request jsonb,p_commit boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.voice_sessions%rowtype; g public.voice_segments%rowtype; path text; idx integer;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 if not public.voice_valid('segment',p_request) then return '{"status":400}'; end if;
 select * into s from public.voice_sessions where consultation_id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 if s.final is not null or s.capture_id is distinct from (p_request->>'captureId')::uuid or s.capture_expires_at<=now() then return '{"status":409}'; end if;
 idx:=(p_request->>'index')::integer;
 select * into g from public.voice_segments where consultation_id=p_id and capture_id=s.capture_id and index=idx;
 if found then
  if g.sha256<>p_request->>'sha256' or g.samples<>(p_request->>'samples')::integer then return '{"status":409,"code":"segment_conflict"}'; end if;
 else
  if s.capture_sealed or p_commit then return '{"status":409}'; end if;
  if coalesce((select sum(samples) from public.voice_segments where consultation_id=p_id),0)+(p_request->>'samples')::integer>57600000 then return '{"status":400,"code":"duration_limit"}'; end if;
  path:=auth.uid()::text||'/'||p_id::text||'/'||s.capture_id::text||'/'||idx::text||'.wav';
  insert into public.voice_segments(consultation_id,capture_id,index,samples,sha256,path,expires_at) values(p_id,s.capture_id,idx,(p_request->>'samples')::integer,p_request->>'sha256',path,s.capture_expires_at) returning * into g;
 end if;
 if p_commit and g.state='uploading' then
  if not exists(select 1 from storage.objects o where o.bucket_id='consultation-audio' and o.name=g.path and (o.metadata->>'size')::bigint=44+g.samples*2) then return '{"status":409,"code":"upload_missing"}'; end if;
  update public.voice_segments set state='queued' where consultation_id=p_id and capture_id=s.capture_id and index=idx;
  insert into public.voice_jobs(consultation_id,kind,generation,segment_index,capture_id) values(p_id,'transcribe',0,idx,s.capture_id);
  update public.consultations set recording_duration_seconds=(select sum(samples)/16000 from public.voice_segments where consultation_id=p_id and state<>'uploading') where id=p_id;
  perform public.voice_kick();
 end if;
 return jsonb_build_object('status',200,'path',g.path);
end $$;

create function public.voice_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.voice_jobs%rowtype; g public.voice_segments%rowtype;
begin
 update public.voice_segments set transcript=null,state='expired' where expires_at<=now() and state<>'expired';
 update public.voice_jobs expired_job set input=null,state=case when state in ('queued','processing') then 'cancelled' else state end
 from public.voice_sessions s where s.consultation_id=expired_job.consultation_id and s.capture_expires_at<=now() and expired_job.capture_id is not null;
 update public.voice_jobs set state='failed',lease=null where state='processing' and lease_until<now() and attempts>=3;
 update public.voice_segments seg set state='failed' where state='queued' and exists(select 1 from public.voice_jobs failed_job where failed_job.consultation_id=seg.consultation_id and failed_job.segment_index=seg.index and failed_job.kind='transcribe' and failed_job.state='failed');
 update public.voice_sessions s set ai_state='failed',error_code='processing_failed' where ai_state in ('queued','processing') and exists(select 1 from public.voice_jobs failed_job where failed_job.consultation_id=s.consultation_id and failed_job.generation=s.generation and failed_job.kind='analyze' and failed_job.state in ('failed','cancelled'));
 select j0.* into j from public.voice_jobs j0 join public.voice_sessions s0 on s0.consultation_id=j0.consultation_id join public.doctors d on d.id=s0.doctor_id
 where d.deactivated_at is null and s0.final is null and j0.attempts<3 and j0.available_at<=now() and (j0.state='queued' or j0.state='processing' and j0.lease_until<now())
 and (j0.kind='transcribe' or not exists(select 1 from public.voice_segments g0 where g0.consultation_id=j0.consultation_id and g0.state in ('uploading','queued')))
 order by case when j0.kind='transcribe' then 0 else 1 end,j0.created_at for update of s0 skip locked limit 1;
 if not found then return null; end if;
 update public.voice_jobs set state='processing',attempts=attempts+1,lease=gen_random_uuid(),lease_until=now()+interval '3 minutes' where id=j.id returning * into j;
 if j.kind='transcribe' then
  select * into g from public.voice_segments where consultation_id=j.consultation_id and capture_id=j.capture_id and index=j.segment_index;
  return to_jsonb(j)||jsonb_build_object('segment',to_jsonb(g)-'transcript');
 end if;
 update public.voice_sessions set ai_state='processing' where consultation_id=j.consultation_id;
 return to_jsonb(j)||jsonb_build_object('input',j.input||jsonb_build_object('transcript',coalesce((select string_agg(transcript,E'\n' order by index) from public.voice_segments where consultation_id=j.consultation_id and capture_id=j.capture_id and state='completed'),''),
 'missingAudio',exists(select 1 from public.voice_segments where consultation_id=j.consultation_id and capture_id=j.capture_id and state in ('failed','expired'))));
end $$;
create function public.voice_complete(p_job uuid,p_lease uuid,p_output jsonb,p_error text default null) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.voice_jobs%rowtype; s public.voice_sessions%rowtype;
begin
 -- Misma jerarquía que los comandos médicos: sesión antes de consulta/trabajos.
 select s0.* into s from public.voice_sessions s0 join public.voice_jobs j0 on j0.consultation_id=s0.consultation_id where j0.id=p_job for update of s0;
 select * into j from public.voice_jobs where id=p_job for update;
 if not found or j.state<>'processing' or j.lease is distinct from p_lease or j.lease_until<=now() or s.final is not null then return false; end if;
 if j.capture_id is not null and s.capture_expires_at<=now() then
  update public.voice_jobs set state='cancelled',input=null where id=p_job; return false;
 end if;
 if p_error is not null then
  update public.voice_jobs set state=case when attempts>=3 then 'failed' else 'queued' end,lease=null,available_at=now()+interval '10 seconds' where id=p_job;
  if j.attempts>=3 then
   if j.kind='transcribe' then update public.voice_segments set state='failed' where consultation_id=j.consultation_id and index=j.segment_index;
   else update public.voice_sessions set ai_state='failed',error_code='processing_failed' where consultation_id=j.consultation_id; end if;
  end if;
  return true;
 end if;
 if j.kind='transcribe' then
  if jsonb_typeof(p_output)<>'string' or length(p_output#>>'{}')>12000 then return false; end if;
  update public.voice_segments set transcript=p_output#>>'{}',state='completed' where consultation_id=j.consultation_id and index=j.segment_index;
 else
  if not public.voice_valid('document',p_output) then return false; end if;
  if s.version<>(j.input->>'version')::integer or s.generation<>j.generation then update public.voice_jobs set state='cancelled',input=null where id=p_job; return false; end if;
  update public.voice_sessions set document=p_output,ai_output=p_output,ai_state='completed',error_code=null,version=version+1 where consultation_id=j.consultation_id;
  update public.consultations set ai_generated_at=now(),last_activity_at=now() where id=j.consultation_id;
 end if;
 -- Transcripts remain only in their expiring segment table, never in job receipts.
 update public.voice_jobs set state='completed',input=case when kind='analyze' then input else null end,output=case when kind='analyze' then p_output else null end,lease=null where id=p_job;
 return true;
end $$;
create function public.voice_expired_files() returns table(path text) language sql security definer set search_path='' as $$
 select o.name from storage.objects o where bucket_id='consultation-audio' and not exists(select 1 from public.voice_segments g where g.path=o.name and g.expires_at>now()) limit 500;
$$;
revoke all on function public.voice_valid(text,jsonb),public.voice_empty(),public.voice_kick(),public.voice_start(uuid,uuid,jsonb,uuid[]),public.voice_read(uuid),public.voice_command(uuid,jsonb),public.voice_segment(uuid,jsonb,boolean),public.voice_storage_allowed(text),public.voice_claim(),public.voice_complete(uuid,uuid,jsonb,text),public.voice_expired_files() from public,anon,authenticated,service_role;
grant execute on function public.voice_start(uuid,uuid,jsonb,uuid[]),public.voice_read(uuid),public.voice_command(uuid,jsonb),public.voice_segment(uuid,jsonb,boolean),public.voice_storage_allowed(text) to authenticated;
grant execute on function public.voice_claim(),public.voice_complete(uuid,uuid,jsonb,text),public.voice_expired_files() to service_role;
select cron.schedule('voice-worker','* * * * *','select public.voice_kick();');
