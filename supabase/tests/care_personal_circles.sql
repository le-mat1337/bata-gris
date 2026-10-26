-- CU-11: personas que carga la cuidadora, sin hospital. Fixtures ficticias locales, rollback.
begin;
insert into public.hospitals(id,name) values('97000000-0000-4000-8000-000000000001','Hospital PC Norte');
insert into auth.users(id,email) values
 ('97000000-0000-4000-8000-000000000010','pc-admin@example.invalid'),
 ('97000000-0000-4000-8000-000000000011','pc-doctor@example.invalid'),
 ('97000000-0000-4000-8000-000000000020','pc-owner@example.invalid'),
 ('97000000-0000-4000-8000-000000000021','pc-ana@example.invalid'),
 ('97000000-0000-4000-8000-000000000022','pc-tia@example.invalid'),
 ('97000000-0000-4000-8000-000000000023','pc-ajena@example.invalid'),
 ('97000000-0000-4000-8000-000000000024','pc-sin-perfil@example.invalid');
insert into public.admin_users(user_id,email) values('97000000-0000-4000-8000-000000000010','pc-admin@example.invalid');
insert into public.doctors(id,name,email,license_number,organization_id) values
 ('97000000-0000-4000-8000-000000000011','Médico PC','pc-doctor@example.invalid','TEST','97000000-0000-4000-8000-000000000001');
insert into public.patients(id,doctor_id,hospital_id,full_name,dni,birth_date) values
 ('97000000-0000-4000-8000-000000000031','97000000-0000-4000-8000-000000000011','97000000-0000-4000-8000-000000000001','Alex Prueba PC','90000991','1950-02-03');
insert into public.care_profiles(user_id,name) values
 ('97000000-0000-4000-8000-000000000021','Ana Prueba PC'),('97000000-0000-4000-8000-000000000022','Tía Prueba PC'),
 ('97000000-0000-4000-8000-000000000023','Ajena PC');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub',u,true); select set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true); $$;
create function pg_temp.crear(p_op uuid default gen_random_uuid(),p_extra jsonb default '{}') returns jsonb language sql as $$
 select jsonb_build_object('kind','personal_create','operationId',p_op,'name','Mamá Prueba PC','relationship','Hija','birthDate','1948-05-10',
  'conditions',jsonb_build_array('Alzheimer','Diabetes'),'conditionOther',null)||p_extra;
$$;
create function pg_temp.editar(p_expected int,p_extra jsonb default '{}') returns jsonb language sql as $$
 select jsonb_build_object('kind','personal_update','operationId',gen_random_uuid(),'expectedVersion',p_expected,'name','Mamá Prueba PC',
  'birthDate',null,'conditions',jsonb_build_array('Parkinson'),'conditionOther','Fibromialgia')||p_extra;
$$;
-- Un círculo de hospital, para comprobar que no cambia.
do $$ declare a uuid:='97000000-0000-4000-8000-000000000010'; r jsonb; begin
 r:=public.care_admin_command(a,jsonb_build_object('kind','invite','input',jsonb_build_object('operationId',gen_random_uuid(),'patientId','97000000-0000-4000-8000-000000000031',
  'hospitalId','97000000-0000-4000-8000-000000000001','email','pc-owner@example.invalid','name','Cuenta PC','role','patient','identityVerified',true)),repeat('7',64));
 assert r->>'status'='200',r::text; perform set_config('test.hc',r->>'circleId',true);
 assert public.care_accept(repeat('7',64),'97000000-0000-4000-8000-000000000020')->>'status'='200';
end $$;
set local role authenticated;

-- 1. Sin permisos directos sobre la tabla nueva ni sobre la función de apoyo.
do $$ begin
 begin perform 1 from public.care_circle_people; assert false,'authenticated no lee care_circle_people'; exception when insufficient_privilege then null; end;
 begin perform public.care_circle_personal(gen_random_uuid()); assert false,'authenticated no ejecuta care_circle_personal'; exception when insufficient_privilege then null; end;
end $$;

-- 2. Crear: una cuenta con perfil de cuidado carga a la persona y queda como cuidadora.
do $$ declare r jsonb; op uuid:=gen_random_uuid(); s jsonb; p jsonb; begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 r:=public.care_personal_create(pg_temp.crear(op));
 assert r->>'status'='200' and r->>'kind'='personal_create' and (r->>'replayed')::boolean=false,r::text;
 perform set_config('test.pc',r->>'circleId',true);
 s:=public.care_session_read();
 select j into p from jsonb_array_elements(s->'patients') j where j->>'circleId'=r->>'circleId';
 assert p->>'kind'='personal' and p->>'name'='Mamá Prueba PC' and p->>'birthDate'='1948-05-10' and p->>'role'='caregiver',p::text;
 assert p->'patientId'='null'::jsonb and p->'hospitalId'='null'::jsonb and p->'hospitalName'='null'::jsonb,'Sin hospital: '||p::text;
 assert p->'person'->'conditions'='["Alzheimer","Diabetes"]'::jsonb and p->'person'->'conditionOther'='null'::jsonb and (p->'person'->>'version')::int=1,p::text;
 assert public.care_circle_read((r->>'circleId')::uuid)->>'kind'='personal';
 -- Reintento idéntico: mismo resultado; con otros datos, conflicto. Una sola persona creada.
 r:=public.care_personal_create(pg_temp.crear(op));
 assert (r->>'replayed')::boolean and r->>'circleId'=current_setting('test.pc'),r::text;
 r:=public.care_personal_create(pg_temp.crear(op,'{"name":"Otra Persona"}'));
 assert r->>'code'='operation_conflict',r::text;
 assert jsonb_array_length(public.care_session_read()->'patients')=1;
end $$;

-- 3. Validación estricta del comando.
do $$ declare r jsonb; bad jsonb; begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 foreach bad in array array[
  '{"name":"M"}'::jsonb, '{"name":null}', '{"relationship":""}', '{"relationship":null}', '{"birthDate":"2999-01-01"}', '{"birthDate":"1899-12-31"}',
  '{"birthDate":"10/05/1948"}', '{"conditions":["Alzheimer","Alzheimer"]}', '{"conditions":[""]}', '{"conditions":"Alzheimer"}',
  jsonb_build_object('conditions',(select jsonb_agg('Diag '||g) from generate_series(1,21) g)), jsonb_build_object('conditionOther',repeat('x',201)),
  '{"role":"patient"}', '{"hospitalId":"97000000-0000-4000-8000-000000000001"}', '{"kind":"personal_update"}'] loop
  r:=public.care_personal_create(pg_temp.crear(gen_random_uuid(),bad));
  assert r->>'status'='400' and r->>'code'='invalid','Comando inválido aceptado '||bad::text||': '||r::text;
 end loop;
 assert public.care_personal_create('null'::jsonb)->>'code'='invalid';
end $$;

-- 4. Sin perfil de cuidado o sin sesión: no hay nada que crear.
do $$ declare r jsonb; begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000024');
 r:=public.care_personal_create(pg_temp.crear()); assert r->>'status'='404' and r->>'code'='unavailable',r::text;
 perform set_config('request.jwt.claim.sub','',true); perform set_config('request.jwt.claims','{}',true);
 r:=public.care_personal_create(pg_temp.crear()); assert r->>'status'='404',r::text;
end $$;

-- 5. El círculo propio funciona como cualquier otro: ítems, coordinación e invitar familiares; una cuenta ajena no ve nada.
do $$ declare c uuid:=current_setting('test.pc')::uuid; r jsonb; begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 assert public.care_instruction_access(c);
 r:=public.care_circle_item_write(c,gen_random_uuid(),'gasto',0,'{"categoria":"cuidado","monto":100,"frecuencia":"unico","descripcion":"Pañales","telefono":"","nota":"","fecha":"2026-10-26"}',false);
 assert r->>'status'='200',r::text;
 assert jsonb_array_length(public.care_circle_items_list(c,'gasto')->'items')=1;
 assert public.care_coordination_read(c) is not null,'Coordinación del círculo propio';
 assert public.care_summary_command(c,'{}')->>'code'='personal_circle','Sin resumen para un hospital que no existe';
 r:=public.care_member_invite(c,jsonb_build_object('kind','member_invite','operationId',gen_random_uuid(),'email','pc-tia@example.invalid','name','Tía Prueba','relationship','Tía'),lpad('b1',64,'a'));
 assert r->>'status'='200',r::text;
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000023');
 assert not public.care_instruction_access(c);
 assert public.care_circle_items_list(c,'gasto')->>'status'='404';
 assert public.care_circle_read(c) is null;
 assert public.care_personal_update(c,pg_temp.editar(1))->>'status'='404','Una cuenta ajena no edita';
end $$;
reset role;
do $$ begin assert public.care_invitation_info(lpad('b1',64,'a'))->>'status'='pending','La página de invitación reconoce la del círculo propio'; end $$;
do $$ begin assert public.care_accept(lpad('b1',64,'a'),'97000000-0000-4000-8000-000000000022')->>'status'='200','La tía acepta la invitación del círculo propio'; end $$;
set local role authenticated;

-- 6. Editar: cualquier integrante activo, con versión esperada; un círculo de hospital no se edita por acá.
do $$ declare c uuid:=current_setting('test.pc')::uuid; r jsonb; p jsonb; begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000022');
 select j into p from jsonb_array_elements(public.care_session_read()->'patients') j where j->>'circleId'=c::text;
 assert p->>'role'='caregiver' and p->>'kind'='personal',p::text;
 r:=public.care_personal_update(c,pg_temp.editar(1));
 assert r->>'status'='200' and (r->>'version')::int=2,r::text;
 select j into p from jsonb_array_elements(public.care_session_read()->'patients') j where j->>'circleId'=c::text;
 assert p->'birthDate'='null'::jsonb and p->'person'->'conditions'='["Parkinson"]'::jsonb and p->'person'->>'conditionOther'='Fibromialgia',p::text;
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 r:=public.care_personal_update(c,pg_temp.editar(1,'{"name":"Mamá Renombrada"}'));
 assert r->>'status'='409' and r->>'code'='version_conflict' and (r->>'version')::int=2,'Edición con versión vieja: '||r::text;
 r:=public.care_personal_update(c,pg_temp.editar(2,'{"name":"Mamá Renombrada"}'));
 assert r->>'status'='200',r::text;
 assert public.care_circle_read(c)->>'name'='Mamá Renombrada';
 r:=public.care_personal_update(c,pg_temp.editar(3,'{"name":"M"}')); assert r->>'code'='invalid',r::text;
 r:=public.care_personal_update(c,pg_temp.editar(3,'{"extra":1}')); assert r->>'code'='invalid',r::text;
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000020');
 r:=public.care_personal_update(current_setting('test.hc')::uuid,pg_temp.editar(1));
 assert r->>'status'='409' and r->>'code'='hospital_circle','Los datos de la ficha del hospital no se editan desde el cuidado: '||r::text;
end $$;

-- 7. Límite: hasta 10 personas propias por cuenta.
do $$ declare r jsonb; begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 for k in 2..10 loop r:=public.care_personal_create(pg_temp.crear()); assert r->>'status'='200',k||': '||r::text; end loop;
 r:=public.care_personal_create(pg_temp.crear()); assert r->>'status'='429' and r->>'code'='personal_limit',r::text;
end $$;

-- 8. Dejar de acompañar: la tía se va y Ana sigue; el círculo de hospital no se ve afectado.
do $$ declare c uuid:=current_setting('test.pc')::uuid; r jsonb; begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000022');
 r:=public.care_member_leave(c,jsonb_build_object('kind','member_leave','operationId',gen_random_uuid())); assert r->>'status'='200',r::text;
 assert not public.care_instruction_access(c);
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 assert public.care_instruction_access(c);
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000020');
 r:=public.care_circle_read(current_setting('test.hc')::uuid);
 assert r->>'kind'='hospital' and r->>'hospitalName'='Hospital PC Norte' and r->>'name'='Alex Prueba PC' and r->'person'='null'::jsonb and r->>'role'='patient',r::text;
end $$;

-- 9. Desactivar el hospital corta su círculo, pero no los propios.
reset role;
update public.hospitals set active=false where id='97000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000020');
 assert public.care_circle_read(current_setting('test.hc')::uuid) is null and not public.care_instruction_access(current_setting('test.hc')::uuid);
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 assert public.care_instruction_access(current_setting('test.pc')::uuid);
end $$;

-- 10. El círculo no se modifica y la persona solo existe para círculos propios.
reset role;
do $$ begin
 begin
  insert into public.care_circles(kind,created_by) values('hospital','97000000-0000-4000-8000-000000000021');
  assert false,'Un círculo de hospital necesita paciente y hospital';
 exception when check_violation then null; end;
 begin
  insert into public.care_circle_people(circle_id,name,updated_by) values(current_setting('test.hc')::uuid,'Persona de más','97000000-0000-4000-8000-000000000020');
  assert false,'Los círculos de hospital no tienen persona propia';
 exception when check_violation or foreign_key_violation then null; end;
 assert public.care_has_access('97000000-0000-4000-8000-000000000021'),'Con el hospital inactivo, sus personas propias le siguen dando acceso al cuidado';
 assert not public.care_has_access('97000000-0000-4000-8000-000000000020');
 assert (select count(*) from public.care_access_audit where circle_id=current_setting('test.pc')::uuid and action in ('personal_create','personal_update'))=3;
end $$;
rollback;
\echo care_personal_circles: ok
