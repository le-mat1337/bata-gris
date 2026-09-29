-- Antecedentes seleccionables: fixtures ficticios con rollback; no toca consultas existentes.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id) values('aaaaaaaa-0031-4000-8000-000000000001'),('aaaaaaaa-0031-4000-8000-000000000002');
insert into public.doctors(id,name,email,license_number) values('aaaaaaaa-0031-4000-8000-000000000001','Prueba contexto','context-a@example.invalid','TEST'),('aaaaaaaa-0031-4000-8000-000000000002','Otro médico','context-b@example.invalid','TEST');
select set_config('request.jwt.claim.sub','aaaaaaaa-0031-4000-8000-000000000001',true);
create function pg_temp.expect(ok boolean, message text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'FAIL: %',message; end if; end $$;
do $$ declare r jsonb; doc jsonb:=jsonb_set(public.voice_empty(),'{summary}','"Antecedente ficticio original"'); pid uuid; foreign_pid uuid; old_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); current_id uuid:=gen_random_uuid(); foreign_id uuid:=gen_random_uuid(); req jsonb; refs jsonb; job public.voice_jobs%rowtype;
begin
 r:=public.voice_start(old_id,null,'{"first_name":"Caso","last_name":"Contexto","full_name":"Caso Contexto","no_last_name":false,"dni":"31123456","document_type":"dni","document_country":"AR","birth_date":null}'); pid:=(r->>'patientId')::uuid;
 r:=public.voice_command(old_id,jsonb_build_object('kind','save','operationId',gen_random_uuid(),'version',0,'document',doc));
 r:=public.voice_command(old_id,jsonb_build_object('kind','finalize','operationId',gen_random_uuid(),'version',1,'reviewed',true));
 r:=public.voice_start(other_id,pid);
 r:=public.voice_command(other_id,jsonb_build_object('kind','save','operationId',gen_random_uuid(),'version',0,'document',jsonb_set(doc,'{summary}','"Otro antecedente ficticio"')));
 r:=public.voice_command(other_id,jsonb_build_object('kind','finalize','operationId',gen_random_uuid(),'version',1,'reviewed',true));
 r:=public.voice_start(current_id,pid); r:=public.voice_read(current_id);
 perform pg_temp.expect(jsonb_array_length(r->'record'->'available_sources')=2 and jsonb_array_length(r->'record'->'selected_sources')=2,'history available before recording, all selected');
 refs:=jsonb_build_array(jsonb_build_object('id',old_id,'revision',1));
 req:=jsonb_build_object('kind','context','operationId',gen_random_uuid(),'version',0,'selected',refs);
 r:=public.voice_command(current_id,req); perform pg_temp.expect(r->>'status'='200','selection saved');
 perform pg_temp.expect((public.voice_command(current_id,req))->'record'->>'version'='1','selection idempotent');
 perform pg_temp.expect((public.voice_read(current_id))->'record'->'selected_sources'=refs,'selection survives reload');
 perform pg_temp.expect((public.voice_command(current_id,req||jsonb_build_object('operationId',gen_random_uuid())))->>'code'='version_conflict','concurrent selection rejected');
 perform pg_temp.expect((public.voice_command(current_id,jsonb_build_object('kind','context','operationId',gen_random_uuid(),'version',1,'selected',refs||refs)))->>'code'='invalid_sources','duplicate selections rejected');
 perform pg_temp.expect((public.voice_command(current_id,jsonb_build_object('kind','context','operationId',gen_random_uuid(),'version',1,'selected',jsonb_build_array(jsonb_build_object('id',old_id,'revision',99)))))->>'code'='invalid_sources','invented revision rejected');
 -- Nueva revisión histórica: la selección anterior debe actualizarse antes de generar.
 r:=public.voice_command(old_id,jsonb_build_object('kind','amend','operationId',gen_random_uuid(),'version',2));
 r:=public.voice_command(old_id,jsonb_build_object('kind','save','operationId',gen_random_uuid(),'version',3,'document',jsonb_set(doc,'{summary}','"Revisión posterior no seleccionada"')));
 r:=public.voice_command(old_id,jsonb_build_object('kind','finalize','operationId',gen_random_uuid(),'version',4,'reviewed',true));
 r:=public.voice_command(current_id,jsonb_build_object('kind','save','operationId',gen_random_uuid(),'version',1,'document',doc));
 perform pg_temp.expect((public.voice_command(current_id,jsonb_build_object('kind','generate','operationId',gen_random_uuid(),'version',2,'segmentCount',0)))->>'code'='sources_outdated','old selection cannot generate');
 perform pg_temp.expect((public.voice_command(current_id,jsonb_build_object('kind','context','operationId',gen_random_uuid(),'version',2,'selected',refs)))->>'code'='sources_outdated','old selection cannot be submitted');
 perform pg_temp.expect((public.voice_read(current_id))->'record'->'available_sources' @> jsonb_build_array(jsonb_build_object('id',old_id,'revision',2)),'read exposes latest confirmed version');
 r:=public.voice_command(current_id,jsonb_build_object('kind','context','operationId',gen_random_uuid(),'version',2,'selected',jsonb_build_array(jsonb_build_object('id',old_id,'revision',2))));
 perform pg_temp.expect(r->>'status'='200','update selected consultation to latest version');
 r:=public.voice_command(current_id,jsonb_build_object('kind','generate','operationId',gen_random_uuid(),'version',3,'segmentCount',0));
 perform pg_temp.expect(r->>'status'='200','generate selected context');
 perform pg_temp.expect(jsonb_array_length(r->'record'->'sources')=1 and r->'record'->'sources'->0->>'revision'='2' and r->'record'->'sources'->0->'document'->>'summary'='Revisión posterior no seleccionada','only latest selected version enters analysis');
 select * into job from public.voice_jobs where consultation_id=current_id and kind='analyze';
 perform pg_temp.expect(jsonb_array_length(job.input->'sources')=1,'excluded consultation absent from job input');
 perform pg_temp.expect((public.voice_command(current_id,jsonb_build_object('kind','context','operationId',gen_random_uuid(),'version',4,'selected','[]'::jsonb)))->>'code'='processing','cannot alter selection while processing');
 update public.voice_jobs set state='processing',lease=gen_random_uuid(),lease_until=now()+interval '3 minutes' where id=job.id returning * into job;
 perform pg_temp.expect(public.voice_complete(job.id,job.lease,doc),'complete selected analysis');
 r:=public.voice_command(current_id,jsonb_build_object('kind','context','operationId',gen_random_uuid(),'version',5,'selected','[]'::jsonb));
 perform pg_temp.expect(r->>'status'='200','empty selection allowed after generation');
 perform pg_temp.expect((public.voice_command(current_id,jsonb_build_object('kind','finalize','operationId',gen_random_uuid(),'version',6,'reviewed',true)))->>'code'='context_changed','cannot sign document under changed source selection');
 r:=public.voice_command(current_id,jsonb_build_object('kind','generate','operationId',gen_random_uuid(),'version',6,'segmentCount',0));
 perform pg_temp.expect(r->>'status'='200' and r->'record'->'sources'='[]'::jsonb,'new generation can use no antecedents');
 -- Cambio manual cancela el trabajo de fixture antes de continuar los casos de aislamiento.
 r:=public.voice_command(current_id,jsonb_build_object('kind','save','operationId',gen_random_uuid(),'version',7,'document',doc));
 perform set_config('request.jwt.claim.sub','aaaaaaaa-0031-4000-8000-000000000002',true);
 perform pg_temp.expect((public.voice_read(current_id))->>'status'='404','other doctor cannot see context');
 r:=public.voice_start(foreign_id,null,'{"first_name":"Otro","last_name":"Paciente","full_name":"Otro Paciente","no_last_name":false,"dni":"32123456","document_type":"dni","document_country":"AR","birth_date":null}');foreign_pid:=(r->>'patientId')::uuid;
 r:=public.voice_command(foreign_id,jsonb_build_object('kind','save','operationId',gen_random_uuid(),'version',0,'document',doc));
 r:=public.voice_command(foreign_id,jsonb_build_object('kind','finalize','operationId',gen_random_uuid(),'version',1,'reviewed',true));
 perform set_config('request.jwt.claim.sub','aaaaaaaa-0031-4000-8000-000000000001',true);
 perform pg_temp.expect((public.voice_command(current_id,jsonb_build_object('kind','context','operationId',gen_random_uuid(),'version',8,'selected',jsonb_build_array(jsonb_build_object('id',foreign_id,'revision',1)))))->>'code'='invalid_sources','cross-doctor source cannot be selected');
 -- Simula una fuente retirada por un operador: nunca se omite silenciosamente.
 update public.voice_sessions set selected_sources=refs where consultation_id=current_id;
 delete from public.voice_revisions where consultation_id=old_id and revision=1;
 perform pg_temp.expect((public.voice_command(current_id,jsonb_build_object('kind','generate','operationId',gen_random_uuid(),'version',8,'segmentCount',0)))->>'code'='sources_unavailable','unavailable selected source blocks generation');
end $$;
rollback;
