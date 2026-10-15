-- Local fictitious fixtures; all writes rolled back. No Auth/SMTP calls.
begin;
insert into public.hospitals(id,name) values
 ('a5000000-0000-4000-8000-000000000001','Hospital CU prueba A'),('a5000000-0000-4000-8000-000000000002','Hospital CU prueba B');
insert into auth.users(id,email) values
 ('a5000000-0000-4000-8000-000000000010','cu-admin@example.invalid'),
 ('a5000000-0000-4000-8000-000000000011','cu-doctor@example.invalid'),
 ('a5000000-0000-4000-8000-000000000012','cu-doctor-b@example.invalid'),
 ('a5000000-0000-4000-8000-000000000013','cu-secretary@example.invalid'),
 ('a5000000-0000-4000-8000-000000000020','cu-owner@example.invalid'),
 ('a5000000-0000-4000-8000-000000000021','cu-carer@example.invalid'),
 ('a5000000-0000-4000-8000-000000000022','cu-stranger@example.invalid');
insert into public.admin_users(user_id,email) values('a5000000-0000-4000-8000-000000000010','cu-admin@example.invalid');
insert into public.doctors(id,name,email,license_number,organization_id) values
 ('a5000000-0000-4000-8000-000000000011','Médico CU','cu-doctor@example.invalid','TEST','a5000000-0000-4000-8000-000000000001'),
 ('a5000000-0000-4000-8000-000000000012','Médico CU B','cu-doctor-b@example.invalid','TEST','a5000000-0000-4000-8000-000000000002');
insert into public.staff_profiles(user_id,hospital_id,role,name,email) values
 ('a5000000-0000-4000-8000-000000000013','a5000000-0000-4000-8000-000000000001','secretary','Secretaría CU','cu-secretary@example.invalid');
insert into public.patients(id,doctor_id,hospital_id,full_name,dni,birth_date) values
 ('a5000000-0000-4000-8000-000000000031','a5000000-0000-4000-8000-000000000011','a5000000-0000-4000-8000-000000000001','Alex Prueba','90000111','1980-02-03'),
 ('a5000000-0000-4000-8000-000000000032','a5000000-0000-4000-8000-000000000012','a5000000-0000-4000-8000-000000000002','Alex Prueba','90000222','1990-03-04');
create function pg_temp.invite(p_patient text,p_hospital text,p_email text,p_role text,p_op uuid default gen_random_uuid()) returns jsonb language sql as $$
 select jsonb_build_object('kind','invite','input',jsonb_build_object('operationId',p_op,'patientId',p_patient,'hospitalId',p_hospital,'email',p_email,'name','Cuenta Prueba','role',p_role)||
 case when p_role='patient' then '{"identityVerified":true}'::jsonb else '{"relationship":"Familia","authorizedBy":"patient","authorizationReference":"Referencia ficticia de prueba"}'::jsonb end);
$$;
do $$ declare a uuid:='a5000000-0000-4000-8000-000000000010'; cmd jsonb; r jsonb; c uuid; n int;begin
 cmd:=pg_temp.invite('a5000000-0000-4000-8000-000000000031','a5000000-0000-4000-8000-000000000001','cu-owner@example.invalid','patient');
 r:=public.care_admin_command(a,cmd,repeat('a',64)); assert r->>'status'='200',r::text;
 c:=(r->>'circleId')::uuid; perform set_config('test.c1',c::text,true);
 select count(*) into n from public.care_access_audit;
 assert public.care_admin_command(a,cmd,repeat('b',64))->>'replayed'='true','Retry reconciles';
 assert (select count(*) from public.care_access_audit)=n,'Audit once';
 assert public.care_admin_command(a,jsonb_set(cmd,'{input,name}','"Different"'),repeat('c',64))->>'code'='operation_conflict','Operation binding';
 assert public.care_admin_command(a,pg_temp.invite('a5000000-0000-4000-8000-000000000031','a5000000-0000-4000-8000-000000000001','cu-carer@example.invalid','patient'),repeat('c',64))->>'code'='pending_invitation','One pending owner';
 assert not public.care_invitation_info(repeat('a',64)) ? 'name','No patient identity in token projection';
 assert public.care_accept(repeat('a',64),'a5000000-0000-4000-8000-000000000021')->>'code'='wrong_account','Email must match';
 r:=public.care_accept(repeat('a',64),'a5000000-0000-4000-8000-000000000020'); assert r->>'status'='200',r::text;
 assert public.care_accept(repeat('a',64),'a5000000-0000-4000-8000-000000000020')=r,'Accept is idempotent';
 perform set_config('test.owner_membership',r->>'membershipId',true);
 assert public.care_admin_command(a,jsonb_build_object('kind','revoke_invitation','operationId',gen_random_uuid(),'invitationId',(select id from public.care_invitations where token_hash=repeat('a',64))))->>'code'='already_accepted','Do not pretend accepted invitation revokes access';
 r:=public.care_admin_command(a,pg_temp.invite('a5000000-0000-4000-8000-000000000031','a5000000-0000-4000-8000-000000000001','cu-carer@example.invalid','caregiver'),repeat('b',64)); assert r->>'status'='200',r::text;
 assert public.care_accept(repeat('b',64),'a5000000-0000-4000-8000-000000000021')->>'status'='200';
 r:=public.care_admin_command(a,pg_temp.invite('a5000000-0000-4000-8000-000000000032','a5000000-0000-4000-8000-000000000002','cu-owner@example.invalid','caregiver'),repeat('c',64)); assert r->>'status'='200',r::text;
 perform set_config('test.c2',r->>'circleId',true);
 assert public.care_accept(repeat('c',64),'a5000000-0000-4000-8000-000000000020')->>'status'='200';
 assert (select count(*) from public.care_profiles where user_id='a5000000-0000-4000-8000-000000000020')=1;
 assert (select count(*) from public.staff_profiles where user_id='a5000000-0000-4000-8000-000000000020')=0,'Not staff';
 assert jsonb_array_length(public.care_admin_search('a5000000-0000-4000-8000-000000000001','Alex',null)->'patients')=1,'Hospital-scoped search';
 begin update public.care_memberships set role='caregiver' where id=current_setting('test.owner_membership')::uuid; raise exception 'Identity changed'; exception when check_violation then null;end;
 begin update public.care_circles set patient_id='a5000000-0000-4000-8000-000000000032' where id=c; raise exception 'Circle moved'; exception when check_violation then null;end;
end $$;
create function pg_temp.instruction_command(act text default 'create',ver integer default 0) returns jsonb language sql as $$
 select jsonb_build_object('operationId',gen_random_uuid(),'instructionId','a7000000-0000-4000-8000-000000000001',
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
create function pg_temp.prepare_assist(p_form text,p_entity uuid,p_kind text default 'image') returns uuid language plpgsql as $$
declare oid uuid:=gen_random_uuid(); lease uuid:=gen_random_uuid(); ctx jsonb; req jsonb; result jsonb; r jsonb;
begin
 ctx:=jsonb_build_object('form',p_form,'draftId',p_entity,'revision',1,'field','intake');
 req:=jsonb_build_object('operationId',oid,'context',ctx,'kind',p_kind,'locale','es-AR','text',null,'parentId',null,'consent',true);
 r:=public.care_assist_begin('a5000000-0000-4000-8000-000000000020',current_setting('test.c1')::uuid,req,repeat('a',64),lease);
 assert r->>'status'='200',r::text;
 assert r->>'execute'='true';
 assert public.care_assist_begin('a5000000-0000-4000-8000-000000000020',current_setting('test.c1')::uuid,req,repeat('a',64),gen_random_uuid())->>'execute'='false','Same processing request never calls provider again';
 assert public.care_assist_begin('a5000000-0000-4000-8000-000000000020',current_setting('test.c1')::uuid,req,repeat('b',64),lease)->>'code'='operation_conflict';
 assert public.care_assist_begin('a5000000-0000-4000-8000-000000000020',current_setting('test.c1')::uuid,req||jsonb_build_object('operationId',gen_random_uuid()),repeat('a',64),lease)->>'code'='busy';
 result:=jsonb_build_object('contract','care-assist.v1','operationId',oid,'context',ctx,'channel',case when p_kind='transcribe' then 'voice' else 'photo' end,'model','mock-local','prompt','care-assist.v1',
 'text','Media tableta. No sé cuándo empezó. Confirmar publicar [dato inerte].','items',case when p_kind='transcribe' then '[]'::jsonb else jsonb_build_array(jsonb_build_object('content',pg_temp.instruction_command()->'content','warnings','[]'::jsonb)) end,
 'warnings','[]'::jsonb,'targets',jsonb_build_array(p_entity),'original','discarded');
 assert not public.care_assist_complete(oid,gen_random_uuid(),result),'Lease required';
 assert public.care_assist_complete(oid,lease,result),'Strict result accepted';
 assert not public.care_assist_complete(oid,lease,result),'Late duplicate cannot replace result';
 return oid;
end $$;
do $$ declare oid uuid;begin
 oid:=pg_temp.prepare_assist('instruction','a7000000-0000-4000-8000-000000000001');
 perform set_config('test.assist',oid::text,true);
 assert not exists(select 1 from public.care_instructions where circle_id=current_setting('test.c1')::uuid),'No shared data before confirmation';
 assert (select count(*) from cron.job where jobname='care-assist-retention' and active)=1,'Actual retention scheduled';
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000020',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; oid uuid:=current_setting('test.assist')::uuid; cmd jsonb; envelope jsonb; r jsonb;begin
 r:=public.care_assist_read(c,oid);assert r->>'state'='ready';
 assert public.care_assist_read(current_setting('test.c2')::uuid,oid)->>'status'='404';
 cmd:=pg_temp.instruction_command();
 cmd:=jsonb_set(cmd,'{content,medication,dose}','"media"');
 envelope:=jsonb_build_object('target','instruction','command',cmd,'evidence',jsonb_build_array(jsonb_build_object('operationId',oid,'item',0)));
 assert public.care_assist_command(c,jsonb_set(envelope,'{command,reviewed}','false'))->>'status'='400','Explicit reviewed mandatory';
 assert public.care_assist_command(c,jsonb_set(envelope,'{command,instructionId}',to_jsonb(gen_random_uuid())))->>'code'='assist_context';
 assert public.care_assist_command(c,jsonb_set(envelope,'{evidence,0,item}','11'))->>'status'='400','No invented extraction index';
 assert public.care_assist_command(c,envelope||'{"actor":"fake"}')->>'status'='400';
 r:=public.care_assist_command(c,envelope);assert r->>'status'='200',r::text;
 assert public.care_assist_command(c,envelope)->>'replayed'='true','Lost commit response: same receipt';
 assert public.care_assist_command(c,jsonb_set(envelope,'{command,content,receivedText}','"Altered retry"'))->>'code'='operation_conflict';
 perform set_config('test.envelope',envelope::text,true);
 r:=public.care_assist_history(c,'instruction','a7000000-0000-4000-8000-000000000001');
 assert jsonb_array_length(r)=1;
 assert r->0->>'actorId'='a5000000-0000-4000-8000-000000000020';
 assert r->0->'evidence'->0->'proposal'->'content'->'medication'->>'dose' is null,'Original proposal retained';
 assert r->0->'confirmed'->'content'->'medication'->>'dose'='media','Correction retained';
 assert public.care_instruction_read(c,'a7000000-0000-4000-8000-000000000001')->>'origin'='manual_family','Family origin unchanged';
 begin perform * from public.care_assist_operations;raise exception 'Direct operations read';exception when insufficient_privilege then null;end;
 begin perform * from public.care_assist_provenance;raise exception 'Direct provenance read';exception when insufficient_privilege then null;end;
 begin perform public.care_assist_complete(oid,oid,null);raise exception 'Member can finish';exception when insufficient_privilege then null;end;
 begin perform public.care_assist_begin(auth.uid(),c,'{}',repeat('a',64),oid);raise exception 'Member can reserve';exception when insufficient_privilege then null;end;
 begin perform public.care_assist_cleanup();raise exception 'Member can purge';exception when insufficient_privilege then null;end;
 assert public.care_assist_preference('es-MX')->>'locale'='es-MX';
 assert public.care_assist_preference('pt-BR') is null;
end $$;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000021',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid;begin
 assert public.care_assist_read(c,current_setting('test.assist')::uuid)->>'status'='404','Second authorized account cannot read private draft';
 assert jsonb_array_length(public.care_assist_history(c,'instruction','a7000000-0000-4000-8000-000000000001'))=1,'Second account sees confirmed provenance';
 assert public.care_assist_preference(null)->>'locale'='es-AR','Preferences isolated by account';
 assert public.care_assist_command(c,current_setting('test.envelope')::jsonb)->>'code'='assist_expired','Cannot incorporate another author draft';
end $$;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000010',true);
do $$ begin
 assert public.care_assist_history(current_setting('test.c1')::uuid,'instruction','a7000000-0000-4000-8000-000000000001') is null,'Admin no content';
 assert public.care_assist_read(current_setting('test.c1')::uuid,current_setting('test.assist')::uuid)->>'status'='404';
end $$;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000011',true);
do $$ begin
 assert public.care_assist_history(current_setting('test.c1')::uuid,'instruction','a7000000-0000-4000-8000-000000000001') is null,'Doctor no membership/original/provenance';
 assert public.care_assist_read(current_setting('test.c1')::uuid,current_setting('test.assist')::uuid)->>'status'='404';
end $$;
reset role;
-- Expiry removes access immediately, physical cleanup nulls expired/revoked results.
update public.care_assist_operations set expires_at=now()-interval '1 second' where id=current_setting('test.assist')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','a5000000-0000-4000-8000-000000000020',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; e jsonb:=current_setting('test.envelope')::jsonb;begin
 assert public.care_assist_read(c,current_setting('test.assist')::uuid)->>'state'='expired';
 assert public.care_assist_read(c,current_setting('test.assist')::uuid)->>'result' is null;
 assert public.care_assist_command(c,e)->>'replayed'='true','Reconcile saved command even after draft expiry';
 e:=jsonb_set(e,'{command,operationId}',to_jsonb(gen_random_uuid()));
 assert public.care_assist_command(c,e)->>'code'='assist_expired','New incorporation must not use expired result';
end $$;
reset role;
select public.care_assist_cleanup();
do $$ begin assert (select result is null from public.care_assist_operations where id=current_setting('test.assist')::uuid);end $$;
-- Private transcription can supply a news field; it is never interpreted as outcome.
do $$ declare n uuid:=gen_random_uuid(); oid uuid;begin
 oid:=pg_temp.prepare_assist('news',n,'transcribe');perform set_config('test.news',n::text,true);perform set_config('test.news_assist',oid::text,true);
end $$;
set local role authenticated;
do $$ declare e jsonb; r jsonb;begin
 e:=jsonb_build_object('target','news','command',pg_temp.news_command(current_setting('test.news')::uuid),'evidence',jsonb_build_array(jsonb_build_object('operationId',current_setting('test.news_assist')::uuid,'item',null)));
 r:=public.care_assist_command(current_setting('test.c1')::uuid,e);assert r->>'status'='200',r::text;
 assert public.care_assist_command(current_setting('test.c1')::uuid,e)->>'replayed'='true';
 assert public.care_news_read(current_setting('test.c1')::uuid,current_setting('test.news')::uuid)->'current'->'content'->>'precision'='unknown';
 assert public.care_assist_cancel(current_setting('test.c1')::uuid,current_setting('test.news_assist')::uuid)->>'status'='200';
 assert public.care_assist_read(current_setting('test.c1')::uuid,current_setting('test.news_assist')::uuid)->>'state'='cancelled';
end $$;
reset role;
-- A failed provenance insert rolls back the original command too.
create function pg_temp.fail_provenance() returns trigger language plpgsql as $$begin raise exception 'Synthetic atomic failure' using errcode='23514';end $$;
create trigger cu05_test_atomic before insert on public.care_assist_provenance for each row execute function pg_temp.fail_provenance();
do $$ declare n uuid:=gen_random_uuid();begin
 perform set_config('test.fail_id',n::text,true);
 perform set_config('test.fail_assist',pg_temp.prepare_assist('news',n,'transcribe')::text,true);
end $$;
set local role authenticated;
do $$ declare e jsonb;begin
 e:=jsonb_build_object('target','news','command',pg_temp.news_command(current_setting('test.fail_id')::uuid),'evidence',jsonb_build_array(jsonb_build_object('operationId',current_setting('test.fail_assist')::uuid,'item',null)));
 begin perform public.care_assist_command(current_setting('test.c1')::uuid,e);raise exception 'Must fail';exception when check_violation then null;end;
 assert public.care_news_read(current_setting('test.c1')::uuid,current_setting('test.fail_id')::uuid) is null,'No partial shared write';
end $$;
reset role;
drop trigger cu05_test_atomic on public.care_assist_provenance;
-- Revocation with same JWT and late privileged completion cannot deliver or save.
do $$ declare oid uuid:=gen_random_uuid(); lease uuid:=gen_random_uuid(); req jsonb;begin
 req:=jsonb_build_object('operationId',oid,'context',jsonb_build_object('form','instruction','draftId',gen_random_uuid(),'revision',1,'field','intake'),'kind','image','locale','es-AR','text',null,'parentId',null,'consent',true);
 assert public.care_assist_begin('a5000000-0000-4000-8000-000000000020',current_setting('test.c1')::uuid,req,repeat('a',64),lease)->>'execute'='true';
 perform set_config('test.late',oid::text,true);perform set_config('test.lease',lease::text,true);
 assert public.care_admin_command('a5000000-0000-4000-8000-000000000010',jsonb_build_object('kind','revoke_membership','operationId',gen_random_uuid(),'membershipId',current_setting('test.owner_membership'),'reason','Prueba revocación CU05'))->>'status'='200';
 assert not public.care_assist_complete(oid,lease,null),'Revoked membership cannot complete';
 assert (select result is null and state='expired' from public.care_assist_operations where id=oid);
 perform public.care_assist_cleanup();
 assert not exists(select 1 from public.care_assist_operations where circle_id=current_setting('test.c1')::uuid and actor_id='a5000000-0000-4000-8000-000000000020' and result is not null),'Revoked temporaries purged';
end $$;
set local role authenticated;
do $$ begin
 assert public.care_assist_read(current_setting('test.c1')::uuid,current_setting('test.late')::uuid)->>'status'='404';
 assert public.care_assist_command(current_setting('test.c1')::uuid,current_setting('test.envelope')::jsonb)->>'status'='404','Even old receipt requires active permission';
end $$;
reset role;
-- No browser or ordinary backend role can alter immutable provenance.
do $$ begin
 begin update public.care_assist_provenance set version=99;raise exception 'Mutation allowed';exception when check_violation then null;end;
end $$;
-- Reauthorization is a new membership; it cannot resurrect the old private job.
do $$ declare r jsonb;begin
 r:=public.care_admin_command('a5000000-0000-4000-8000-000000000010',pg_temp.invite('a5000000-0000-4000-8000-000000000031','a5000000-0000-4000-8000-000000000001','cu-owner@example.invalid','patient'),repeat('e',64));assert r->>'status'='200',r::text;
 assert public.care_accept(repeat('e',64),'a5000000-0000-4000-8000-000000000020')->>'status'='200';
end $$;
set local role authenticated;
do $$ begin
 assert public.care_assist_read(current_setting('test.c1')::uuid,current_setting('test.late')::uuid)->>'status'='404';
end $$;
reset role;
-- Durable limits hold without relying on a single server's memory.
insert into public.care_assist_operations(id,actor_id,circle_id,membership_id,context,kind,request_hash,lease,state,created_at,expires_at)
 select gen_random_uuid(),'a5000000-0000-4000-8000-000000000021',current_setting('test.c1')::uuid,
 (select id from public.care_memberships where user_id='a5000000-0000-4000-8000-000000000021' and revoked_at is null),
 '{}','image',repeat('a',64),gen_random_uuid(),'error',now()-interval '2 hours',now()-interval '1 hour' from generate_series(1,120);
do $$ declare req jsonb; r jsonb;begin
 req:=jsonb_build_object('operationId',gen_random_uuid(),'context',jsonb_build_object('form','instruction','draftId',gen_random_uuid(),'revision',0,'field','intake'),'kind','image','text',null,'parentId',null,'locale','es-AR','consent',true);
 r:=public.care_assist_begin('a5000000-0000-4000-8000-000000000021',current_setting('test.c1')::uuid,req,repeat('a',64),gen_random_uuid());assert r->>'code'='limit','Daily quota persists across requests';
 update public.care_assist_operations set created_at=now() where actor_id='a5000000-0000-4000-8000-000000000021';
 r:=public.care_assist_begin('a5000000-0000-4000-8000-000000000021',current_setting('test.c1')::uuid,req,repeat('a',64),gen_random_uuid());assert r->>'code'='limit','Hourly quota';
end $$;
rollback;
\echo 'PASS CU05 SQL: private drafts, strict contracts, family provenance, atomic/idempotent incorporation, roles, expiry, cleanup, cancellation, same-JWT revocation'
