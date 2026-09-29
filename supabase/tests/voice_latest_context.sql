-- Última versión para nuevas selecciones; fuentes históricas inmutables. Fixtures con rollback.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values('aaaaaaaa-0032-4000-8000-000000000001');
insert into public.doctors(id,name,email,license_number) values('aaaaaaaa-0032-4000-8000-000000000001','Prueba versiones','latest@example.invalid','TEST');
select set_config('request.jwt.claim.sub','aaaaaaaa-0032-4000-8000-000000000001',true);
create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'FAIL: %',message; end if; end $$;
create function pg_temp.command(id uuid, payload jsonb) returns jsonb language sql as $$
 select public.voice_command(id,payload||jsonb_build_object('operationId',gen_random_uuid(),'version',(public.voice_read(id)->'record'->>'version')::integer));
$$;
do $$ declare old_id uuid:=gen_random_uuid(); current_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); future_id uuid:=gen_random_uuid(); patient_id uuid; r jsonb; refs jsonb; used jsonb; doc jsonb:=jsonb_set(public.voice_empty(),'{summary}','"Documento ficticio"'); job public.voice_jobs%rowtype; request jsonb; jobs_before integer;
begin
 r:=public.voice_start(old_id,null,'{"first_name":"Caso","last_name":"Versiones","full_name":"Caso Versiones","no_last_name":false,"dni":"32123987","document_type":"dni","document_country":"AR","birth_date":null}'); patient_id:=(r->>'patientId')::uuid;
 perform pg_temp.command(old_id,jsonb_build_object('kind','save','document',doc));
 perform pg_temp.command(old_id,'{"kind":"finalize","reviewed":true}');
 perform public.voice_start(current_id,patient_id);
 refs:=jsonb_build_array(jsonb_build_object('id',old_id,'revision',1));
 perform pg_temp.expect((pg_temp.command(current_id,'{"kind":"cancel_context"}'))->>'status'='400','cannot cancel without a previous analysis');
 perform pg_temp.expect((pg_temp.command(current_id,jsonb_build_object('kind','cancel_context','selected',refs)))->>'status'='400','cancel rejects caller-supplied references');
 -- An unfinished correction never replaces the last confirmed document.
 perform pg_temp.command(old_id,'{"kind":"amend"}');
 perform pg_temp.command(old_id,jsonb_build_object('kind','save','document',jsonb_set(doc,'{summary}','"Corrección pendiente"')));
 r:=public.voice_read(current_id);
 perform pg_temp.expect(r->'record'->'available_sources'->0->>'revision'='1' and r->'record'->'available_sources'->0->'document'->>'summary'='Documento ficticio','pending correction exposes only last confirmed document');
 perform pg_temp.command(current_id,jsonb_build_object('kind','save','document',doc));
 request:=jsonb_build_object('kind','generate','segmentCount',0,'operationId',gen_random_uuid(),'version',(public.voice_read(current_id)->'record'->>'version')::integer);
 r:=public.voice_command(current_id,request); perform pg_temp.expect(r->>'status'='200','generate during draft correction'); used:=r->'record'->'sources';
 perform pg_temp.expect((pg_temp.command(current_id,'{"kind":"cancel_context"}'))->>'code'='processing','cannot cancel while processing');
 select * into job from public.voice_jobs where consultation_id=current_id and kind='analyze';
 update public.voice_jobs set state='processing',lease=gen_random_uuid(),lease_until=now()+interval '3 minutes' where id=job.id returning * into job;
 perform pg_temp.expect(public.voice_complete(job.id,job.lease,doc),'fixture analysis completes');
 perform pg_temp.command(old_id,'{"kind":"finalize","reviewed":true}');
 r:=public.voice_read(current_id);
 perform pg_temp.expect(r->'record'->'available_sources'->0->>'revision'='2' and r->'record'->'sources'=used,'candidates refresh without rewriting effective sources');
 select count(*) into jobs_before from public.voice_jobs where consultation_id=current_id;
 perform pg_temp.expect((public.voice_command(current_id,request))->>'status'='200','successful generation replay remains idempotent after newer revision');
 perform pg_temp.expect((select count(*)=jobs_before from public.voice_jobs where consultation_id=current_id),'replay creates no jobs');
 perform pg_temp.expect((pg_temp.command(current_id,jsonb_build_object('kind','context','selected',refs)))->>'code'='sources_outdated','cannot select historical version');
 r:=pg_temp.command(current_id,jsonb_build_object('kind','context','selected',jsonb_build_array(jsonb_build_object('id',old_id,'revision',2))));
 perform pg_temp.expect(r->>'status'='200','latest version can be selected');
 perform pg_temp.expect((pg_temp.command(current_id,'{"kind":"finalize","reviewed":true}'))->>'code'='context_changed','changed selection requires regeneration or cancellation');
 request:=jsonb_build_object('kind','cancel_context','operationId',gen_random_uuid(),'version',(public.voice_read(current_id)->'record'->>'version')::integer);
 r:=public.voice_command(current_id,request);
 perform pg_temp.expect(r->>'status'='200' and r->'record'->'selected_sources'=refs and r->'record'->'sources'=used,'cancel restores exact analysis references');
 perform pg_temp.expect((public.voice_command(current_id,request))->'record'->'version'=r->'record'->'version','cancellation is idempotent');
 perform pg_temp.expect((pg_temp.command(current_id,'{"kind":"generate","segmentCount":0}'))->>'code'='sources_outdated','restored historical references cannot generate again');
 r:=pg_temp.command(current_id,'{"kind":"finalize","reviewed":true}');
 perform pg_temp.expect(r->>'status'='200' and r->'record'->'final'->'sources'=used,'existing analysis can finalize with historical sources');
 perform pg_temp.expect((pg_temp.command(current_id,'{"kind":"cancel_context"}'))->>'code'='confirmed','confirmed consultation cannot change context');
 -- Same doctor, different patient; and same patient but a later encounter.
 r:=public.voice_start(other_id,null,'{"first_name":"Otro","last_name":"Paciente","full_name":"Otro Paciente","no_last_name":false,"dni":"33123987","document_type":"dni","document_country":"AR","birth_date":null}');
 perform pg_temp.command(other_id,jsonb_build_object('kind','save','document',doc)); perform pg_temp.command(other_id,'{"kind":"finalize","reviewed":true}');
 perform public.voice_start(future_id,patient_id); perform pg_temp.command(future_id,jsonb_build_object('kind','save','document',doc)); perform pg_temp.command(future_id,'{"kind":"finalize","reviewed":true}');
 update public.consultations set created_at=now()+interval '1 day' where id=future_id;
 perform pg_temp.command(current_id,'{"kind":"amend"}');
 perform pg_temp.expect((pg_temp.command(current_id,jsonb_build_object('kind','context','selected',jsonb_build_array(jsonb_build_object('id',other_id,'revision',1)))))->>'code'='invalid_sources','different patient cannot be selected');
 perform pg_temp.expect((pg_temp.command(current_id,jsonb_build_object('kind','context','selected',jsonb_build_array(jsonb_build_object('id',future_id,'revision',1)))))->>'code'='invalid_sources','later encounter cannot be selected');
 perform pg_temp.expect(not exists(select 1 from jsonb_array_elements(public.voice_read(current_id)->'record'->'available_sources') a where a->>'id'=future_id::text),'future encounter is absent from candidates');
end $$;
rollback;
