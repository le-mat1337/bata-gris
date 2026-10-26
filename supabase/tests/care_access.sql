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
set local role authenticated;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000020',true);
do $$ declare r jsonb;begin
 assert not has_sequence_privilege('authenticated','public.care_access_audit_id_seq','USAGE'),'Audit sequence private';
 r:=public.care_session_read();assert jsonb_array_length(r->'patients')=2,'Multiple explicit links, two hospitals';
 assert (select count(*) from jsonb_object_keys(r->'patients'->0))=9,'Only the allowed fields (CU-11 adds kind and person)';
 assert r->'patients'->0->>'kind'='hospital' and r->'patients'->0->'person'='null'::jsonb,'Hospital links have no family-entered person';
 assert public.care_circle_read(current_setting('test.c1')::uuid)->>'role'='patient';
 assert public.care_circle_read(current_setting('test.c2')::uuid)->>'role'='caregiver';
 assert (select count(*) from public.patients)=0,'No full patient table';
 assert (select count(*) from public.consultations)=0,'No clinical access';
 assert (select count(*) from public.voice_sessions)=0,'No drafts';
 assert (select count(*) from public.voice_revisions)=0,'No documents';
 assert (select count(*) from storage.objects)=0,'No audio';
 begin perform * from public.care_invitations; raise exception 'Hashes exposed';exception when insufficient_privilege then null;end;
 begin update public.care_profiles set name='Alterado'; raise exception 'Profile changed';exception when insufficient_privilege then null;end;
 begin insert into public.care_memberships(circle_id,user_id,role,invitation_id) values(gen_random_uuid(),auth.uid(),'patient',gen_random_uuid()); raise exception 'Membership inserted';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000022',true);
do $$begin
 assert public.care_circle_read(current_setting('test.c1')::uuid) is null;
 assert public.care_circle_read(gen_random_uuid()) is null;
 assert public.care_session_read()->'profile'='null'::jsonb;
 assert public.care_session_read()->'patients'='[]'::jsonb;
end $$;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000021',true);
do $$begin assert public.care_circle_read(current_setting('test.c1')::uuid)->>'role'='caregiver';end $$;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000010',true);
do $$begin assert public.is_app_admin(),'Persistent admin_users authority'; assert public.care_session_read()->'patients'='[]'::jsonb,'Admin is not member';end $$;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000011',true);
do $$begin
 assert public.care_circle_read(current_setting('test.c1')::uuid) is null,'Staff is not member';
 begin perform public.care_admin_command(auth.uid(),'{}');raise exception 'Doctor managed care';exception when insufficient_privilege then null;end;
 begin perform public.care_accept(repeat('a',64),auth.uid());raise exception 'Doctor accepted directly';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000013',true);
do $$begin
 begin perform public.care_admin_command(auth.uid(),'{}');raise exception 'Secretary managed care';exception when insufficient_privilege then null;end;
end $$;
set local role anon;
do $$begin
 begin perform public.care_session_read();raise exception 'Anonymous reads';exception when insufficient_privilege then null;end;
 begin select count(*) from public.care_profiles;raise exception 'Anonymous profile';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$declare a uuid:='94000000-0000-4000-8000-000000000010';r jsonb; rid uuid;begin
 r:=public.care_admin_command(a,jsonb_build_object('kind','create_reset','operationId',gen_random_uuid(),'userId','94000000-0000-4000-8000-000000000020'),repeat('d',64)); assert r->>'status'='200';rid:=(r->>'id')::uuid;
 assert public.care_claim_reset(repeat('d',64)) is not null;
 assert public.care_claim_reset(repeat('d',64)) is null,'Cannot reuse processing token';
 assert public.care_admin_command(a,jsonb_build_object('kind','create_reset','operationId',gen_random_uuid(),'userId','94000000-0000-4000-8000-000000000020'),repeat('e',64))->>'code'='pending_reset';
 assert public.care_admin_command(a,jsonb_build_object('kind','revoke_reset','operationId',gen_random_uuid(),'resetId',rid))->>'status'='200';
 assert not public.care_finish_reset(rid,'used'),'Late response cannot undo revocation';
 assert (select status from public.care_password_resets where id=rid)='revoked';
 r:=public.care_admin_command(a,jsonb_build_object('kind','create_reset','operationId',gen_random_uuid(),'userId','94000000-0000-4000-8000-000000000020'),repeat('e',64));assert r->>'status'='200';
 assert public.care_claim_reset(repeat('e',64)) is not null;
 assert public.care_finish_reset((r->>'id')::uuid,'used');assert public.care_claim_reset(repeat('e',64)) is null;
 -- Revocation with the exact original JWT identity; second hospital remains available.
 assert public.care_admin_command(a,jsonb_build_object('kind','revoke_membership','operationId',gen_random_uuid(),'membershipId',current_setting('test.owner_membership')))->>'status'='200';
 assert public.care_accept(repeat('a',64),'94000000-0000-4000-8000-000000000020')->>'status'='404','Never restore revoked link';
 assert public.care_account_enabled('94000000-0000-4000-8000-000000000020'),'Revocation does not ban';
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000020',true);
do $$begin assert public.care_circle_read(current_setting('test.c1')::uuid) is null;assert jsonb_array_length(public.care_session_read()->'patients')=1;end $$;
reset role;
update public.hospitals set active=false where id='94000000-0000-4000-8000-000000000002';
set local role authenticated;
do $$begin assert public.care_circle_read(current_setting('test.c2')::uuid) is null;assert public.care_session_read()->'patients'='[]'::jsonb;assert public.care_session_read()->'profile'<>'null'::jsonb;end $$;
reset role;
do $$declare a uuid:='94000000-0000-4000-8000-000000000010';cmd jsonb;r jsonb;begin
 assert public.care_accept(repeat('c',64),'94000000-0000-4000-8000-000000000020')->>'status'='404','Inactive hospital';
 assert public.care_admin_command(a,jsonb_build_object('kind','create_reset','operationId',gen_random_uuid(),'userId','94000000-0000-4000-8000-000000000020'),repeat('f',64))->>'status'='404','Reset requires active access';
 cmd:=pg_temp.invite('94000000-0000-4000-8000-000000000031','94000000-0000-4000-8000-000000000001','cu-owner@example.invalid','patient');
 r:=public.care_admin_command(a,cmd,repeat('f',64));assert r->>'status'='200','New invitation after revocation';
 update public.care_invitations set expires_at=now()-interval '1 second' where token_hash=repeat('f',64);
 assert public.care_accept(repeat('f',64),'94000000-0000-4000-8000-000000000020')->>'status'='404','Expired token';
 r:=public.care_admin_command(a,jsonb_set(cmd,'{input,operationId}',to_jsonb(gen_random_uuid())),repeat('0',64));assert r->>'status'='200','Expired pending no longer blocks';
 assert (select status from public.care_invitations where token_hash=repeat('f',64))='expired';
 assert public.care_admin_command(a,jsonb_build_object('kind','revoke_invitation','operationId',gen_random_uuid(),'invitationId',r->>'id'))->>'status'='200';
 assert public.care_accept(repeat('0',64),'94000000-0000-4000-8000-000000000020')->>'status'='404';
end $$;
rollback;
