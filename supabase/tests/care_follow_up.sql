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
-- Pure calendar tests, controlled dates; private helper has no authenticated grant.
do $$ declare c jsonb:='{"zone":"America/Argentina/Tucuman","start":"2024-02-28","end":"2024-03-01","mode":"daily","slots":[{"label":"Mañana","time":null},{"label":"Noche","time":null}],"weekdays":[],"hours":null,"anchor":null}'; n int; begin
 assert (select count(*) from public.care_generate(c,'2024-02-28','2024-03-01'))=6,'Leap day and inclusive end';
 assert (select count(at) from public.care_generate(c,'2024-02-28','2024-03-01'))=0,'No invented hours';
 assert (select count(*) from public.care_generate(c||'{"slots":[{"label":"Única","time":null}]}','2024-02-29','2024-02-29'))=1;
 assert (select count(*) from public.care_generate(c||'{"slots":[{"label":"A","time":null},{"label":"B","time":null},{"label":"C","time":null}]}','2024-02-29','2024-02-29'))=3;
 assert (select count(*) from public.care_generate(c||'{"mode":"once","slots":[{"label":"Única","time":null}]}','2024-02-28','2024-03-01'))=1;
 assert (select count(*) from public.care_generate(c||'{"mode":"weekly","weekdays":[4]}','2024-02-28','2024-03-01'))=2;
 assert (select count(*) from public.care_generate(c||'{"mode":"conditional","slots":[]}','2024-02-28','2024-03-01'))=0;
 assert (select count(distinct key) from (select key from public.care_generate(c,'2024-02-28','2024-02-29') union all select key from public.care_generate(c,'2024-02-29','2024-03-01')) x)=6,'Overlap stable identity';
 assert (select count(*) from public.care_generate(c||'{"start":"2024-02-29"}','2024-02-28','2024-03-01'))=4,'Tracking begins later';
 c:=c||'{"start":"2024-12-31","end":"2025-01-01","mode":"interval","slots":[],"hours":8,"anchor":"2024-12-31T22:00:00-03:00"}';
 assert (select count(*) from public.care_generate(c,'2024-12-31','2025-01-01'))=4,'8h midnight/year';
 assert (select count(*) from public.care_generate(c||'{"hours":12}','2024-12-31','2025-01-01'))=3,'12h midnight';
 assert (select (array_agg(at order by at))[2]-(array_agg(at order by at))[1]=interval '8 hours' from public.care_generate(c||'{"zone":"America/New_York","start":"2024-03-09","end":"2024-03-10","anchor":"2024-03-09T22:00:00-05:00"}','2024-03-09','2024-03-10')),'Elapsed interval across DST';
 c:=c||'{"zone":"America/New_York","start":"2024-03-10","end":"2024-11-03","mode":"daily","hours":null,"anchor":null,"slots":[{"label":"Hora","time":"02:30"}]}';
 assert (select anomaly and at is null from public.care_generate(c,'2024-03-10','2024-03-10')),'Nonexistent hour never shifted';
 assert (select anomaly and at is null from public.care_generate(c||'{"slots":[{"label":"Hora","time":"01:30"}]}','2024-11-03','2024-11-03')),'Ambiguous hour never duplicated';
 assert (select not anomaly and at='2024-03-11T06:30:00Z'::timestamptz from public.care_generate(c,'2024-03-11','2024-03-11'));
 set local timezone='Asia/Tokyo';
 assert (select at='2024-03-11T06:30:00Z'::timestamptz from public.care_generate(c,'2024-03-11','2024-03-11')),'Browser/session zone independent';
 begin perform * from public.care_generate(c,'2024-03-01','2024-05-01');raise exception 'Unbounded';exception when invalid_parameter_value then null;end;
 assert not public.care_schedule_valid(c||'{"start":"2025-02-29"}');
 assert not has_function_privilege('authenticated','public.care_generate(jsonb,date,date)','EXECUTE');
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000020',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; cmd jsonb; r jsonb; s uuid:=gen_random_uuid(); read jsonb; ic jsonb; today text:=((now() at time zone 'America/Argentina/Tucuman')::date)::text; begin
 ic:=pg_temp.instruction_command(); ic:=jsonb_set(ic,'{content,medication}',(ic->'content'->'medication')||'{"startDate":null,"endDate":null,"durationDays":null,"durationBasis":null}');
 assert public.care_instruction_command(c,ic)->>'status'='200';
 perform set_config('test.ic',ic::text,true);
 cmd:=jsonb_build_object('action','activate','operationId',gen_random_uuid(),'scheduleId',s,'instructionId',ic->>'instructionId','sourceVersion',1,'expectedVersion',0,'reviewed',true,'key',null,'outcome',null,'precision',null,'date',null,'at',null,'note',null,
 'config',jsonb_build_object('zone','America/Argentina/Tucuman','start','2024-02-28','end',null,'mode','daily','slots',jsonb_build_array(jsonb_build_object('label','Mañana','time',null),jsonb_build_object('label','Noche','time',null)),'weekdays','[]'::jsonb,'hours',null,'anchor',null));
 assert public.care_follow_command(c,cmd||'{"author":"fake"}')->>'status'='400';
 assert public.care_follow_command(c,cmd||'{"reviewed":false}')->>'status'='400';
 r:=public.care_follow_command(c,cmd||'{"action":"preview"}');assert r->>'status'='200',r::text;assert jsonb_array_length(r->'occasions')=14;
 r:=public.care_follow_command(c,cmd);assert r->>'status'='200',r::text;
 assert public.care_follow_command(c,cmd)->>'replayed'='true';
 assert public.care_follow_command(c,cmd||jsonb_build_object('operationId',gen_random_uuid(),'scheduleId',gen_random_uuid()))->>'code'='version_conflict','Concurrent organization needs expected generation';
 assert public.care_follow_receipt(c,(cmd->>'operationId')::uuid)->>'version'='1';
 assert public.care_follow_command(c,cmd||'{"sourceVersion":2}')->>'code'='operation_conflict';
 perform set_config('test.schedule',s::text,true);
 read:=public.care_follow_read(c,s,'2024-02-28','2024-03-01');assert jsonb_array_length(read->'occasions')=6,'Days without opening retained';
 assert read->'occasions'->0->'history'='[]'::jsonb,'Missing not not_done';
 cmd:=cmd||jsonb_build_object('operationId',gen_random_uuid(),'action','record','config',null,'key','2024-02-28:1','outcome','done','precision','day','date','2024-02-28');
 r:=public.care_follow_command(c,cmd);assert r->>'version'='1',r::text;
 perform set_config('test.record',cmd::text,true);
 assert public.care_follow_command(c,cmd)->>'replayed'='true';
 assert public.care_follow_command(c,cmd||jsonb_build_object('operationId',gen_random_uuid()))->>'code'='version_conflict';
 assert public.care_follow_command(c,cmd||jsonb_build_object('operationId',gen_random_uuid(),'key','2024-02-28:3'))->>'status'='404','Arbitrary occasion rejected';
 assert public.care_follow_command(c,cmd||jsonb_build_object('operationId',gen_random_uuid(),'date','2199-01-01'))->>'status'='400','Future fact rejected';
 begin insert into public.care_declarations values(s,'fake',1,'{}');raise exception 'Direct write';exception when insufficient_privilege then null;end;
 begin perform * from public.care_schedules;raise exception 'Direct read';exception when insufficient_privilege then null;end;
 assert public.care_follow_read(current_setting('test.c2')::uuid,s,'2024-02-28','2024-02-28') is null;
 assert public.care_follow_command(c,(current_setting('test.record')::jsonb)||jsonb_build_object('action','preview','operationId',gen_random_uuid(),'config',jsonb_build_object('zone','America/Argentina/Tucuman','start',today,'end',null,'mode','interval','slots','[]'::jsonb,'weekdays','[]'::jsonb,'hours',12,'anchor',today||'T00:00:00-03:00'),'key',null,'outcome',null,'precision',null,'date',null))->>'code'='source_frequency','Twice daily is not every 12 hours';
 -- Note-only correction does not close the plan.
 ic:=jsonb_set(ic,'{content,note}','"Nueva nota"')||jsonb_build_object('action','correct','expectedVersion',1,'operationId',gen_random_uuid());
 assert public.care_instruction_command(c,ic)->>'version'='2';
 assert public.care_follow_list(c)->'schedules'->0->'closedAt'='null'::jsonb;
 -- CU-02 existing command closes future, preserving past source and declarations.
 ic:=jsonb_set(ic,'{content,medication,frequency}','"three_daily"')||jsonb_build_object('expectedVersion',2,'operationId',gen_random_uuid());
 assert public.care_instruction_command(c,ic)->>'version'='3';
 assert public.care_follow_list(c)->'schedules'->0->>'closedAt' is not null;
 assert public.care_follow_list(c)->'schedules'->0->>'sourceVersion'='1';
 read:=public.care_follow_read(c,s,(today::date+1),(today::date+1));assert read->'occasions'->0->>'cancelled'='true';
 assert public.care_follow_read(c,s,'2024-02-28','2024-02-28')->'occasions'->0->>'cancelled'='false';
end $$;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000021',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; cmd jsonb:=current_setting('test.record')::jsonb; r jsonb; s uuid:=current_setting('test.schedule')::uuid; begin
 cmd:=cmd||jsonb_build_object('operationId',gen_random_uuid(),'expectedVersion',1,'outcome','not_done','note','Corrección ficticia');
 r:=public.care_follow_command(c,cmd);assert r->>'version'='2',r::text;
 r:=public.care_follow_read(c,s,'2024-02-28','2024-02-28');assert jsonb_array_length(r->'occasions'->0->'history')=2;assert r->'occasions'->0->'history'->0->>'actor'=auth.uid()::text;
 cmd:=cmd||jsonb_build_object('operationId',gen_random_uuid(),'expectedVersion',2,'outcome',null,'precision',null,'date',null,'at',null);
 assert public.care_follow_command(c,cmd)->>'version'='3';
 assert public.care_follow_read(c,s,'2024-02-28','2024-02-28')->'occasions'->0->'history'->0->'outcome'='null'::jsonb,'Withdrawal keeps history';
 assert public.care_follow_list(current_setting('test.c2')::uuid) is null,'Other circle';
end $$;
-- Conditional boundary: rejected commands must not materialize an orphan occasion.
reset role;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000020',true);
set local role authenticated;
do $$ declare c uuid:=current_setting('test.c1')::uuid; iid uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); ic jsonb:=pg_temp.instruction_command(); cmd jsonb; today date:=(now() at time zone 'America/Argentina/Tucuman')::date; begin
 ic:=ic||jsonb_build_object('instructionId',iid,'content',jsonb_build_object('kind','general','receivedText','Condición ficticia','source',null,'indicationDate',null,'professional',null,'note',null,'medication',null));
 assert public.care_instruction_command(c,ic)->>'status'='200';
 cmd:=current_setting('test.record')::jsonb||jsonb_build_object('action','activate','operationId',gen_random_uuid(),'scheduleId',sid,'instructionId',iid,'key',null,'outcome',null,'precision',null,'date',null,'at',null,'note',null,
 'config',jsonb_build_object('zone','America/Argentina/Tucuman','start',today-1,'end',null,'mode','conditional','slots','[]'::jsonb,'weekdays','[]'::jsonb,'hours',null,'anchor',null));
 assert public.care_follow_command(c,cmd)->>'status'='200';
 perform set_config('test.condition',cmd::text,true);
end $$;
reset role;
insert into public.care_schedule_closures(schedule_id,at,reason,source_version) values((current_setting('test.condition')::jsonb->>'scheduleId')::uuid,((now() at time zone 'America/Argentina/Tucuman')::date)::timestamp at time zone 'America/Argentina/Tucuman','Cierre de prueba a medianoche',1);
set local role authenticated;
do $$ declare cmd jsonb:=current_setting('test.condition')::jsonb; op uuid:=gen_random_uuid(); c uuid:=current_setting('test.c1')::uuid; today date:=(now() at time zone 'America/Argentina/Tucuman')::date; begin
 cmd:=cmd||jsonb_build_object('action','condition','operationId',op,'key',op,'config',null,'outcome','done','precision','day','date',today);
 assert public.care_follow_command(c,cmd)->>'status'='400';
 assert public.care_follow_read(c,(cmd->>'scheduleId')::uuid,today,today)->'occasions'='[]'::jsonb,'No orphan condition after rejected write';
 cmd:=cmd||jsonb_build_object('date',today-1);
 assert public.care_follow_command(c,cmd)->>'status'='200','Late condition from valid past';
end $$;
reset role;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000021',true);
update public.hospitals set active=false where id='94000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$begin assert public.care_follow_list(current_setting('test.c1')::uuid) is null,'Inactive hospital';end $$;
reset role;
update public.hospitals set active=true where id='94000000-0000-4000-8000-000000000001';
update auth.users set banned_until=now()+interval '1 day' where id='94000000-0000-4000-8000-000000000021';
set local role authenticated;
do $$begin assert public.care_follow_list(current_setting('test.c1')::uuid) is null,'Banned account';end $$;
reset role;
update auth.users set banned_until=null where id='94000000-0000-4000-8000-000000000021';
update public.care_memberships set revoked_at=now(),revoked_by='94000000-0000-4000-8000-000000000010' where user_id='94000000-0000-4000-8000-000000000021';
set local role authenticated;
do $$begin
 assert public.care_follow_list(current_setting('test.c1')::uuid) is null,'Same JWT after revocation';
 assert public.care_follow_command(current_setting('test.c1')::uuid,current_setting('test.record')::jsonb)->>'status'='404';
end $$;
rollback;
