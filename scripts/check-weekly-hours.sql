-- Runs after check-hospitals.sql in the same rollback-only local transaction.
reset role;
insert into auth.users(id,email) values('93000000-0000-4000-8000-000000000051','weekly-hours@example.test');
insert into public.doctors(id,name,email,license_number,organization_id) values('93000000-0000-4000-8000-000000000051','Horarios semanales','weekly-hours@example.test','TEST','93000000-0000-4000-8000-000000000001');
create function pg_temp.weekly_request(doc uuid, mode text, intervals jsonb) returns jsonb language sql as $$
 select jsonb_build_object('operationId',gen_random_uuid(),'kind','weekly_hours','data',jsonb_build_object('id',gen_random_uuid(),'doctorId',doc,'mode',mode,'intervals',intervals,'expectedRules',coalesce((select jsonb_agg(jsonb_build_object('id',r->>'id','version',r->'version')) from jsonb_array_elements(public.schedule_read(current_date)->'rules') r where r->>'doctor_id'=doc::text),'[]')))
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000015',true);
do $$ declare doc uuid:='93000000-0000-4000-8000-000000000051'; d date:=current_date+70; p uuid; a uuid:=gen_random_uuid(); block_id uuid:=gen_random_uuid(); r jsonb; req jsonb; stale jsonb; intervals jsonb; st timestamptz; begin
 assert not has_function_privilege('authenticated','public.schedule_save_weekly(jsonb)','execute'),'No direct helper access';
 r:=public.register_patient('{"first_name":"Prueba","last_name":"Horarios","full_name":"Prueba Horarios","document_unknown":true,"birth_date_unknown":true,"no_contact":true,"coverage_status":"unknown"}',gen_random_uuid()); p:=(r->>'patientId')::uuid; assert p is not null,r::text;
 r:=public.schedule_slots(doc,d,30); assert r->>'status'='200',r::text;
 assert exists(select 1 from jsonb_array_elements(r->'slots') x where x->>'label'='00:00'),'Midnight available';
 assert exists(select 1 from jsonb_array_elements(r->'slots') x where x->>'label'='23:00'),'Late hours available';
 assert jsonb_array_length(public.schedule_slots(doc,d+1,30)->'slots')>0,'Every weekday available';
 req:=jsonb_build_object('operationId',gen_random_uuid(),'kind','appointment','data',jsonb_build_object('id',a,'version',0,'doctorId',doc,'patientId',p,'localStart',d||'T23:00','minutes',30));
 r:=public.schedule_command(req); assert r->>'status'='200',r::text;
 assert public.schedule_command(req)=r,'Unrestricted booking retry';
 assert not exists(select 1 from jsonb_array_elements(public.schedule_slots(doc,d,30)->'slots') x where x->>'label'='23:00'),'Occupied slot excluded';
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','exception','data',jsonb_build_object('id',block_id,'version',0,'doctorId',doc,'day',d,'from','09:00','until','10:00','type','blocked','reason','Ausencia de prueba')));assert r->>'status'='200',r::text;
 assert not exists(select 1 from jsonb_array_elements(public.schedule_slots(doc,d,30)->'slots') x where x->>'label'='09:00'),'Absence blocks unrestricted slots';
 intervals:=jsonb_build_array(jsonb_build_object('weekday',extract(dow from d),'from','10:00','until','12:00'),jsonb_build_object('weekday',extract(dow from d),'from','16:00','until','19:00'));
 req:=pg_temp.weekly_request(doc,'weekly',intervals);stale:=pg_temp.weekly_request(doc,'weekly',intervals);
 r:=public.schedule_impact(req);assert r->>'status'='200' and (r->>'total')::int>=1,r::text;
 assert not exists(select 1 from jsonb_array_elements(public.schedule_read(d)->'rules') x where x->>'doctor_id'=doc::text),'Preview rolls back complete week';
 r:=public.schedule_command(req); assert r->>'status'='200',r::text; assert public.schedule_command(req)=r,'Whole-week retry';
 assert public.schedule_command(stale)->>'code'='version_conflict','Concurrent full-week write rejected';
 assert (select (x->>'needs_rescheduling')::boolean from jsonb_array_elements(public.schedule_read(d)->'appointments') x where x->>'id'=a::text),'Existing reservation preserved and marked';
 r:=public.schedule_slots(doc,d,30);
 assert exists(select 1 from jsonb_array_elements(r->'slots') x where x->>'label'='10:00'),'Morning hours';
 assert exists(select 1 from jsonb_array_elements(r->'slots') x where x->>'label'='16:00'),'Afternoon hours';
 assert not exists(select 1 from jsonb_array_elements(r->'slots') x where x->>'label'='13:00'),'Split-hours gap blocked';
 assert jsonb_array_length(public.schedule_slots(doc,d+1,30)->'slots')=0,'Disabled weekday closed';
 req:=pg_temp.weekly_request(doc,'weekly',intervals||jsonb_build_array(jsonb_build_object('weekday',extract(dow from d),'from','11:00','until','13:00')));
 assert public.schedule_command(req)->>'status'='400','Overlapping intervals rejected';
 assert public.schedule_command(pg_temp.weekly_request(doc,'weekly','[]'))->>'status'='400','Empty weekly schedule rejected';
 req:=pg_temp.weekly_request(doc,'unrestricted','[]');r:=public.schedule_command(req);assert r->>'status'='200',r::text;
 assert jsonb_array_length(public.schedule_slots(doc,d+1,30)->'slots')>0,'Returning to unrestricted opens other weekdays';
 assert not exists(select 1 from jsonb_array_elements(public.schedule_slots(doc,d,30)->'slots') x where x->>'label'='09:00'),'Absence survives weekly reset';
 assert not (select (x->>'needs_rescheduling')::boolean from jsonb_array_elements(public.schedule_read(d)->'appointments') x where x->>'id'=a::text),'Unrestricted clears obsolete warning';
 perform set_config('test.weekly_request',pg_temp.weekly_request(doc,'weekly',intervals)::text,true);
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000014',true);
do $$ begin assert public.schedule_command(current_setting('test.weekly_request')::jsonb)->>'status'='404','Other hospital rejected'; end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000011',true);
do $$ begin assert public.schedule_command(current_setting('test.weekly_request')::jsonb)->>'status'='404','Colleague cannot edit another doctor'; end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000051',true);
do $$ begin assert public.schedule_command(current_setting('test.weekly_request')::jsonb)->>'status'='200','Doctor can edit own week'; end $$;
