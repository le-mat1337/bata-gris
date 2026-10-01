-- Runs after new migrations in one transaction; caller rolls everything back.
insert into public.hospitals(id,name) values('93000000-0000-4000-8000-000000000001','Hospital prueba A'),('93000000-0000-4000-8000-000000000002','Hospital prueba B');
insert into auth.users(id,email) values
 ('93000000-0000-4000-8000-000000000011','hospital-doctor-a@example.test'),
 ('93000000-0000-4000-8000-000000000012','hospital-doctor-b@example.test'),
 ('93000000-0000-4000-8000-000000000013','hospital-secretary@example.test'),
 ('93000000-0000-4000-8000-000000000014','other-hospital@example.test');
insert into public.doctors(id,name,email,license_number,organization_id) values
 ('93000000-0000-4000-8000-000000000011','Médico A','hospital-doctor-a@example.test','TEST','93000000-0000-4000-8000-000000000001'),
 ('93000000-0000-4000-8000-000000000012','Médico B','hospital-doctor-b@example.test','TEST','93000000-0000-4000-8000-000000000001'),
 ('93000000-0000-4000-8000-000000000014','Otro médico','other-hospital@example.test','TEST','93000000-0000-4000-8000-000000000002');
insert into public.staff_profiles(user_id,hospital_id,role,name,email) values('93000000-0000-4000-8000-000000000013','93000000-0000-4000-8000-000000000001','secretary','Secretaría','hospital-secretary@example.test');
set local role authenticated;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000013',true);
do $$ declare r jsonb;p uuid;op uuid:=gen_random_uuid(); begin
 r:=public.register_patient('{"first_name":"Paciente","last_name":"Compartido","full_name":"Paciente Compartido","document_unknown":true,"birth_date_unknown":true,"no_contact":true,"coverage_status":"unknown"}',op);
 assert r ? 'patientId',r::text;p:=(r->>'patientId')::uuid;
 perform set_config('test.patient',p::text,true);
 assert (select count(*) from public.patients where id=p)=0,'Secretaria no lee tabla clínica';
 assert public.patient_admin_read(p)->>'full_name'='Paciente Compartido','Proyección administrativa';
 assert not public.patient_admin_read(p) ? 'complementary_studies','No expone estudios';
 assert public.ux05_write_patient('{"complementary_studies":"prohibido"}',p,1)->>'code'='invalid','No escribe estudios';
 assert public.register_patient('{"first_name":"Paciente","last_name":"Compartido","full_name":"Paciente Compartido","document_unknown":true,"birth_date_unknown":true,"no_contact":true,"coverage_status":"unknown"}',op)->>'patientId'=p::text,'Alta idempotente';
 assert public.voice_start(gen_random_uuid(),p)->>'status'='403','No inicia consulta';
 assert public.confirmed_document(gen_random_uuid()) is null,'No lee documento';
 r:=public.schedule_read(current_date,7);
 assert jsonb_array_length(r->'doctors')=2,'Secretaria ve ambos médicos';
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000011',true);
do $$ declare p uuid:=current_setting('test.patient')::uuid;r jsonb;cid uuid:=gen_random_uuid();begin
 assert (select count(*) from public.patients where id=p)=1,'Médico ve paciente del hospital';
 r:=public.voice_start(cid,p);assert r->>'status'='200',r::text;
 perform set_config('test.consultation',cid::text,true);
 r:=public.voice_command(cid,jsonb_build_object('kind','save','operationId',gen_random_uuid(),'version',0,'document',(public.voice_read(cid)->'record'->'document')||'{"summary":"Resumen confirmado de prueba"}'));
 assert r->>'status'='200',r::text;
 r:=public.voice_command(cid,jsonb_build_object('kind','finalize','operationId',gen_random_uuid(),'version',1,'reviewed',true));assert r->>'status'='200',r::text;
 assert jsonb_array_length(public.schedule_read(current_date)->'doctors')=1,'Médico ve su agenda';
 assert public.schedule_read(current_date,1,'93000000-0000-4000-8000-000000000012')->>'status'='404','No ve agenda del colega';
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000012',true);
do $$ declare p uuid:=current_setting('test.patient')::uuid;cid uuid:=current_setting('test.consultation')::uuid;r jsonb;begin
 assert (select count(*) from public.consultations where id=cid)=0,'No lee sesión de otro médico';
 assert public.confirmed_document(cid)->'document'->>'summary'='Resumen confirmado de prueba','Documento compartido';
 r:=public.hospital_history(p);assert jsonb_array_length(r->'rows')=1,'Historial compartido';
 r:=public.voice_start(gen_random_uuid(),p);assert r->>'status'='200',r::text;
 assert jsonb_array_length(public.voice_read((r->>'consultationId')::uuid)->'record'->'available_sources')=1,'Antecedentes del colega';
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000014',true);
do $$ begin
 assert public.patient_admin_read(current_setting('test.patient')::uuid) is null,'Hospital aislado';
 assert public.confirmed_document(current_setting('test.consultation')::uuid) is null,'Documento aislado';
 assert public.hospital_history(current_setting('test.patient')::uuid)->>'status'='404','Historial aislado';
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000013',true);
do $$ declare r jsonb;cmd jsonb;aid uuid:=gen_random_uuid();day date:=current_date+2;st timestamptz;doc uuid;begin
 foreach doc in array array['93000000-0000-4000-8000-000000000011'::uuid,'93000000-0000-4000-8000-000000000012'::uuid] loop
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','rule','data',jsonb_build_object('id',gen_random_uuid(),'version',0,'doctorId',doc,'weekday',extract(dow from day),'from','09:00','until','13:00','validFrom',current_date)));
 assert r->>'status'='200',r::text;
 end loop;
 r:=public.schedule_slots('93000000-0000-4000-8000-000000000011',day,30);assert jsonb_array_length(r->'slots')>0,r::text;
 st:=(r->'slots'->0->>'start')::timestamptz;
 cmd:=jsonb_build_object('operationId',gen_random_uuid(),'kind','appointment','data',jsonb_build_object('id',aid,'version',0,'doctorId','93000000-0000-4000-8000-000000000011','patientId',current_setting('test.patient'),'start',st,'minutes',30,'overbook',false));
 r:=public.schedule_command(cmd);assert r->>'status'='200',r::text;
 assert public.schedule_command(cmd)=r,'Reserva idempotente';
 perform set_config('test.appointment',aid::text,true);perform set_config('test.start',st::text,true);
 cmd:=jsonb_set(cmd,'{operationId}',to_jsonb(gen_random_uuid()));cmd:=jsonb_set(cmd,'{data,id}',to_jsonb(gen_random_uuid()));
 r:=public.schedule_command(cmd);assert r->>'code'='slot_taken',r::text;
 cmd:=jsonb_set(cmd,'{data,doctorId}','"93000000-0000-4000-8000-000000000012"');
 r:=public.schedule_command(cmd);assert r->>'code'='patient_overlap',r::text;
 cmd:=jsonb_set(cmd,'{data,overbook}','true');r:=public.schedule_command(cmd);assert r->>'status'='403','Secretaria no autoriza sobre turno';
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','status','data',jsonb_build_object('id',aid,'version',0,'state','cancelled','reason','prueba')));assert r->>'code'='version_conflict',r::text;
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','appointment','data',jsonb_build_object('id',aid,'version',1,'doctorId','93000000-0000-4000-8000-000000000012','patientId',current_setting('test.patient'),'start',st,'minutes',30,'overbook',false,'reason','Reasignación')));assert r->>'status'='200',r::text;
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','exception','data',jsonb_build_object('id',gen_random_uuid(),'version',0,'doctorId','93000000-0000-4000-8000-000000000012','day',day,'from','09:00','until','12:00','type','blocked','reason','Ausencia')));assert r->>'status'='200',r::text;
 r:=public.schedule_read(day,1,'93000000-0000-4000-8000-000000000012');assert (r->'appointments'->0->>'needs_rescheduling')::boolean,'Bloqueo señala reserva';
end $$;
-- Walk-in and independent clinical/operational completion.
do $$ declare r jsonb;aid uuid:=gen_random_uuid();begin
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','walk_in','data',jsonb_build_object('id',aid,'version',0,'doctorId','93000000-0000-4000-8000-000000000011','patientId',current_setting('test.patient'))));assert r->>'status'='200',r::text;
 perform set_config('test.walkin',aid::text,true);
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','status','data',jsonb_build_object('id',aid,'version',1,'state','in_progress')));assert r->>'status'='403','Secretaría no inicia atención';
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000011',true);
do $$ declare r jsonb;aid uuid:=current_setting('test.walkin')::uuid;begin
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','status','data',jsonb_build_object('id',aid,'version',1,'state','in_progress')));assert r->>'status'='200',r::text;
 assert (r->'appointment'->>'consultation_id') is not null,'Consulta vinculada';
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','status','data',jsonb_build_object('id',aid,'version',2,'state','attended')));assert r->>'status'='200',r::text;
 assert (select status from public.consultations where id=(r->'appointment'->>'consultation_id')::uuid)='draft','Terminar atención no finaliza documento';
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','request','data',jsonb_build_object('id',gen_random_uuid(),'consultationId',current_setting('test.consultation'),'dueDate',current_date+10)));assert r->>'status'='200',r::text;
end $$;
-- A correction remains private while colleagues continue reading the signed version.
do $$ declare r jsonb;cid uuid:=current_setting('test.consultation')::uuid;begin
 r:=public.voice_command(cid,jsonb_build_object('kind','amend','operationId',gen_random_uuid(),'version',2));assert r->>'status'='200',r::text;
 r:=public.voice_command(cid,jsonb_build_object('kind','save','operationId',gen_random_uuid(),'version',3,'document',(r->'record'->'document')||'{"summary":"BORRADOR PRIVADO"}'));assert r->>'status'='200',r::text;
end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000012',true);
do $$ begin assert public.confirmed_document(current_setting('test.consultation')::uuid)->'document'->>'summary'='Resumen confirmado de prueba','Corrección privada conserva confirmada';end $$;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000013',true);
do $$ declare r jsonb;req jsonb;aid uuid:=gen_random_uuid();body jsonb;date date:=current_date+2;before_count int;after_count int;begin
 req:=public.schedule_read(current_date)->'requests'->0;
 assert req is not null,'Solicitud visible a secretaría';
 body:=jsonb_build_object('id',aid,'version',0,'doctorId','93000000-0000-4000-8000-000000000012','patientId',current_setting('test.patient'),'localStart',date::text||'T12:00','minutes',30,'requestId',req->>'id','requestVersion',(req->>'version')::int,'reason','Cambio de profesional');
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','appointment','data',body));assert r->>'status'='200',r::text;
 assert jsonb_array_length(public.schedule_read(current_date)->'requests')=0,'Solicitud resuelta al reservar';
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','appointment','data',jsonb_set(jsonb_set(body,'{id}',to_jsonb(gen_random_uuid())),'{localStart}',to_jsonb(date::text||'T12:30'))));assert r->>'status'='409','No puede resolver dos veces';
 r:=public.schedule_command(jsonb_build_object('operationId',gen_random_uuid(),'kind','status','data',jsonb_build_object('id',aid,'version',1,'state','cancelled','reason','Recoordinar')));assert r->>'status'='200',r::text;
 assert jsonb_array_length(public.schedule_read(current_date)->'requests')=1,'Cancelar reabre solicitud';
 before_count:=jsonb_array_length(public.schedule_read(date)->'exceptions');
 r:=public.schedule_impact(jsonb_build_object('operationId',gen_random_uuid(),'kind','exception','data',jsonb_build_object('id',gen_random_uuid(),'version',0,'doctorId','93000000-0000-4000-8000-000000000011','day',date,'from','09:00','until','13:00','type','blocked','reason','Vista previa')));
 assert r->>'status'='200',r::text;
 after_count:=jsonb_array_length(public.schedule_read(date)->'exceptions');assert before_count=after_count,'Vista previa no persiste bloqueos ni cambios';
 begin perform 1 from public.schedule_appointments; assert false,'No hay lectura directa';exception when insufficient_privilege then null;end;
 begin update public.patients set full_name='Prohibido' where id=current_setting('test.patient')::uuid;assert false,'No escribe directamente';exception when insufficient_privilege then null;end;
end $$;
reset role;
update public.staff_profiles set deactivated_at=now() where user_id='93000000-0000-4000-8000-000000000013';
set local role authenticated;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000013',true);
do $$ begin assert public.current_hospital() is null,'Baja bloquea sesión existente';assert public.schedule_read(current_date)->>'status'='403','Baja bloquea agenda';end $$;
reset role;

-- Invited secretaries get an account without a doctor profile or license.
insert into auth.users(id,email) values('93000000-0000-4000-8000-000000000015','invited-secretary@example.test');
insert into public.doctor_invitations(id,email,name,license_number,token_hash,invited_by,expires_at,hospital_id,staff_role)
 values(gen_random_uuid(),'invited-secretary@example.test','Secretaria invitada',null,'hospital-fixture-invite','93000000-0000-4000-8000-000000000011',now()+interval '1 day','93000000-0000-4000-8000-000000000001','secretary');
do $$ begin
 assert not has_function_privilege('authenticated','public.accept_doctor_invitation(text,uuid)','execute'),'Invitación solo servicio';
 assert public.accept_doctor_invitation('hospital-fixture-invite','93000000-0000-4000-8000-000000000015')='ok','Aceptación secretaria';
 assert (select role from public.staff_profiles where user_id='93000000-0000-4000-8000-000000000015')='secretary','Rol de invitación';
 assert not exists(select 1 from public.doctors where id='93000000-0000-4000-8000-000000000015'),'Sin médico ficticio';
 assert public.accept_doctor_invitation('hospital-fixture-invite','93000000-0000-4000-8000-000000000015')='unavailable','Token de un uso';
end $$;

-- The six-week month grid keeps the same permissions and a bounded range.
set local role authenticated;
select set_config('request.jwt.claim.sub','93000000-0000-4000-8000-000000000011',true);
do $$ begin
 assert public.schedule_read(current_date,42)->>'status'='200','Month range supported';
 assert public.schedule_read(current_date,43)->>'status'='400','Range remains bounded';
 assert public.schedule_read(current_date,42,'93000000-0000-4000-8000-000000000014')->>'status'='404','Month does not expose another hospital';
end $$;
reset role;
