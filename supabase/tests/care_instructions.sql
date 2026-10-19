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
set local role authenticated;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000020',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; cmd jsonb:=pg_temp.instruction_command(); r jsonb; v jsonb; n integer; begin
 assert public.care_instruction_read(c)->'instructions'='[]'::jsonb,'True empty';
 assert public.care_instruction_command(c,cmd||'{"origin":"professional"}')->>'status'='400','No professional origin injection';
 assert public.care_instruction_command(c,cmd||'{"reviewed":false}')->>'status'='400','Explicit review';
 assert public.care_instruction_command(c,jsonb_set(cmd,'{content,indicationDate}','"2025-02-29"'))->>'status'='400','Real date';
 assert public.care_instruction_command(c,jsonb_set(cmd,'{content,medication,endDate}','"2026-10-24"'))->>'status'='400','Date consistency';
 assert public.care_instruction_command(c,jsonb_set(cmd,'{content,medication,customFrequency}','"otra"'))->>'status'='400','Exclusive frequency';
 r:=public.care_instruction_command(c,cmd); assert r->>'status'='200','Create reviewed';
 perform set_config('test.instruction_command',cmd::text,true);
 assert public.care_instruction_command(c,cmd)->>'replayed'='true','Replay';
 assert public.care_instruction_command(c,jsonb_set(cmd,'{content,note}','"diferente"'))->>'code'='operation_conflict','Operation binding';
 assert public.care_instruction_operation(c,(cmd->>'operationId')::uuid)->>'version'='1','Reconcile';
 v:=public.care_instruction_read(c,'96000000-0000-4000-8000-000000000001');
 assert v->'current'->'content'->>'receivedText'='  Texto ficticio literal  ','Literal preserved';
 assert v->'current'->'content'->'indicationDate'='null'::jsonb,'Unknown date stays unknown';
 assert v->'current'->'reviewer'->>'id'=auth.uid()::text,'Real account';
 assert (select count(*) from public.care_instruction_revisions where instruction_id='96000000-0000-4000-8000-000000000001')=1,'One revision';
 begin update public.care_instructions set circle_id=current_setting('test.c2')::uuid; raise exception 'Unexpected direct write'; exception when insufficient_privilege then null;end;
 begin insert into public.care_instruction_revisions values(gen_random_uuid(),c,1,'{}',null);raise exception 'Unexpected revision write';exception when insufficient_privilege then null;end;
 assert not has_table_privilege('service_role','public.care_instruction_revisions','SELECT'),'No service role grant';
 assert not has_table_privilege('authenticated','public.care_instruction_audit','SELECT'),'No technical audit read';
end $$;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000021',true);
do $$ declare c uuid:=current_setting('test.c1')::uuid; cmd jsonb:=pg_temp.instruction_command('correct',1); v jsonb; begin
 assert jsonb_array_length(public.care_instruction_read(c)->'instructions')=1,'Second member reads';
 assert public.care_instruction_read(current_setting('test.c2')::uuid) is null,'Other hospital not granted';
 cmd:=jsonb_set(cmd,'{content,source}','"Fuente corregida"');
 assert public.care_instruction_command(c,cmd)->>'version'='2','Second member can correct';
 v:=public.care_instruction_read(c,'96000000-0000-4000-8000-000000000001');
 assert v->'current'->'reviewer'->>'id'=auth.uid()::text,'Reviewer from server';
 assert v->'current'->'noteAuthor'->>'id'='94000000-0000-4000-8000-000000000020','Unchanged note preserves real author';
 assert v->'revisions'->1->'content'->>'source'='Fuente inicial ficticia','Initial source immutable';
 cmd:=jsonb_set(pg_temp.instruction_command('correct',2),'{content,note}','"Nota corregida por cuidador"');
 assert public.care_instruction_command(c,cmd)->>'version'='3';
 assert public.care_instruction_read(c,'96000000-0000-4000-8000-000000000001')->'current'->'noteAuthor'->>'id'=auth.uid()::text,'Changed note gets real author';
 assert public.care_instruction_command(c,pg_temp.instruction_command('correct',1))->>'code'='version_conflict','No silent overwrite';
 cmd:=pg_temp.instruction_command('suspend',3)||'{"content":null,"reason":"Cambio ficticio informado"}';
 assert public.care_instruction_command(c,cmd)->>'version'='4';
 assert public.care_instruction_read(c,'96000000-0000-4000-8000-000000000001')->'current'->>'state'='suspended';
 assert public.care_instruction_command(c,pg_temp.instruction_command('resume',4)||'{"content":null,"reason":"Cambio ficticio informado"}')->>'version'='5';
 assert public.care_instruction_command(c,pg_temp.instruction_command('archive',5)||'{"content":null,"reason":"Retirar del listado vigente"}')->>'version'='6';
 assert public.care_instruction_command(c,pg_temp.instruction_command('correct',6))->>'code'='archived';
 assert jsonb_array_length(public.care_instruction_read(c,'96000000-0000-4000-8000-000000000001')->'revisions')=6,'History preserved';
end $$;
-- Every staff/admin/stranger identity remains outside the new content.
do $$ declare u text; c uuid:=current_setting('test.c1')::uuid; begin
 foreach u in array array['94000000-0000-4000-8000-000000000010','94000000-0000-4000-8000-000000000011','94000000-0000-4000-8000-000000000013','94000000-0000-4000-8000-000000000022'] loop
  perform set_config('request.jwt.claim.sub',u,true);
  assert public.care_instruction_read(c) is null,'Personal membership required';
  assert (select count(*) from public.care_instructions where circle_id=c)=0,'RLS instructions';
  assert (select count(*) from public.care_instruction_revisions where circle_id=c)=0,'RLS history';
  assert public.care_instruction_command(c,pg_temp.instruction_command())->>'status'='404','No staff write';
 end loop;
end $$;
reset role;
-- A known opaque path alone never grants access. SQL fixture metadata, browser suite tests real bytes.
insert into public.care_instruction_attachments(id,circle_id,instruction_id,created_by,name,mime,size,sha256,path,attached)
 values('96000000-0000-4000-8000-000000000002',current_setting('test.c1')::uuid,'96000000-0000-4000-8000-000000000001',
 '94000000-0000-4000-8000-000000000020','fixture.png','image/png',10,repeat('a',64),current_setting('test.c1')||'/96000000-0000-4000-8000-000000000002',true);
insert into storage.objects(bucket_id,name,metadata) values('care-instruction-files',current_setting('test.c1')||'/96000000-0000-4000-8000-000000000002','{"size":10,"mimetype":"image/png"}');
set local role authenticated;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000020',true);
select set_config('storage.operation','storage.object.get_authenticated',true);
do $$begin assert (select count(*) from storage.objects where bucket_id='care-instruction-files')=1,'Member authenticated read';end $$;
-- Storage >=1.80 resolves authenticated downloads through the info operation first.
select set_config('storage.operation','storage.object.get_authenticated_info',true);
do $$begin assert (select count(*) from storage.objects where bucket_id='care-instruction-files')=1,'Member authenticated info';end $$;
select set_config('storage.operation','object.get_authenticated_info',true);
do $$begin assert (select count(*) from storage.objects where bucket_id='care-instruction-files')=1,'Unprefixed info operation';end $$;
select set_config('storage.operation','storage.object.sign',true);
do $$begin assert (select count(*) from storage.objects where bucket_id='care-instruction-files')=0,'No signed URL capability';end $$;
reset role;
update public.care_memberships set revoked_at=now(),revoked_by='94000000-0000-4000-8000-000000000010' where id=current_setting('test.owner_membership')::uuid;
set local role authenticated;
select set_config('storage.operation','storage.object.get_authenticated',true);
do $$declare c uuid:=current_setting('test.c1')::uuid;begin
 assert public.care_instruction_read(c) is null,'Revoked same JWT';
 assert public.care_instruction_command(c,current_setting('test.instruction_command')::jsonb)->>'status'='404','Revocation before replay';
 assert public.care_instruction_operation(c,(current_setting('test.instruction_command')::jsonb->>'operationId')::uuid)->>'status'='404','No operation leak';
 assert public.care_attachment_read(c,'96000000-0000-4000-8000-000000000002') is null,'No metadata';
 assert (select count(*) from storage.objects where bucket_id='care-instruction-files')=0,'No new download';
 assert public.care_instruction_read(current_setting('test.c2')::uuid) is not null,'Other explicit link retained';
end $$;
select set_config('storage.operation','storage.object.get_authenticated_info',true);
do $$begin assert (select count(*) from storage.objects where bucket_id='care-instruction-files')=0,'No info after revocation';end $$;
reset role;
update public.hospitals set active=false where id='94000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','94000000-0000-4000-8000-000000000021',true);
do $$begin assert public.care_instruction_read(current_setting('test.c1')::uuid) is null,'Inactive hospital';assert (select count(*) from storage.objects where bucket_id='care-instruction-files')=0;end $$;
reset role;
do $$begin
 assert (select count(*) from public.care_instruction_audit where instruction_id='96000000-0000-4000-8000-000000000001')=6,'One audit per revision';
 begin update public.care_instruction_revisions set snapshot='{}' where instruction_id='96000000-0000-4000-8000-000000000001';raise exception 'Unexpected history mutation';exception when check_violation then null;end;
end $$;
rollback;
