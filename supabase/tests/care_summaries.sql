-- Local fictitious fixtures; all writes rolled back. No Auth/SMTP calls.
begin;
insert into public.hospitals(id,name) values
 ('a4000000-0000-4000-8000-000000000001','Hospital CU prueba A'),('a4000000-0000-4000-8000-000000000002','Hospital CU prueba B');
insert into auth.users(id,email) values
 ('a4000000-0000-4000-8000-000000000010','cu-admin@example.invalid'),
 ('a4000000-0000-4000-8000-000000000011','cu-doctor@example.invalid'),
 ('a4000000-0000-4000-8000-000000000012','cu-doctor-b@example.invalid'),
 ('a4000000-0000-4000-8000-000000000013','cu-secretary@example.invalid'),
 ('a4000000-0000-4000-8000-000000000020','cu-owner@example.invalid'),
 ('a4000000-0000-4000-8000-000000000021','cu-carer@example.invalid'),
 ('a4000000-0000-4000-8000-000000000022','cu-stranger@example.invalid');
insert into public.admin_users(user_id,email) values('a4000000-0000-4000-8000-000000000010','cu-admin@example.invalid');
insert into public.doctors(id,name,email,license_number,organization_id) values
 ('a4000000-0000-4000-8000-000000000011','Médico CU','cu-doctor@example.invalid','TEST','a4000000-0000-4000-8000-000000000001'),
 ('a4000000-0000-4000-8000-000000000012','Médico CU B','cu-doctor-b@example.invalid','TEST','a4000000-0000-4000-8000-000000000002');
insert into public.staff_profiles(user_id,hospital_id,role,name,email) values
 ('a4000000-0000-4000-8000-000000000013','a4000000-0000-4000-8000-000000000001','secretary','Secretaría CU','cu-secretary@example.invalid');
insert into public.patients(id,doctor_id,hospital_id,full_name,dni,birth_date) values
 ('a4000000-0000-4000-8000-000000000031','a4000000-0000-4000-8000-000000000011','a4000000-0000-4000-8000-000000000001','Alex Prueba','90000111','1980-02-03'),
 ('a4000000-0000-4000-8000-000000000032','a4000000-0000-4000-8000-000000000012','a4000000-0000-4000-8000-000000000002','Alex Prueba','90000222','1990-03-04');
create function pg_temp.invite(p_patient text,p_hospital text,p_email text,p_role text,p_op uuid default gen_random_uuid()) returns jsonb language sql as $$
 select jsonb_build_object('kind','invite','input',jsonb_build_object('operationId',p_op,'patientId',p_patient,'hospitalId',p_hospital,'email',p_email,'name','Cuenta Prueba','role',p_role)||
 case when p_role='patient' then '{"identityVerified":true}'::jsonb else '{"relationship":"Familia","authorizedBy":"patient","authorizationReference":"Referencia ficticia de prueba"}'::jsonb end);
$$;
do $$ declare a uuid:='a4000000-0000-4000-8000-000000000010'; cmd jsonb; r jsonb; c uuid; n int;begin
 cmd:=pg_temp.invite('a4000000-0000-4000-8000-000000000031','a4000000-0000-4000-8000-000000000001','cu-owner@example.invalid','patient');
 r:=public.care_admin_command(a,cmd,repeat('a',64)); assert r->>'status'='200',r::text;
 c:=(r->>'circleId')::uuid; perform set_config('test.c1',c::text,true);
 select count(*) into n from public.care_access_audit;
 assert public.care_admin_command(a,cmd,repeat('b',64))->>'replayed'='true','Retry reconciles';
 assert (select count(*) from public.care_access_audit)=n,'Audit once';
 assert public.care_admin_command(a,jsonb_set(cmd,'{input,name}','"Different"'),repeat('c',64))->>'code'='operation_conflict','Operation binding';
 assert public.care_admin_command(a,pg_temp.invite('a4000000-0000-4000-8000-000000000031','a4000000-0000-4000-8000-000000000001','cu-carer@example.invalid','patient'),repeat('c',64))->>'code'='pending_invitation','One pending owner';
 assert not public.care_invitation_info(repeat('a',64)) ? 'name','No patient identity in token projection';
 assert public.care_accept(repeat('a',64),'a4000000-0000-4000-8000-000000000021')->>'code'='wrong_account','Email must match';
 r:=public.care_accept(repeat('a',64),'a4000000-0000-4000-8000-000000000020'); assert r->>'status'='200',r::text;
 assert public.care_accept(repeat('a',64),'a4000000-0000-4000-8000-000000000020')=r,'Accept is idempotent';
 perform set_config('test.owner_membership',r->>'membershipId',true);
 assert public.care_admin_command(a,jsonb_build_object('kind','revoke_invitation','operationId',gen_random_uuid(),'invitationId',(select id from public.care_invitations where token_hash=repeat('a',64))))->>'code'='already_accepted','Do not pretend accepted invitation revokes access';
 r:=public.care_admin_command(a,pg_temp.invite('a4000000-0000-4000-8000-000000000031','a4000000-0000-4000-8000-000000000001','cu-carer@example.invalid','caregiver'),repeat('b',64)); assert r->>'status'='200',r::text;
 assert public.care_accept(repeat('b',64),'a4000000-0000-4000-8000-000000000021')->>'status'='200';
 r:=public.care_admin_command(a,pg_temp.invite('a4000000-0000-4000-8000-000000000032','a4000000-0000-4000-8000-000000000002','cu-owner@example.invalid','caregiver'),repeat('c',64)); assert r->>'status'='200',r::text;
 perform set_config('test.c2',r->>'circleId',true);
 assert public.care_accept(repeat('c',64),'a4000000-0000-4000-8000-000000000020')->>'status'='200';
 assert (select count(*) from public.care_profiles where user_id='a4000000-0000-4000-8000-000000000020')=1;
 assert (select count(*) from public.staff_profiles where user_id='a4000000-0000-4000-8000-000000000020')=0,'Not staff';
 assert jsonb_array_length(public.care_admin_search('a4000000-0000-4000-8000-000000000001','Alex',null)->'patients')=1,'Hospital-scoped search';
 begin update public.care_memberships set role='caregiver' where id=current_setting('test.owner_membership')::uuid; raise exception 'Identity changed'; exception when check_violation then null;end;
 begin update public.care_circles set patient_id='a4000000-0000-4000-8000-000000000032' where id=c; raise exception 'Circle moved'; exception when check_violation then null;end;
end $$;
create function pg_temp.instruction_command(act text default 'create',ver integer default 0) returns jsonb language sql as $$
 select jsonb_build_object('operationId',gen_random_uuid(),'instructionId','a6000000-0000-4000-8000-000000000001',
 'action',act,'expectedVersion',ver,'reviewed',true,'attachmentId',null,'reason',null,'content',jsonb_build_object(
 'kind','medication','receivedText','  Texto ficticio literal  ','source','Fuente inicial ficticia','indicationDate',null,'professional',null,'note','Nota compartida inicial',
 'medication',jsonb_build_object('name','Medicación ficticia','dose',null,'unit',null,'frequency','twice_daily','customFrequency',null,
 'moment','Mañana y noche','startDate','2026-10-14','endDate','2026-10-23','durationDays',10,'durationBasis','days')));
$$;
create function pg_temp.news_command(p_id uuid default gen_random_uuid(),p_category text default 'general',p_date text default null) returns jsonb language sql as $$
 select jsonb_build_object('operationId',gen_random_uuid(),'newsId',p_id,'expectedVersion',0,'action','create','reason',null,'content',jsonb_build_object(
 'category',p_category,'text','Texto ficticio <script>window.unsafe=true</script>','precision',case when p_date is null then 'unknown' else 'day' end,
 'date',p_date,'at',null,'zone',null,'questionState',case when p_category='question' then 'pending' else null end,
 'instructionId',null,'sourceVersion',null,'scheduleId',null,'key',null,'occasionDate',null));
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000020',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; cmd jsonb; r jsonb; n uuid:=gen_random_uuid();begin
 cmd:=pg_temp.news_command(n); perform set_config('test.news',n::text,true);
 r:=public.care_news_command(c,cmd);assert r->>'status'='200',r::text;
 assert public.care_news_command(c,cmd)->>'replayed'='true','Lost response retry';
 assert public.care_news_command(c,jsonb_set(cmd,'{content,text}','"other"'))->>'code'='operation_conflict';
 assert public.care_summary_receipt(c,(cmd->>'operationId')::uuid)->>'id'=n::text;
 assert public.care_news_read(c,n)->'creator'->>'id'='a4000000-0000-4000-8000-000000000020';
 assert public.care_news_read(c,n)->'current'->'content'->>'date' is null,'Unknown stays unknown';
 assert public.care_news_command(c,pg_temp.news_command()||'{"actor":"fake"}')->>'status'='400';
 assert public.care_news_command(c,jsonb_set(pg_temp.news_command(),'{content,date}','"2024-01-01"'))->>'status'='400','Unknown cannot carry day';
 assert public.care_news_command(c,pg_temp.news_command(gen_random_uuid(),'general','2025-02-29'))->>'status'='400';
 assert public.care_news_command(c,jsonb_set(pg_temp.news_command(),'{content,text}','"   "'))->>'status'='400';
 cmd:=pg_temp.news_command(gen_random_uuid(),'symptom','2024-02-29');
 assert public.care_news_command(c,cmd)->>'status'='200','Late day-only';
 cmd:=jsonb_set(pg_temp.news_command(gen_random_uuid(),'positive','2024-02-29'),'{content,precision}','"instant"');
 cmd:=jsonb_set(jsonb_set(cmd,'{content,at}','"2024-03-01T01:30:00Z"'),'{content,zone}','"America/Argentina/Tucuman"');
 assert public.care_news_command(c,cmd)->>'status'='200','Instant in source zone';
 assert public.care_news_command(c,jsonb_set(cmd,'{operationId}',to_jsonb(gen_random_uuid()))||jsonb_build_object('newsId',gen_random_uuid(),'content',cmd->'content'||'{"date":"2024-03-01"}'))->>'status'='400','Zone mismatch rejected';
 cmd:=pg_temp.news_command(gen_random_uuid(),'question','2024-01-01');
 perform set_config('test.question',cmd->>'newsId',true);
 assert public.care_news_command(c,cmd)->>'status'='200';
 cmd:=pg_temp.instruction_command();cmd:=jsonb_set(cmd,'{content}',(cmd->'content')||'{"kind":"general","medication":null,"note":null,"receivedText":"Pauta ficticia sin fechas"}');
 assert public.care_instruction_command(c,cmd)->>'status'='200';
 begin perform * from public.care_news;raise exception 'Direct read allowed';exception when insufficient_privilege then null;end;
 begin perform public.care_summary_compose(c,'{}',now());raise exception 'Clock override allowed';exception when insufficient_privilege then null;end;
 begin perform public.care_summary_admin_read('a4000000-0000-4000-8000-000000000031');raise exception 'Admin RPC allowed';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000021',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid;n uuid:=current_setting('test.news')::uuid;cmd jsonb; r jsonb;begin
 r:=public.care_news_read(c,n);assert r->'current'->'content'->>'text' like '%<script>%','Original inert text retained';
 cmd:=pg_temp.news_command(n)||jsonb_build_object('expectedVersion',1,'action','correct','reason','Corrección ficticia');
 assert public.care_news_command(c,cmd)->>'status'='200';
 assert public.care_news_command(c,cmd||jsonb_build_object('operationId',gen_random_uuid()))->>'code'='version_conflict';
 r:=public.care_news_read(c,n);assert jsonb_array_length(r->'history')=2;
 assert r->'creator'->>'id'='a4000000-0000-4000-8000-000000000020';
 assert r->'current'->'author'->>'id'='a4000000-0000-4000-8000-000000000021';
 assert public.care_news_read(current_setting('test.c2')::uuid,n) is null;
end $$;
reset role;
-- Deterministic historical fixtures use the same immutable CU-03 objects and private generator.
do $$ declare c uuid:=current_setting('test.c1')::uuid;iid uuid:='a6000000-0000-4000-8000-000000000001';sid uuid;cfg jsonb; j int;begin
 cfg:='{"zone":"America/Argentina/Tucuman","start":"2024-01-01","end":"2024-12-31","mode":"daily","slots":[{"label":"Mañana","time":null}],"weekdays":[],"hours":null,"anchor":null}';
 for j in 1..101 loop
  sid:=gen_random_uuid();insert into public.care_schedules values(sid,c,iid,1,cfg,'a4000000-0000-4000-8000-000000000020','Autor ficticio','2024-01-01');
  if j=1 then perform set_config('test.schedule',sid::text,true);end if;
 end loop;
 sid:=gen_random_uuid();perform set_config('test.dst',sid::text,true);
 insert into public.care_schedules values(sid,c,iid,1,cfg||'{"zone":"America/New_York","slots":[{"label":"Hora local","time":"02:30"}]}','a4000000-0000-4000-8000-000000000020','Autor ficticio','2024-01-01');
 sid:=gen_random_uuid();perform set_config('test.conditional',sid::text,true);
 insert into public.care_schedules values(sid,c,iid,1,cfg||'{"mode":"conditional","slots":[]}','a4000000-0000-4000-8000-000000000020','Autor ficticio','2024-01-01');
 insert into public.care_schedule_closures values(current_setting('test.schedule')::uuid,'2024-03-01T12:00:00Z','Cierre ficticio',1);
 insert into public.care_declarations values(current_setting('test.schedule')::uuid,'2024-03-02:1',1,jsonb_build_object('version',1,'outcome','done','precision','day','date','2024-03-04','at',null,'note','Declaración tardía ficticia','actor','a4000000-0000-4000-8000-000000000020','name','Autor ficticio','recordedAt','2024-03-10T12:00:00Z'));
end $$;
select set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000020',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid;period jsonb;d jsonb;month text;expected int;r jsonb;cmd jsonb;begin
 period:='{"preset":"custom","from":"2024-01-01","to":"2024-04-02","zone":"America/Argentina/Tucuman","olderQuestions":true}';
 d:=public.care_summary_compose(c,period,'2024-04-03T12:00:00Z');
 assert jsonb_array_length(d->'schedules')=103,'All schedules beyond 100, including closed and conditional';
 assert (select count(*) from jsonb_array_elements(d->'schedules') s cross join jsonb_array_elements(s->'occasions') o)=102*93,'Three intervals, no truncation';
 assert (select count(*) from (select s->>'id',o->>'key' from jsonb_array_elements(d->'schedules') s cross join jsonb_array_elements(s->'occasions') o group by 1,2) x)=102*93,'No boundary duplicates';
 assert d->'counts'->>'cancelledWithResult'='1';
 assert (d->'counts'->>'applicable')::int+(d->'counts'->>'cancelled')::int=102*93;
 assert exists(select 1 from jsonb_array_elements(d->'schedules') s cross join jsonb_array_elements(s->'occasions') o where o->>'date'='2024-03-10' and (o->>'anomaly')::boolean),'DST gap preserved';
 assert (select sum(jsonb_array_length(s->'occasions')) from jsonb_array_elements(d->'schedules') s where s->'config'->>'mode'='conditional')=0;
 begin perform public.care_summary_compose(c,period||'{"to":"2024-04-03"}','2024-04-04');raise exception '94 accepted';exception when invalid_parameter_value then null;end;
 foreach month in array array['2023-03-15','2024-03-15','2024-05-15','2024-02-15'] loop
  d:=public.care_summary_compose(c,'{"preset":"previous_month","from":null,"to":null,"zone":"UTC","olderQuestions":true}',month::timestamptz);
  expected:=case month when '2023-03-15' then 28 when '2024-03-15' then 29 when '2024-05-15' then 30 else 31 end;
  assert (d->'period'->>'to')::date-(d->'period'->>'from')::date+1=expected,'Calendar month length';
 end loop;
 d:=public.care_summary_compose(c,'{"preset":"seven","from":null,"to":null,"zone":"UTC","olderQuestions":true}','2024-03-01T12:00:00Z');
 assert d->'period'->>'from'='2024-02-24';assert d->'counts'->>'pending'='101','Today without time is pending';
 assert exists(select 1 from jsonb_array_elements(d->'news') n where n->>'section'='older_question'),'Older pending question';
 d:=public.care_summary_compose(c,'{"preset":"thirty","from":null,"to":null,"zone":"UTC","olderQuestions":true}','2024-03-01T12:00:00Z');
 assert d->'period'->>'from'='2024-02-01','30 real days distinct from previous month';
 d:=public.care_summary_compose(c,'{"preset":"custom","from":"2023-01-01","to":"2023-01-01","zone":"UTC","olderQuestions":false}','2024-03-01T12:00:00Z');
 assert d->'counts'->>'applicable'='0';assert jsonb_array_length(d->'news')=0;
 cmd:=pg_temp.news_command(gen_random_uuid(),'difficulty','2024-03-01');
 cmd:=jsonb_set(cmd,'{content}',cmd->'content'||jsonb_build_object('instructionId','a6000000-0000-4000-8000-000000000001','sourceVersion',1,'scheduleId',current_setting('test.schedule'),'key','2024-03-01:1','occasionDate','2024-03-01'));
 assert public.care_news_command(c,cmd)->>'status'='200','Valid occasion link';
 assert public.care_news_command(c,cmd||jsonb_build_object('operationId',gen_random_uuid(),'newsId',gen_random_uuid(),'content',cmd->'content'||'{"key":"alien"}'))->>'status'='404','Forged occasion';
 assert public.care_news_command(current_setting('test.c2')::uuid,cmd||jsonb_build_object('operationId',gen_random_uuid(),'newsId',gen_random_uuid()))->>'status'='404','Foreign instruction';
end $$;
-- Directed publication, snapshot stability and explicit new versions.
do $$ declare c uuid:=current_setting('test.c1')::uuid;pid uuid:='a4000000-0000-4000-8000-000000000031';cmd jsonb;r jsonb;d jsonb;preview uuid:=gen_random_uuid();saved uuid:=gen_random_uuid();aid uuid:=gen_random_uuid();pub uuid:=gen_random_uuid();nid uuid:=current_setting('test.news')::uuid;begin
 cmd:=jsonb_build_object('action','preview','operationId',gen_random_uuid(),'id',preview,'period','{"preset":"seven","from":null,"to":null,"zone":"UTC","olderQuestions":true}'::jsonb);
 r:=public.care_summary_command(c,cmd);assert r->>'status'='200',r::text;assert public.care_summary_command(c,cmd)->>'replayed'='true';
 d:=public.care_summary_read(c,preview,true)->'document';
 assert exists(select 1 from jsonb_array_elements(d->'news') n where n->>'section'='unknown');
 cmd:=jsonb_build_object('action','save','operationId',gen_random_uuid(),'id',saved,'previewId',preview,'selected',jsonb_build_array(nid),'previousId',null,'reviewed',true);
 assert public.care_summary_command(c,cmd||jsonb_build_object('selected',jsonb_build_array(gen_random_uuid())))->>'status'='400','No arbitrary selection';
 r:=public.care_summary_command(c,cmd);assert r->>'status'='200',r::text;
 d:=public.care_summary_read(c,saved)->'document';assert jsonb_array_length(d->'news')=1;assert d->'selection'->>'included'='1';
 perform set_config('test.saved',saved::text,true);perform set_config('test.saved_doc',d::text,true);
 r:=public.care_summary_admin_command('a4000000-0000-4000-8000-000000000010',pid,jsonb_build_object('operationId',gen_random_uuid(),'id',aid,'doctorId','a4000000-0000-4000-8000-000000000011','action','authorize','expectedVersion',0));assert r->>'status'='200',r::text;
 perform set_config('test.auth',aid::text,true);perform set_config('test.pub',pub::text,true);
 cmd:=jsonb_build_object('action','publish','operationId',gen_random_uuid(),'id',pub,'summaryId',saved,'authorizationId',aid,'replacesId',null,'reviewed',true);
 r:=public.care_summary_command(c,cmd);assert r->>'status'='200',r::text;
 assert public.care_summary_command(c,cmd)->>'replayed'='true';
 perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000011',true);
 assert public.care_summary_medical_read(pid,pub)->>'hasChanges'='false';
 assert public.care_summary_medical_read(pid)->'publications'->0->>'from'=d->'period'->>'from';
 perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000020',true);
 assert public.care_news_command(c,pg_temp.news_command(gen_random_uuid(),'general',null))->>'status'='200';
 assert public.care_summary_read(c,saved)->>'hasChanges'='true';
 perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000011',true);
 assert public.care_summary_medical_read(pid,pub)->>'hasChanges'='false','Unpublished sources must not change medical metadata';
 perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000020',true);
 cmd:=jsonb_build_object('action','withdraw','operationId',gen_random_uuid(),'newsId',nid,'expectedVersion',2,'content',null,'reason','Retiro ficticio posterior');
 assert public.care_news_command(c,cmd)->>'status'='200';
 assert public.care_summary_read(c,saved)->'document'=d,'Withdrawn source does not rewrite snapshot';
 assert public.care_summary_read(c,saved)->>'hasChanges'='true';
 assert public.care_summary_list(c)->'publications'->0->>'affected'='true';
 -- Preview remains the reviewed cut even if sources changed before saving.
 saved:=gen_random_uuid();
 r:=public.care_summary_command(c,jsonb_build_object('action','save','operationId',gen_random_uuid(),'id',saved,'previewId',preview,'selected',jsonb_build_array(nid),'previousId',current_setting('test.saved'),'reviewed',true));
 assert r->>'status'='200';assert r->>'version'='2';assert public.care_summary_read(c,saved)->'document'->'news'=d->'news';
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000011',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid;pid uuid:='a4000000-0000-4000-8000-000000000031';begin
 assert public.care_summary_medical_read(pid,current_setting('test.pub')::uuid)->'document'=current_setting('test.saved_doc')::jsonb;
 assert public.care_summary_read(c,current_setting('test.saved')::uuid) is null;
 assert public.care_news_read(c) is null;
 assert public.care_follow_list(c) is null;
 begin perform * from public.care_summaries;raise exception 'Direct snapshots';exception when insufficient_privilege then null;end;
 begin perform * from public.care_summary_previews;raise exception 'Direct previews';exception when insufficient_privilege then null;end;
 assert public.care_summary_medical_read(pid,gen_random_uuid()) is null;
end $$;
reset role;
-- Independent second patient for the same recipient; no permission inferred from hospital.
do $$ declare patient uuid:=gen_random_uuid(); c uuid; preview uuid:=gen_random_uuid(); saved uuid:=gen_random_uuid(); aid uuid:=gen_random_uuid(); pub uuid:=gen_random_uuid(); r jsonb; admin uuid:='a4000000-0000-4000-8000-000000000010'; begin
 insert into public.patients(id,doctor_id,hospital_id,full_name,dni,birth_date) values(patient,'a4000000-0000-4000-8000-000000000011','a4000000-0000-4000-8000-000000000001','Otro paciente ficticio',gen_random_uuid()::text,'1985-01-01');
 r:=public.care_admin_command(admin,pg_temp.invite(patient::text,'a4000000-0000-4000-8000-000000000001','cu-owner@example.invalid','caregiver'),repeat('d',64));assert r->>'status'='200';c:=(r->>'circleId')::uuid;
 assert public.care_accept(repeat('d',64),'a4000000-0000-4000-8000-000000000020')->>'status'='200';
 perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000020',true);
 assert public.care_summary_command(c,jsonb_build_object('action','preview','operationId',gen_random_uuid(),'id',preview,'period','{"preset":"seven","from":null,"to":null,"zone":"UTC","olderQuestions":false}'::jsonb))->>'status'='200';
 assert public.care_summary_command(c,jsonb_build_object('action','save','operationId',gen_random_uuid(),'id',saved,'previewId',preview,'selected','[]'::jsonb,'previousId',null,'reviewed',true))->>'status'='200';
 assert public.care_summary_admin_command(admin,patient,jsonb_build_object('action','authorize','operationId',gen_random_uuid(),'id',aid,'doctorId','a4000000-0000-4000-8000-000000000011','expectedVersion',0))->>'status'='200';
 assert public.care_summary_command(c,jsonb_build_object('action','publish','operationId',gen_random_uuid(),'id',pub,'summaryId',saved,'authorizationId',aid,'replacesId',null,'reviewed',true))->>'status'='200';
 perform set_config('test.other_patient',patient::text,true);perform set_config('test.other_publication',pub::text,true);
end $$;
do $$ declare uid uuid;pid uuid:='a4000000-0000-4000-8000-000000000031';c uuid:=current_setting('test.c1')::uuid;r jsonb;begin
 foreach uid in array array['a4000000-0000-4000-8000-000000000010'::uuid,'a4000000-0000-4000-8000-000000000012','a4000000-0000-4000-8000-000000000013','a4000000-0000-4000-8000-000000000022'] loop
  perform set_config('request.jwt.claim.sub',uid::text,true);assert public.care_summary_medical_read(pid,current_setting('test.pub')::uuid) is null;
  assert public.care_news_read(c) is null;
 end loop;
 perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000011',true);
 update auth.users set banned_until=now()+interval '1 day' where id=auth.uid();assert public.care_summary_medical_read(pid) is null;
 update auth.users set banned_until=null where id=auth.uid();
 update public.staff_profiles set deactivated_at=now() where user_id=auth.uid();assert public.care_summary_medical_read(pid) is null;
 update public.staff_profiles set deactivated_at=null where user_id=auth.uid();
 update public.doctors set deactivated_at=now() where id=auth.uid();assert public.care_summary_medical_read(pid) is null;
 update public.doctors set deactivated_at=null where id=auth.uid();
 update public.hospitals set active=false where id='a4000000-0000-4000-8000-000000000001';assert public.care_summary_medical_read(pid) is null;
 update public.hospitals set active=true where id='a4000000-0000-4000-8000-000000000001';
 assert public.care_summary_medical_read(pid) is not null;
 -- Losing the publishing member does not retroactively remove the circle's publication.
 begin
  assert public.care_admin_command('a4000000-0000-4000-8000-000000000010',jsonb_build_object('kind','revoke_membership','operationId',gen_random_uuid(),'membershipId',current_setting('test.owner_membership')))->>'status'='200';
  assert public.care_summary_medical_read(pid,current_setting('test.pub')::uuid) is not null,'Publication independent of publisher membership';
  perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000020',true);
  assert public.care_news_read(c) is null,'Former publisher loses circle reads';
  perform set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000021',true);
  assert public.care_summary_command(c,jsonb_build_object('action','withdraw','operationId',gen_random_uuid(),'id',current_setting('test.pub'),'expectedVersion',1,'reason','Retira otro miembro activo'))->>'status'='200';
  raise exception 'Rollback membership scenario' using errcode='Z0002';
 exception when sqlstate 'Z0002' then null;end;
 r:=public.care_summary_admin_command('a4000000-0000-4000-8000-000000000010',pid,jsonb_build_object('operationId',gen_random_uuid(),'id',current_setting('test.auth'),'doctorId',auth.uid(),'action','revoke','expectedVersion',1));assert r->>'status'='200';
 assert public.care_summary_medical_read(pid,current_setting('test.pub')::uuid) is null,'Same JWT revoked';
 assert public.care_summary_medical_read(current_setting('test.other_patient')::uuid,current_setting('test.other_publication')::uuid) is not null,'Revocation does not affect another authorized patient for same JWT';
 r:=public.care_summary_admin_command('a4000000-0000-4000-8000-000000000010',pid,jsonb_build_object('operationId',gen_random_uuid(),'id',gen_random_uuid(),'doctorId',auth.uid(),'action','authorize','expectedVersion',0));assert r->>'status'='200';
 assert public.care_summary_medical_read(pid,current_setting('test.pub')::uuid) is null,'No resurrection';
 assert public.care_summary_medical_read(pid)->'publications'='[]'::jsonb;
 begin update public.care_summaries set document='{}' where id=current_setting('test.saved')::uuid;raise exception 'Snapshot changed';exception when check_violation then null;end;
 begin delete from public.care_news_revisions;raise exception 'History deleted';exception when check_violation then null;end;
end $$;
-- Additional semantic invariants: declared resolution, late withdrawal, historical source and volume failure.
select set_config('request.jwt.claim.sub','a4000000-0000-4000-8000-000000000021',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; q uuid:=current_setting('test.question')::uuid;cmd jsonb;d jsonb; cfg jsonb;sid uuid; j int;
begin
 cmd:=pg_temp.news_command(q,'question','2024-01-01')||jsonb_build_object('expectedVersion',1,'action','correct','reason','Resolución declarada por familia');
 cmd:=jsonb_set(cmd,'{content,questionState}','"resolved"');
 assert public.care_news_command(c,cmd)->>'status'='200';
 assert public.care_news_read(c,q)->'current'->'author'->>'id'='a4000000-0000-4000-8000-000000000021';
 d:=public.care_summary_compose(c,'{"preset":"custom","from":"2024-02-01","to":"2024-02-29","zone":"UTC","olderQuestions":true}','2024-03-01');
 assert not exists(select 1 from jsonb_array_elements(d->'news') n where n->>'id'=q::text),'Resolved earlier question is not pending';
 cmd:=pg_temp.instruction_command('correct',1);cmd:=jsonb_set(cmd,'{content}',cmd->'content'||'{"kind":"general","medication":null,"note":null,"receivedText":"Corrección de pauta actual"}');
 assert public.care_instruction_command(c,cmd)->>'status'='200';
 d:=public.care_summary_compose(c,'{"preset":"custom","from":"2024-02-01","to":"2024-02-29","zone":"UTC","olderQuestions":true}','2024-03-01');
 assert d->'instructions'->0->'current'->>'version'='2';
 assert d->'schedules'->0->'source'->>'version'='1','Old organization retains its exact source';
 -- Add independent source without organized tracking.
 cmd:=pg_temp.instruction_command()||jsonb_build_object('instructionId',gen_random_uuid());
 assert public.care_instruction_command(c,cmd)->>'status'='200';
 d:=public.care_summary_compose(c,'{"preset":"seven","from":null,"to":null,"zone":"UTC","olderQuestions":true}',now());
 assert exists(select 1 from jsonb_array_elements(d->'instructions') i where (i->>'neverOrganized')::boolean),'No schedule is explicit, not an unmet occasion';
 -- Latest null declaration withdraws a result, not the planned occasion.
 sid:=current_setting('test.schedule')::uuid;
 insert into public.care_declarations values(sid,'2024-02-29:1',1,jsonb_build_object('version',1,'outcome','not_done','precision','day','date','2024-03-02','at',null,'note','No pudo hacerlo, declarado tarde','actor',auth.uid(),'name','Ficticio','recordedAt','2024-03-10T00:00:00Z'));
 d:=public.care_summary_compose(c,'{"preset":"custom","from":"2024-02-29","to":"2024-02-29","zone":"UTC","olderQuestions":true}','2024-03-11');
 assert d->'counts'->>'notDone'='1','Outcome belongs to planned day, not declared day';
 insert into public.care_declarations select schedule_id,key,2,snapshot||'{"version":2,"outcome":null,"precision":null,"date":null,"at":null}' from public.care_declarations where schedule_id=sid and key='2024-02-29:1' and version=1;
 d:=public.care_summary_compose(c,'{"preset":"custom","from":"2024-02-29","to":"2024-02-29","zone":"UTC","olderQuestions":true}','2024-03-11');
 assert d->'counts'->>'notDone'='0'; assert d->'counts'->>'missing'='102','Withdrawal classified by planned time';
 -- Volume overflow rolls back this subtransaction: no partial result escapes.
 begin
  select config into cfg from public.care_schedules where id=sid;
  for j in 1..1001 loop insert into public.care_schedules values(gen_random_uuid(),c,'a6000000-0000-4000-8000-000000000001',1,cfg,auth.uid(),'Volumen ficticio',now());end loop;
  perform public.care_summary_compose(c,'{"preset":"custom","from":"2024-02-29","to":"2024-02-29","zone":"UTC","olderQuestions":false}','2024-03-11');
  raise exception 'Volume accepted';
 exception when program_limit_exceeded then null;end;
end $$;
-- Local dates stay local at UTC edges; fall-back DST cancels the ambiguous occasion.
do $$ declare c uuid:=current_setting('test.c1')::uuid; cfg jsonb; sid uuid; zone text; d jsonb; j int; before_count int;
begin
 cfg:='{"zone":"UTC","start":"2024-11-03","end":"2024-11-03","mode":"daily","slots":[{"label":"Hora local","time":"00:30"}],"weekdays":[],"hours":null,"anchor":null}';
 foreach zone in array array['Pacific/Kiritimati','America/Adak','America/New_York'] loop
  sid:=gen_random_uuid();
  insert into public.care_schedules values(sid,c,'a6000000-0000-4000-8000-000000000001',1,cfg||jsonb_build_object('zone',zone,'slots',jsonb_build_array(jsonb_build_object('label','Hora local','time',case when zone='America/New_York' then '01:30' else '00:30' end))),auth.uid(),'Borde ficticio',now());
 end loop;
 d:=public.care_summary_compose(c,'{"preset":"custom","from":"2024-11-03","to":"2024-11-03","zone":"UTC","olderQuestions":false}','2024-11-04T12:00:00Z');
 assert exists(select 1 from jsonb_array_elements(d->'schedules') s cross join jsonb_array_elements(s->'occasions') o where s->'config'->>'zone'='Pacific/Kiritimati' and o->>'date'='2024-11-03' and (o->>'at')::timestamptz='2024-11-02T10:30:00Z');
 assert exists(select 1 from jsonb_array_elements(d->'schedules') s cross join jsonb_array_elements(s->'occasions') o where s->'config'->>'zone'='America/Adak' and o->>'date'='2024-11-03');
 assert exists(select 1 from jsonb_array_elements(d->'schedules') s cross join jsonb_array_elements(s->'occasions') o where s->'config'->>'zone'='America/New_York' and s->'config'->'slots'->0->>'time'='01:30' and (o->>'anomaly')::boolean and (o->>'cancelled')::boolean);
 -- More than seven entries in seven actual days, excluding an older general note.
 for j in 1..12 loop
  assert public.care_news_command(c,pg_temp.news_command(gen_random_uuid(),'general','2024-11-03'))->>'status'='200';
 end loop;
 assert public.care_news_command(c,pg_temp.news_command(gen_random_uuid(),'general','2024-10-01'))->>'status'='200';
 d:=public.care_summary_compose(c,'{"preset":"seven","from":null,"to":null,"zone":"UTC","olderQuestions":false}','2024-11-04T12:00:00Z');
 assert jsonb_array_length(d->'news')=12,'Real date filter, never last seven entries';
 -- A failure after the first 31-day interval cannot persist a partial preview.
 -- Deliberately invalid timezone in a late-starting fixture, rolled back below.
 select count(*) into before_count from public.care_summary_previews where circle_id=c;
 begin
  insert into public.care_schedules values(gen_random_uuid(),c,'a6000000-0000-4000-8000-000000000001',1,cfg||'{"zone":"Invalid/Timezone","start":"2024-02-15","end":"2024-03-01"}',auth.uid(),'Fallo de intervalo inyectado',now());
  d:=public.care_summary_command(c,jsonb_build_object('action','preview','operationId',gen_random_uuid(),'id',gen_random_uuid(),'period','{"preset":"custom","from":"2024-01-01","to":"2024-03-01","zone":"UTC","olderQuestions":false}'::jsonb));
  assert d->>'status'<>'200','No partial success after generator failure';
  assert (select count(*) from public.care_summary_previews where circle_id=c)=before_count,'No persisted partial preview';
  raise exception 'Rollback injected fixture' using errcode='Z0001';
 exception when sqlstate 'Z0001' then null;end;
end $$;
rollback;
