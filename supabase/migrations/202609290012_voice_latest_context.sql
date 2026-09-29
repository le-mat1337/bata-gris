-- Últimas versiones confirmadas para nuevas selecciones y generaciones.
-- No reescribe fuentes históricas, documentos ni selecciones existentes.
create or replace function public.voice_read(p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.voice_sessions%rowtype;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 select * into s from public.voice_sessions where consultation_id=p_id and doctor_id=auth.uid();
 if not found then return '{"status":404}'; end if;
 return jsonb_build_object('status',200,'record',to_jsonb(s)||jsonb_build_object(
 'available_sources',public.voice_context_candidates(p_id),
 'segments',coalesce((select jsonb_agg(jsonb_build_object('index',index,'samples',samples,'state',case when expires_at<=now() then 'expired' else state end) order by index) from public.voice_segments where consultation_id=p_id and capture_id=s.capture_id),'[]'::jsonb),
 'revisions',coalesce((select jsonb_agg(snapshot order by revision desc) from public.voice_revisions where consultation_id=p_id),'[]'::jsonb)));
end $$;

create or replace function public.voice_command(p_id uuid,p_request jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.voice_sessions%rowtype; c public.consultations%rowtype; command_kind text:=p_request->>'kind'; op uuid; prior jsonb; doc jsonb; snap jsonb; count_segments integer; revision integer; recovering record; response jsonb; candidates jsonb;
begin
 if not public.clinical_active() then return '{"status":403}'; end if;
 if not public.voice_valid('command',p_request) then return '{"status":400}'; end if;
 select * into s from public.voice_sessions where consultation_id=p_id and doctor_id=auth.uid() for update;
 if not found then return '{"status":404}'; end if;
 select * into c from public.consultations where id=p_id for update;
 op:=(p_request->>'operationId')::uuid;
 select request into prior from public.voice_operations where consultation_id=p_id and operation_id=op;
 if found then
  if prior<>jsonb_build_object('hash',encode(sha256(convert_to(p_request::text,'UTF8')),'hex')) then return '{"status":409,"code":"operation_mismatch"}'; end if;
  return public.voice_read(p_id);
 end if;
 if s.version<>(p_request->>'version')::integer then return '{"status":409,"code":"version_conflict"}'; end if;
 if s.final is not null and command_kind<>'amend' then return '{"status":409,"code":"confirmed"}'; end if;
 if command_kind='context' then
  if s.ai_state in ('queued','processing') then return '{"status":409,"code":"processing"}'; end if;
  candidates:=public.voice_context_candidates(p_id);
  if jsonb_array_length(p_request->'selected')<>(select count(distinct (r->>'id')) from jsonb_array_elements(p_request->'selected') r)
   or exists(select 1 from jsonb_array_elements(p_request->'selected') r where not exists(
    select 1 from jsonb_array_elements(candidates) a where a->>'id'=r->>'id'))
   or jsonb_array_length(public.voice_resolve_sources(p_id,p_request->'selected'))<>jsonb_array_length(p_request->'selected') then return '{"status":400,"code":"invalid_sources"}'; end if;
  if exists(select 1 from jsonb_array_elements(p_request->'selected') r where not exists(
    select 1 from jsonb_array_elements(candidates) a where a->>'id'=r->>'id' and a->>'revision'=r->>'revision')) then
   return jsonb_build_object('status',409,'code','sources_outdated','record',public.voice_read(p_id)->'record');
  end if;
  update public.voice_sessions set available_sources=candidates,selected_sources=public.voice_source_refs(p_request->'selected') where consultation_id=p_id;
 elsif command_kind='cancel_context' then
  if s.ai_state in ('queued','processing') then return '{"status":409,"code":"processing"}'; end if;
  if s.generation=0 then return '{"status":400,"code":"invalid_sources"}'; end if;
  -- Restore only the analysis' own immutable references; callers cannot supply old versions.
  update public.voice_sessions set selected_sources=public.voice_source_refs(s.sources) where consultation_id=p_id;
 elsif command_kind='save' then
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
  if jsonb_array_length(public.voice_resolve_sources(p_id,s.selected_sources))<>jsonb_array_length(s.selected_sources) then return '{"status":409,"code":"sources_unavailable"}'; end if;
  -- This candidate snapshot is both validated and copied into the generation job.
  candidates:=public.voice_context_candidates(p_id);
  select coalesce(jsonb_agg(a order by a->>'date' desc,a->>'id'),'[]'::jsonb) into prior
   from jsonb_array_elements(candidates) a where exists(select 1 from jsonb_array_elements(s.selected_sources) r where r->>'id'=a->>'id');
  if jsonb_array_length(prior)<>jsonb_array_length(s.selected_sources) then return '{"status":409,"code":"sources_unavailable"}'; end if;
  if public.voice_source_refs(prior)<>public.voice_source_refs(s.selected_sources) then
   return jsonb_build_object('status',409,'code','sources_outdated','record',public.voice_read(p_id)->'record');
  end if;
  update public.voice_sessions set available_sources=candidates,sources=prior,ai_state='queued',error_code=null,generation=generation+1,capture_sealed=true,expected_segments=count_segments where consultation_id=p_id;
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
  if s.generation>0 and public.voice_source_refs(s.sources)<>public.voice_source_refs(s.selected_sources) then return '{"status":409,"code":"context_changed"}'; end if;
  doc:=s.document;
  if btrim(doc->>'summary')='' then return '{"status":400,"code":"summary_required"}'; end if;
  if doc->'triage'->'level'<>'null'::jsonb and btrim(doc->'triage'->>'rationale')='' then return '{"status":400,"code":"triage_reason_required"}'; end if;
  select coalesce(max(r.revision),0)+1 into revision from public.voice_revisions r where consultation_id=p_id;
  snap:=jsonb_build_object('document',doc,'sources',s.sources,'confirmedAt',now(),'aiState',case when s.ai_state in ('queued','processing') then 'incomplete' else s.ai_state end,'revision',revision,'generation',s.generation,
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

