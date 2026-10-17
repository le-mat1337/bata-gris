-- Local fictitious fixtures; all writes rolled back. No Auth/SMTP calls.
begin;
-- Private test clocks share the scheduler's exclusion; do not race a real tick.
select pg_advisory_xact_lock(6060606);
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

-- Scaling and renewal with real CU-02/03 commands; only private clocks are controlled.
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000020',true);
do $$ declare uid uuid:='94000000-0000-4000-8000-000000000020'; c uuid:=current_setting('test.c1')::uuid; mid uuid:=current_setting('test.owner_membership')::uuid; d uuid:=gen_random_uuid(); iid uuid; sid uuid; r jsonb; n timestamptz:=clock_timestamp(); total int; k int; d2 uuid:=gen_random_uuid(); d3 uuid:=gen_random_uuid(); pending public.care_reminder_jobs; claims jsonb; carer uuid:='94000000-0000-4000-8000-000000000021'; cm uuid; begin
 insert into public.care_reminder_accounts values(uid,true,1,n);
 insert into public.care_reminder_patients values(uid,c,mid,true,1,n);
 insert into public.care_reminder_devices(id,actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled)
 values(d,uid,repeat('a',64),repeat('b',64),'https://fcm.googleapis.com/fcm/send/fake',repeat('a',87),repeat('b',22),'fixture','Fixture scale',true);
 update public.care_reminder_config set enabled=true,public_key='fixture';
 for k in 1..111 loop
  iid:=gen_random_uuid();sid:=gen_random_uuid();
  r:=public.care_instruction_command(c,jsonb_set(pg_temp.instruction_command(),'{content}',jsonb_build_object('kind','general','receivedText','Pauta ficticia de escala','source',null,'indicationDate',null,'professional',null,'note',null,'medication',null))||jsonb_build_object('instructionId',iid));assert r->>'status'='200',r::text;
  r:=public.care_follow_command(c,jsonb_build_object('operationId',gen_random_uuid(),'scheduleId',sid,'instructionId',iid,'sourceVersion',1,'expectedVersion',0,'action','activate','reviewed',true,
   'config',jsonb_build_object('zone','UTC','start',(current_date+1)::text,'end',null,'mode','daily','slots',jsonb_build_array(jsonb_build_object('label','Una vez','time','12:00')),'weekdays','[]'::jsonb,'hours',null,'anchor',null),
   'key',null,'outcome',null,'precision',null,'date',null,'at',null,'note',null));assert r->>'status'='200',r::text;
  r:=public.care_reminder_command(c,jsonb_build_object('action','selection','operationId',gen_random_uuid(),'expectedVersion',0,'reviewed',true,
   'selection',jsonb_build_object('scheduleId',sid,'enabled',true,'times','[null]'::jsonb,'devices',jsonb_build_array(d))));assert r->>'status'='200',r::text;
 end loop;
 r:=public.care_follow_list(c);assert jsonb_array_length(r->'schedules')=100;
 assert jsonb_array_length(public.care_follow_list(c,(r->>'next')::uuid)->'schedules')=11,'Public pagination complete';
 for k in 1..10 loop perform public.care_reminder_materialize(n);end loop;
 assert (select count(distinct schedule_id) from public.care_reminder_jobs where actor_id=uid)=111,'No first-page truncation';
 assert (select count(*) from public.care_reminder_jobs where actor_id=uid)=666,'Finite initial six future dates, no infinite rows';
 perform public.care_reminder_materialize(n);assert (select count(*) from public.care_reminder_jobs where actor_id=uid)=666,'Idempotent renewal';
 for k in 1..10 loop perform public.care_reminder_materialize(n+interval '1 day');end loop;
 assert (select count(*) from public.care_reminder_jobs where actor_id=uid)=777,'Renewal extends exactly one date per organization';
 assert not exists(select 1 from public.care_reminder_jobs where actor_id=uid group by schedule_id having count(distinct day)<>7),'No gaps';
 assert not exists(select 1 from public.care_reminder_jobs where actor_id=uid group by schedule_id,occasion_key,device_id having count(*)<>1),'No logical duplicate';
 -- Recovery uses only the validity window; older occasions are never backlog work.
 assert (select count(*) from public.care_reminder_jobs j where actor_id=uid and due_at<=(current_date+1)+time '12:10' and public.care_reminder_reason(j,(current_date+1)+time '12:10') is null)=111,'Recovery within fifteen-minute window';
 assert (select count(*) from public.care_reminder_jobs j where actor_id=uid and due_at<=(current_date+1)+time '12:16' and public.care_reminder_reason(j,(current_date+1)+time '12:16') is null)=0,'No historical catchup after expiry';
 raise notice 'PASS interrupted worker: recent window only, no expired backlog';
 -- Bounded queues take turns between accounts. Fixture clocks/rows are private to rollback.
 select id into cm from public.care_memberships where user_id=carer and circle_id=c and revoked_at is null;
 insert into public.care_reminder_accounts values(carer,true,1,n-interval '1 hour');
 insert into public.care_reminder_patients values(carer,c,cm,true,1,n-interval '1 hour');
 insert into public.care_reminder_devices(id,actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,since)
 values(d2,carer,repeat('c',64),repeat('d',64),'https://fcm.googleapis.com/fcm/send/carer',repeat('a',87),repeat('b',22),'fixture','Carer fixture',true,n-interval '1 hour');
 perform set_config('request.jwt.claim.sub',carer::text,true);
 r:=public.care_reminder_command(c,jsonb_build_object('action','selection','operationId',gen_random_uuid(),'expectedVersion',0,'reviewed',true,'selection',jsonb_build_object('scheduleId',sid,'enabled',true,'times','[null]'::jsonb,'devices',jsonb_build_array(d2))));assert r->>'status'='200',r::text;
 for k in 1..10 loop perform public.care_reminder_materialize(n+interval '1 day');end loop;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 update public.care_reminder_jobs set due_at=n-interval '1 minute',next_attempt=n-interval '1 minute',expires_at=n+interval '15 minutes' where id in(select id from public.care_reminder_jobs where actor_id=uid order by id limit 20) or id=(select id from public.care_reminder_jobs where actor_id=carer order by id limit 1);
 claims:=public.care_reminder_claim('fixture');assert jsonb_array_length(claims)=8;
 assert exists(select 1 from public.care_reminder_jobs where actor_id=carer and id in(select (value->>'id')::uuid from jsonb_array_elements(claims))),'Second account gets a turn despite first account backlog';
 -- Device quota: actual authorization gate with 120 persisted fixture attempts.
 update public.care_reminder_jobs set state='scheduled',authorized_at=null where actor_id in(uid,carer);
 update public.care_reminder_accounts set since=n-interval '1 hour' where actor_id=uid;
 update public.care_reminder_patients set since=n-interval '1 hour' where actor_id=uid;
 update public.care_reminder_preferences set since=n-interval '1 hour' where actor_id=uid;
 update public.care_reminder_devices set since=n-interval '1 hour' where actor_id=uid;
 update public.care_reminder_jobs set state='accepted',attempts=1,authorized_at=n,accepted_at=n,lease=gen_random_uuid() where id in(select id from public.care_reminder_jobs where actor_id=uid order by id limit 120);
 insert into public.care_reminder_attempts select id,1,lease,n,n,'accepted' from public.care_reminder_jobs where actor_id=uid and state='accepted';
 select * into pending from public.care_reminder_jobs where actor_id=uid and state='scheduled' order by id limit 1;
 update public.care_reminder_jobs set state='processing',lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '1 minute',due_at=n,next_attempt=n,expires_at=n+interval '15 minutes' where id=pending.id returning * into pending;
 assert public.care_reminder_authorize(pending.id,pending.lease) is null;
 assert (select reason from public.care_reminder_jobs where id=pending.id)='quota','120/day/device';
 -- Account quota: distribute 300 attempts across three own devices, below each device cap.
 update public.care_reminder_devices set actor_id=uid where id=d2;
 insert into public.care_reminder_devices(id,actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,since)
 values(d3,uid,repeat('e',64),repeat('f',64),'https://fcm.googleapis.com/fcm/send/third',repeat('a',87),repeat('b',22),'fixture','Third fixture',true,n-interval '1 hour');
 update public.care_reminder_preferences set devices=array[d,d2,d3] where actor_id=uid;
 with ranked as(select id,row_number() over(order by id) rn from public.care_reminder_jobs where actor_id=uid) update public.care_reminder_jobs j set device_id=case when rn<=100 then d when rn<=200 then d2 else d3 end,state='accepted',attempts=1,authorized_at=n,accepted_at=n,lease=coalesce(j.lease,gen_random_uuid()) from ranked x where x.id=j.id and rn<=300;
 insert into public.care_reminder_attempts select id,1,lease,n,n,'accepted' from public.care_reminder_jobs where actor_id=uid and state='accepted' on conflict(job_id,number) do nothing;
 select * into pending from public.care_reminder_jobs where actor_id=uid and state='scheduled' order by id limit 1;
 update public.care_reminder_jobs set device_id=d3,state='processing',lease=gen_random_uuid(),lease_until=clock_timestamp()+interval '1 minute',due_at=n,next_attempt=n,expires_at=n+interval '15 minutes' where id=pending.id returning * into pending;
 assert public.care_reminder_authorize(pending.id,pending.lease) is null;
 assert (select reason from public.care_reminder_jobs where id=pending.id)='quota','300/day/account';
 raise notice 'PASS account fairness and actual final gate for device/account quotas';
 -- Expiration known by the browser is also enforced server-side and clears keys.
 update public.care_reminder_devices set expires_at=n-interval '1 second' where id=d;
 assert public.care_reminder_reason((select j from public.care_reminder_jobs j where actor_id=uid and device_id=d limit 1),n)='subscription_expired';
 perform public.care_reminder_maintenance(n);
 assert (select not enabled and endpoint is null and p256dh is null and auth_key is null from public.care_reminder_devices where id=d);
 -- Technical terminal job retention cascades attempts/events without changing care records.
 update public.care_reminder_jobs set expires_at=n-interval '91 days' where actor_id=uid and state='accepted';
 perform public.care_reminder_maintenance(n);
 assert not exists(select 1 from public.care_reminder_jobs where actor_id=uid and state='accepted'),'Old terminal work purged';
 assert not exists(select 1 from public.care_reminder_attempts a left join public.care_reminder_jobs j on j.id=a.job_id where j.id is null),'No orphan attempts';
 assert not exists(select 1 from public.care_reminder_events e left join public.care_reminder_jobs j on j.id=e.job_id where j.id is null),'No orphan events';
 raise notice 'PASS 90-day terminal jobs/attempts/events retention';
 raise notice 'PASS 111 schedules; public pagination; bounded horizon; renewal without duplicates/gaps; native expiration';
end $$;
rollback;
