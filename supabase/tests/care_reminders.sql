-- Local fictitious fixtures; all writes rolled back. No Auth/SMTP calls.
begin;
insert into public.hospitals(id,name) values
 ('94000000-0000-4000-8000-000000000001','Hospital CU prueba A'),('94000000-0000-4000-8000-000000000002','Hospital CU prueba B');
insert into auth.users(id,email) values
 ('94000000-0000-4000-8000-000000000010','cu-admin@example.invalid'),
 ('94000000-0000-4000-8000-000000000011','cu-doctor@example.invalid'),
 ('94000000-0000-4000-8000-000000000012','cu-doctor-b@example.invalid'),
 ('94000000-0000-4000-8000-000000000013','cu-secretary@example.invalid'),
 ('94000000-0000-4000-8000-000000000020','cu-owner@example.invalid'),
 ('94000000-0000-4000-8000-000000000021','cu-carer@example.invalid'),
 ('94000000-0000-4000-8000-000000000022','cu-stranger@example.invalid');
insert into public.admin_users(user_id,email) values('94000000-0000-4000-8000-000000000010','cu-admin@example.invalid');
insert into public.doctors(id,name,email,license_number,organization_id) values
 ('94000000-0000-4000-8000-000000000011','Médico CU','cu-doctor@example.invalid','TEST','94000000-0000-4000-8000-000000000001'),
 ('94000000-0000-4000-8000-000000000012','Médico CU B','cu-doctor-b@example.invalid','TEST','94000000-0000-4000-8000-000000000002');
insert into public.staff_profiles(user_id,hospital_id,role,name,email) values
 ('94000000-0000-4000-8000-000000000013','94000000-0000-4000-8000-000000000001','secretary','Secretaría CU','cu-secretary@example.invalid');
insert into public.patients(id,doctor_id,hospital_id,full_name,dni,birth_date) values
 ('94000000-0000-4000-8000-000000000031','94000000-0000-4000-8000-000000000011','94000000-0000-4000-8000-000000000001','Alex Prueba','90000111','1980-02-03'),
 ('94000000-0000-4000-8000-000000000032','94000000-0000-4000-8000-000000000012','94000000-0000-4000-8000-000000000002','Alex Prueba','90000222','1990-03-04');
create function pg_temp.invite(p_patient text,p_hospital text,p_email text,p_role text,p_op uuid default gen_random_uuid()) returns jsonb language sql as $$
 select jsonb_build_object('kind','invite','input',jsonb_build_object('operationId',p_op,'patientId',p_patient,'hospitalId',p_hospital,'email',p_email,'name','Cuenta Prueba','role',p_role)||
 case when p_role='patient' then '{"identityVerified":true}'::jsonb else '{"relationship":"Familia","authorizedBy":"patient","authorizationReference":"Referencia ficticia de prueba"}'::jsonb end);
$$;
do $$ declare a uuid:='94000000-0000-4000-8000-000000000010'; cmd jsonb; r jsonb; c uuid; n int;begin
 cmd:=pg_temp.invite('94000000-0000-4000-8000-000000000031','94000000-0000-4000-8000-000000000001','cu-owner@example.invalid','patient');
 r:=public.care_admin_command(a,cmd,repeat('a',64)); assert r->>'status'='200',r::text;
 c:=(r->>'circleId')::uuid; perform set_config('test.c1',c::text,true);
 select count(*) into n from public.care_access_audit;
 assert public.care_admin_command(a,cmd,repeat('b',64))->>'replayed'='true','Retry reconciles';
 assert (select count(*) from public.care_access_audit)=n,'Audit once';
 assert public.care_admin_command(a,jsonb_set(cmd,'{input,name}','"Different"'),repeat('c',64))->>'code'='operation_conflict','Operation binding';
 assert public.care_admin_command(a,pg_temp.invite('94000000-0000-4000-8000-000000000031','94000000-0000-4000-8000-000000000001','cu-carer@example.invalid','patient'),repeat('c',64))->>'code'='pending_invitation','One pending owner';
 assert not public.care_invitation_info(repeat('a',64)) ? 'name','No patient identity in token projection';
 assert public.care_accept(repeat('a',64),'94000000-0000-4000-8000-000000000021')->>'code'='wrong_account','Email must match';
 r:=public.care_accept(repeat('a',64),'94000000-0000-4000-8000-000000000020'); assert r->>'status'='200',r::text;
 assert public.care_accept(repeat('a',64),'94000000-0000-4000-8000-000000000020')=r,'Accept is idempotent';
 perform set_config('test.owner_membership',r->>'membershipId',true);
 assert public.care_admin_command(a,jsonb_build_object('kind','revoke_invitation','operationId',gen_random_uuid(),'invitationId',(select id from public.care_invitations where token_hash=repeat('a',64))))->>'code'='already_accepted','Do not pretend accepted invitation revokes access';
 r:=public.care_admin_command(a,pg_temp.invite('94000000-0000-4000-8000-000000000031','94000000-0000-4000-8000-000000000001','cu-carer@example.invalid','caregiver'),repeat('b',64)); assert r->>'status'='200',r::text;
 assert public.care_accept(repeat('b',64),'94000000-0000-4000-8000-000000000021')->>'status'='200';
 r:=public.care_admin_command(a,pg_temp.invite('94000000-0000-4000-8000-000000000032','94000000-0000-4000-8000-000000000002','cu-owner@example.invalid','caregiver'),repeat('c',64)); assert r->>'status'='200',r::text;
 perform set_config('test.c2',r->>'circleId',true);
 assert public.care_accept(repeat('c',64),'94000000-0000-4000-8000-000000000020')->>'status'='200';
 assert (select count(*) from public.care_profiles where user_id='94000000-0000-4000-8000-000000000020')=1;
 assert (select count(*) from public.staff_profiles where user_id='94000000-0000-4000-8000-000000000020')=0,'Not staff';
 assert jsonb_array_length(public.care_admin_search('94000000-0000-4000-8000-000000000001','Alex',null)->'patients')=1,'Hospital-scoped search';
 begin update public.care_memberships set role='caregiver' where id=current_setting('test.owner_membership')::uuid; raise exception 'Identity changed'; exception when check_violation then null;end;
 begin update public.care_circles set patient_id='94000000-0000-4000-8000-000000000032' where id=c; raise exception 'Circle moved'; exception when check_violation then null;end;
end $$;
create function pg_temp.instruction_command(act text default 'create',ver integer default 0) returns jsonb language sql as $$
 select jsonb_build_object('operationId',gen_random_uuid(),'instructionId','96000000-0000-4000-8000-000000000001',
 'action',act,'expectedVersion',ver,'reviewed',true,'attachmentId',null,'reason',null,'content',jsonb_build_object(
 'kind','medication','receivedText','  Texto ficticio literal  ','source','Fuente inicial ficticia','indicationDate',null,'professional',null,'note','Nota compartida inicial',
 'medication',jsonb_build_object('name','Medicación ficticia','dose',null,'unit',null,'frequency','twice_daily','customFrequency',null,
 'moment','Mañana y noche','startDate','2026-10-14','endDate','2026-10-23','durationDays',10,'durationBasis','days')));
$$;

-- CU-06: private clocks exercise the same CU-03 generator.
do $$ declare s public.care_schedules; o record; begin
 s.config:='{"zone":"America/New_York","start":"2024-03-09","end":"2024-11-04","mode":"daily","slots":[{"label":"Mañana","time":null},{"label":"Noche","time":"22:00"}],"weekdays":[],"hours":null,"anchor":null}';
 assert not public.care_reminder_times_valid(s,'[null,null]');
 assert not public.care_reminder_times_valid(s,'["09:00","22:00"]'),'Cannot change an occasion hour through reminder preferences';
 assert public.care_reminder_times_valid(s,'["09:00",null]');
 select * into o from public.care_reminder_occasions(s,'["02:30",null]','2024-03-10','2024-03-10') where occasion->>'key'='2024-03-10:1';
 assert o.anomaly and o.due_at is null,'DST gap';
 select * into o from public.care_reminder_occasions(s,'["01:30",null]','2024-11-03','2024-11-03') where occasion->>'key'='2024-11-03:1';
 assert o.anomaly and o.due_at is null,'DST fold';
 select * into o from public.care_reminder_occasions(s,'["09:00",null]','2024-03-10','2024-03-10') where occasion->>'key'='2024-03-10:1';
 assert o.due_at='2024-03-10T13:00:00Z'::timestamptz and o.occasion->>'at' is null,'Notice time never alters original';
 s.config:=s.config||'{"zone":"Asia/Tokyo","start":"2024-02-29","end":"2024-03-01","mode":"once"}';
 assert (select count(*) from public.care_reminder_occasions(s,'["00:00",null]','2024-02-29','2024-03-01'))=2,'Once, midnight, leap year';
 s.config:=s.config||'{"mode":"weekly","weekdays":[4]}';
 assert (select count(*) from public.care_reminder_occasions(s,'["00:00",null]','2024-02-29','2024-03-01'))=2,'Weekly';
 s.config:=s.config||'{"mode":"interval","slots":[],"weekdays":[],"hours":8,"anchor":"2024-02-29T00:00:00+09:00"}';
 assert (select count(*) from public.care_reminder_occasions(s,'[]','2024-02-29','2024-03-01'))=6,'Interval inclusive end';
 s.config:=s.config||'{"mode":"conditional","hours":null,"anchor":null}';
 assert not public.care_reminder_times_valid(s,'[]');
 assert (select count(*) from public.care_reminder_occasions(s,'[]','2024-02-29','2024-03-01'))=0,'Undeclared conditions absent';
end $$;

do $$ declare t text; f record; begin
 foreach t in array array['accounts','patients','devices','preferences','revisions','operations','jobs','attempts','events','config'] loop
  assert not has_table_privilege('authenticated','public.care_reminder_'||t,'SELECT,INSERT,UPDATE,DELETE'),t;
  assert not has_table_privilege('service_role','public.care_reminder_'||t,'SELECT,INSERT,UPDATE,DELETE'),t;
  assert (select relrowsecurity from pg_class where oid=('public.care_reminder_'||t)::regclass),t;
 end loop;
 for f in select oid::regprocedure signature,proname from pg_proc where pronamespace='public'::regnamespace and proname like 'care_reminder_%' loop
  assert not has_function_privilege('anon',f.signature,'EXECUTE'),f.signature::text;
  assert has_function_privilege('authenticated',f.signature,'EXECUTE')=(f.proname in ('care_reminder_read','care_reminder_command','care_reminder_preview','care_reminder_open')),f.signature::text;
 end loop;
 assert public.care_reminder_endpoint('https://fcm.googleapis.com/fcm/send/fictitious');
 assert public.care_reminder_endpoint('https://jmt17.google.com/fcm/send/fict:APA91b_fictional'),'Chromium';
 assert public.care_reminder_endpoint('https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB%2bFict%2fional%3d'),'Edge WNS';
 foreach t in array array['https://evil.google.com/fcm/send/x','https://jmt17.google.com/fcm/send/x?redirect=1','https://notify.windows.com/w/?token=x','https://wns2.notify.windows.com.evil.test/w/?token=x','https://wns2.notify.windows.com/w/?token=x&redirect=http://localhost','https://wns2.notify.windows.com/w/'] loop assert not public.care_reminder_endpoint(t),t; end loop;
 foreach t in array array['http://127.0.0.1:3136/send','https://169.254.169.254/latest','https://fcm.googleapis.com.evil.test/fcm/send/x','https://fcm.googleapis.com:8443/fcm/send/x','https://fcm.googleapis.com/fcm/send/x?redirect=http://localhost','https://user@fcm.googleapis.com/fcm/send/x'] loop assert not public.care_reminder_endpoint(t),t; end loop;
 assert public.care_reminder_open(gen_random_uuid()) is null;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000020',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; r jsonb; cmd jsonb; begin
 cmd:=jsonb_build_object('operationId',gen_random_uuid(),'action','account','expectedVersion',0,'enabled',true);
 r:=public.care_reminder_command(c,cmd);assert r->>'status'='200',r::text;
 assert public.care_reminder_command(c,cmd)->>'replayed'='true';
 assert public.care_reminder_command(c,cmd||'{"enabled":false}')->>'status'='409';
 assert public.care_reminder_command(c,cmd||jsonb_build_object('operationId',gen_random_uuid()))->>'code'='version_conflict';
 assert public.care_reminder_command(c,cmd||'{"now":"2099-01-01"}')->>'status'='400';
 assert public.care_reminder_command(c,cmd||'{"actor":"94000000-0000-4000-8000-000000000021"}')->>'status'='400';
 assert public.care_reminder_read(c)->'account'->>'enabled'='true';
 assert public.care_reminder_read(current_setting('test.c2')::uuid)->'patient'->>'enabled'='false';
 assert public.care_reminder_command(c,jsonb_build_object('operationId',gen_random_uuid(),'action','remove_device','expectedVersion',1,'deviceId',gen_random_uuid()))->>'status'='404';
end $$;
reset role;
rollback;
