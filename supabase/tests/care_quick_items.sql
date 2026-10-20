-- HAL-C05: role notes and symptom levels keep their real author. Local fictitious fixtures, rolled back.
begin;
insert into public.hospitals(id,name) values('97000000-0000-4000-8000-000000000001','Hospital QI prueba');
insert into auth.users(id,email) values
 ('97000000-0000-4000-8000-000000000010','qi-admin@example.invalid'),
 ('97000000-0000-4000-8000-000000000011','qi-doctor@example.invalid'),
 ('97000000-0000-4000-8000-000000000020','qi-owner@example.invalid'),
 ('97000000-0000-4000-8000-000000000021','qi-carer@example.invalid'),
 ('97000000-0000-4000-8000-000000000022','qi-carer2@example.invalid');
insert into public.admin_users(user_id,email) values('97000000-0000-4000-8000-000000000010','qi-admin@example.invalid');
insert into public.doctors(id,name,email,license_number,organization_id) values
 ('97000000-0000-4000-8000-000000000011','Médico QI','qi-doctor@example.invalid','TEST','97000000-0000-4000-8000-000000000001');
insert into public.patients(id,doctor_id,hospital_id,full_name,dni,birth_date) values
 ('97000000-0000-4000-8000-000000000031','97000000-0000-4000-8000-000000000011','97000000-0000-4000-8000-000000000001','Alex Prueba QI','90000777','1980-02-03');
create function pg_temp.invite(p_email text,p_role text) returns jsonb language sql as $$
 select jsonb_build_object('kind','invite','input',jsonb_build_object('operationId',gen_random_uuid(),'patientId','97000000-0000-4000-8000-000000000031','hospitalId','97000000-0000-4000-8000-000000000001','email',p_email,'name','Cuenta QI','role',p_role)||
 case when p_role='patient' then '{"identityVerified":true}'::jsonb else '{"relationship":"Familia","authorizedBy":"patient","authorizationReference":"Referencia ficticia de prueba"}'::jsonb end);
$$;
do $$ declare a uuid:='97000000-0000-4000-8000-000000000010'; r jsonb; begin
 r:=public.care_admin_command(a,pg_temp.invite('qi-owner@example.invalid','patient'),repeat('1',64)); assert r->>'status'='200',r::text;
 perform set_config('test.c',r->>'circleId',true);
 assert public.care_accept(repeat('1',64),'97000000-0000-4000-8000-000000000020')->>'status'='200';
 assert public.care_admin_command(a,pg_temp.invite('qi-carer@example.invalid','caregiver'),repeat('2',64))->>'status'='200';
 assert public.care_accept(repeat('2',64),'97000000-0000-4000-8000-000000000021')->>'status'='200';
 assert public.care_admin_command(a,pg_temp.invite('qi-carer2@example.invalid','caregiver'),repeat('3',64))->>'status'='200';
 assert public.care_accept(repeat('3',64),'97000000-0000-4000-8000-000000000022')->>'status'='200';
end $$;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub',u,true); select set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true); $$;
set local role authenticated;
do $$ declare c uuid:=current_setting('test.c')::uuid; note uuid:=gen_random_uuid(); turno uuid:=gen_random_uuid(); inst uuid:=gen_random_uuid(); r jsonb; begin
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 r:=public.care_circle_item_write(c,gen_random_uuid(),'nota_rol',0,jsonb_build_object('instructionId',inst,'rol','paciente','texto','Nota ficticia'),false);
 assert r->>'code'='invalid','Carer cannot write the patient role note: '||r::text;
 r:=public.care_circle_item_write(c,note,'nota_rol',0,jsonb_build_object('instructionId',inst,'rol','cuidador','texto','Nota ficticia'),false);
 assert r->>'status'='200','Carer writes its own role: '||r::text;
 r:=public.care_circle_item_write(c,gen_random_uuid(),'sintoma_nivel',0,jsonb_build_object('newsId',gen_random_uuid(),'nivel','leve'),false);
 assert r->>'code'='invalid','Symptom level needs a news item of the circle: '||r::text;
 r:=public.care_circle_item_write(c,turno,'turno',0,jsonb_build_object('medico','Dra. Ficticia','especialidad','Clínica','fecha','2026-10-27','hora','10:30'),false);
 assert r->>'status'='200',r::text;
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000022');
 r:=public.care_circle_item_write(c,note,'nota_rol',1,null,true);
 assert r->>'code'='not_author' and r->>'status'='403','Another member cannot delete the note: '||r::text;
 r:=public.care_circle_item_write(c,note,'nota_rol',1,jsonb_build_object('instructionId',inst,'rol','cuidador','texto','Pisada'),false);
 assert r->>'code'='not_author','Another member cannot edit the note: '||r::text;
 r:=public.care_circle_item_write(c,turno,'turno',1,jsonb_build_object('medico','Dra. Ficticia','especialidad','Clínica','fecha','2026-10-28','hora','10:30'),false);
 assert r->>'status'='200','Appointments stay editable by the circle: '||r::text;
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000020');
 r:=public.care_circle_item_write(c,gen_random_uuid(),'nota_rol',0,jsonb_build_object('instructionId',inst,'rol','paciente','texto','Nota del familiar'),false);
 assert r->>'status'='200','The patient writes the family note: '||r::text;
 perform pg_temp.as_user('97000000-0000-4000-8000-000000000021');
 r:=public.care_circle_item_write(c,note,'nota_rol',1,jsonb_build_object('instructionId',inst,'rol','cuidador','texto','Corregida por la autora'),false);
 assert r->>'status'='200','The author edits: '||r::text;
 r:=public.care_circle_item_write(c,note,'nota_rol',2,null,true);
 assert r->>'status'='200','The author deletes: '||r::text;
end $$;
rollback;
