-- CU-10: invitaciones creadas por integrantes, baja propia y nombre propio. Fixtures ficticias locales, rollback.
begin;
insert into public.hospitals(id,name) values
 ('98000000-0000-4000-8000-000000000001','Hospital MI Norte'),('98000000-0000-4000-8000-000000000002','Hospital MI Sur');
insert into auth.users(id,email) values
 ('98000000-0000-4000-8000-000000000010','mi-admin@example.invalid'),
 ('98000000-0000-4000-8000-000000000011','mi-doctor@example.invalid'),
 ('98000000-0000-4000-8000-000000000012','mi-doctor-sur@example.invalid'),
 ('98000000-0000-4000-8000-000000000020','mi-owner@example.invalid'),
 ('98000000-0000-4000-8000-000000000021','mi-carer@example.invalid'),
 ('98000000-0000-4000-8000-000000000022','mi-carer2@example.invalid'),
 ('98000000-0000-4000-8000-000000000023','mi-sur@example.invalid'),
 ('98000000-0000-4000-8000-000000000024','mi-tia@example.invalid'),
 ('98000000-0000-4000-8000-000000000025','mi-ajena@example.invalid');
insert into public.admin_users(user_id,email) values('98000000-0000-4000-8000-000000000010','mi-admin@example.invalid');
insert into public.doctors(id,name,email,license_number,organization_id) values
 ('98000000-0000-4000-8000-000000000011','Médico MI','mi-doctor@example.invalid','TEST','98000000-0000-4000-8000-000000000001'),
 ('98000000-0000-4000-8000-000000000012','Médica MI Sur','mi-doctor-sur@example.invalid','TEST','98000000-0000-4000-8000-000000000002');
insert into public.patients(id,doctor_id,hospital_id,full_name,dni,birth_date) values
 ('98000000-0000-4000-8000-000000000031','98000000-0000-4000-8000-000000000011','98000000-0000-4000-8000-000000000001','Alex Prueba MI','90000881','1950-02-03'),
 ('98000000-0000-4000-8000-000000000032','98000000-0000-4000-8000-000000000012','98000000-0000-4000-8000-000000000002','Sol Prueba MI','90000882','1955-02-03');
insert into public.care_profiles(user_id,name) values('98000000-0000-4000-8000-000000000025','Ajena MI');
create function pg_temp.admin_invite(p_patient text,p_hospital text,p_email text,p_role text) returns jsonb language sql as $$
 select jsonb_build_object('kind','invite','input',jsonb_build_object('operationId',gen_random_uuid(),'patientId',p_patient,'hospitalId',p_hospital,'email',p_email,'name','Cuenta MI','role',p_role)||
 case when p_role='patient' then '{"identityVerified":true}'::jsonb else '{"relationship":"Familia","authorizedBy":"patient","authorizationReference":"Referencia ficticia de prueba"}'::jsonb end);
$$;
create function pg_temp.minv(p_email text,p_op uuid default gen_random_uuid()) returns jsonb language sql as $$
 select jsonb_build_object('kind','member_invite','operationId',p_op,'email',p_email,'name','Tía Prueba','relationship','Tía');
$$;
create function pg_temp.hash(n int) returns text language sql as $$ select lpad(to_hex(n),64,'a') $$;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub',u,true); select set_config('request.jwt.claims',json_build_object('sub',u,'role','authenticated')::text,true); $$;
do $$ declare a uuid:='98000000-0000-4000-8000-000000000010'; r jsonb; begin
 r:=public.care_admin_command(a,pg_temp.admin_invite('98000000-0000-4000-8000-000000000031','98000000-0000-4000-8000-000000000001','mi-owner@example.invalid','patient'),repeat('1',64));
 assert r->>'status'='200',r::text; perform set_config('test.c',r->>'circleId',true);
 assert public.care_accept(repeat('1',64),'98000000-0000-4000-8000-000000000020')->>'status'='200';
 assert public.care_admin_command(a,pg_temp.admin_invite('98000000-0000-4000-8000-000000000031','98000000-0000-4000-8000-000000000001','mi-carer@example.invalid','caregiver'),repeat('2',64))->>'status'='200';
 assert public.care_accept(repeat('2',64),'98000000-0000-4000-8000-000000000021')->>'status'='200';
 assert public.care_admin_command(a,pg_temp.admin_invite('98000000-0000-4000-8000-000000000031','98000000-0000-4000-8000-000000000001','mi-carer2@example.invalid','caregiver'),repeat('3',64))->>'status'='200';
 assert public.care_accept(repeat('3',64),'98000000-0000-4000-8000-000000000022')->>'status'='200';
 r:=public.care_admin_command(a,pg_temp.admin_invite('98000000-0000-4000-8000-000000000032','98000000-0000-4000-8000-000000000002','mi-sur@example.invalid','caregiver'),repeat('4',64));
 perform set_config('test.c2',r->>'circleId',true);
 assert public.care_accept(repeat('4',64),'98000000-0000-4000-8000-000000000023')->>'status'='200';
 -- Invitación administrativa pendiente: los integrantes nunca la tocan.
 r:=public.care_admin_command(a,pg_temp.admin_invite('98000000-0000-4000-8000-000000000031','98000000-0000-4000-8000-000000000001','mi-admin-pend@example.invalid','caregiver'),repeat('5',64));
 perform set_config('test.admininv',r->>'id',true);
end $$;
set local role authenticated;

-- 1. Un cuidador invita; el servidor fija rol, autorización, referencia y origen; care_accept da el vínculo.
do $$ declare c uuid:=current_setting('test.c')::uuid; r jsonb; op uuid:=gen_random_uuid(); i record; begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000021');
 r:=public.care_member_invite(c,pg_temp.minv('MI-Tia@Example.invalid',op),pg_temp.hash(1));
 assert r->>'status'='400' and r->>'code'='invalid','El mail llega normalizado desde la API; el SQL no lo corrige: '||r::text;
 r:=public.care_member_invite(c,pg_temp.minv('mi-tia@example.invalid',op),pg_temp.hash(1));
 assert r->>'status'='200' and r->>'kind'='member_invite' and (r->>'replayed')::boolean=false,r::text;
 perform set_config('test.tiainv',r->>'id',true);
 r:=public.care_member_invite(c,pg_temp.minv('mi-tia@example.invalid',op),pg_temp.hash(1));
 assert (r->>'replayed')::boolean and r->>'id'=current_setting('test.tiainv'),'Replay devuelve el mismo resultado: '||r::text;
 r:=public.care_member_invite(c,pg_temp.minv('mi-otra@example.invalid',op),pg_temp.hash(2));
 assert r->>'code'='operation_conflict','Mismo pedido con otros datos: '||r::text;
 r:=public.care_member_invite(c,pg_temp.minv('mi-tia@example.invalid')||'{"role":"patient"}',pg_temp.hash(3));
 assert r->>'code'='invalid','Nadie elige el rol: '||r::text;
 r:=public.care_member_invite(c,pg_temp.minv('mi-tia@example.invalid'),pg_temp.hash(3));
 assert r->>'code'='pending_invitation',r::text;
 r:=public.care_member_invite(c,pg_temp.minv('mi-carer2@example.invalid'),pg_temp.hash(3));
 assert r->>'code'='active_membership',r::text;
 r:=public.care_member_invite(c,pg_temp.minv('mi-x@example.invalid'),'no-es-hash');
 assert r->>'code'='invalid',r::text;
end $$;
reset role;
do $$ declare i public.care_invitations; begin
 select * into i from public.care_invitations where id=current_setting('test.tiainv')::uuid;
 assert i.role='caregiver' and i.authorized_by='representative' and i.created_by='98000000-0000-4000-8000-000000000021' and i.invited_by_membership is not null,'Fijados por servidor';
 assert i.authorization_reference like 'Invitación desde el círculo por %' and i.authorization_reference not like '%@%','Referencia sin datos personales';
 assert (select count(*) from public.care_access_audit where invitation_id=i.id and action='member_invite')=1,'Auditoría una vez';
 assert public.care_accept(pg_temp.hash(1),'98000000-0000-4000-8000-000000000024')->>'status'='200','La invitación del círculo se acepta con el recorrido de siempre';
end $$;
set local role authenticated;

-- 2. La persona cuidada invita: autorizó la paciente. Listado enmascarado. Ajenos y otro hospital, nada.
do $$ declare c uuid:=current_setting('test.c')::uuid; c2 uuid:=current_setting('test.c2')::uuid; r jsonb; begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000020');
 r:=public.care_member_invite(c,pg_temp.minv('mi-prima@example.invalid'),pg_temp.hash(10));
 assert r->>'status'='200',r::text; perform set_config('test.primainv',r->>'id',true);
 r:=public.care_member_invitations(c);
 assert r->>'status'='200' and jsonb_array_length(r->'items')=2,'Solo las del círculo, no la administrativa: '||r::text;
 assert r::text not like '%mi-prima@%' and r::text not like '%mi-tia@%','Nunca el mail completo';
 assert exists(select 1 from jsonb_array_elements(r->'items') x where x->>'status'='accepted' and x->>'createdByName'<>'' and (x->>'self')::boolean=false),'Aceptada, con autor: '||r::text;
 assert exists(select 1 from jsonb_array_elements(r->'items') x where x->>'maskedEmail'='m•••@e•••.invalid'),r::text;
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000023');
 assert public.care_member_invite(c,pg_temp.minv('mi-y@example.invalid'),pg_temp.hash(11))->>'status'='404','Integrante de otro círculo';
 assert public.care_member_invitations(c)->>'status'='404';
 assert public.care_member_invite(c2,pg_temp.minv('mi-y@example.invalid'),pg_temp.hash(11))->>'status'='200','Sí en su propio círculo';
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000025');
 assert public.care_member_invite(c,pg_temp.minv('mi-z@example.invalid'),pg_temp.hash(12))->>'status'='404','Perfil sin vínculo';
end $$;
reset role;
do $$ begin
 assert (select authorized_by from public.care_invitations where id=current_setting('test.primainv')::uuid)='patient';
end $$;
set local role authenticated;

-- 3. Revocar: solo quien invitó o la persona cuidada; nunca una administrativa; aceptada no.
do $$ declare c uuid:=current_setting('test.c')::uuid; r jsonb; begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000021');
 r:=public.care_member_invite(c,pg_temp.minv('mi-sobrina@example.invalid'),pg_temp.hash(20)); perform set_config('test.sobinv',r->>'id',true);
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000022');
 r:=public.care_member_invitation_revoke(c,jsonb_build_object('kind','member_revoke_invitation','operationId',gen_random_uuid(),'invitationId',current_setting('test.sobinv')));
 assert r->>'status'='409' and r->>'code'='not_inviter',r::text;
 r:=public.care_member_invitation_revoke(c,jsonb_build_object('kind','member_revoke_invitation','operationId',gen_random_uuid(),'invitationId',current_setting('test.admininv')));
 assert r->>'status'='404','Una invitación de administración no es del círculo: '||r::text;
 r:=public.care_member_invitation_revoke(c,jsonb_build_object('kind','member_revoke_invitation','operationId',gen_random_uuid(),'invitationId',current_setting('test.tiainv')));
 assert r->>'code'='not_inviter' or r->>'code'='already_accepted',r::text;
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000021');
 r:=public.care_member_invitation_revoke(c,jsonb_build_object('kind','member_revoke_invitation','operationId',gen_random_uuid(),'invitationId',current_setting('test.tiainv')));
 assert r->>'code'='already_accepted',r::text;
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000020');
 r:=public.care_member_invitation_revoke(c,jsonb_build_object('kind','member_revoke_invitation','operationId',gen_random_uuid(),'invitationId',current_setting('test.sobinv')));
 assert r->>'status'='200','La persona cuidada revoca: '||r::text;
 r:=public.care_member_invitation_revoke(c,jsonb_build_object('kind','member_revoke_invitation','operationId',gen_random_uuid(),'invitationId',current_setting('test.sobinv')));
 assert r->>'status'='200','Revocar dos veces es idempotente: '||r::text;
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000021');
 r:=public.care_member_invite(c,pg_temp.minv('mi-sobrina@example.invalid'),pg_temp.hash(21));
 assert r->>'status'='200','Revocada deja de bloquear: '||r::text; perform set_config('test.sob2',r->>'id',true);
end $$;
reset role;
do $$ declare r jsonb; begin
 r:=public.care_admin_command('98000000-0000-4000-8000-000000000010',jsonb_build_object('kind','revoke_invitation','operationId',gen_random_uuid(),'invitationId',current_setting('test.sob2')),null);
 assert r->>'status'='200','Administración revoca una invitación del círculo: '||r::text;
 assert public.care_accept(pg_temp.hash(21),'98000000-0000-4000-8000-000000000025')->>'status'<>'200','Revocada no se acepta';
 assert (select count(*) from public.care_access_audit where invitation_id=current_setting('test.sobinv')::uuid and action='member_revoke_invitation')=1,'Auditoría de revocación una vez';
end $$;
set local role authenticated;

-- 4. Límites: 10 pendientes por círculo y 20 invitaciones por cuenta en 24 h.
do $$ declare c uuid:=current_setting('test.c')::uuid; r jsonb; k int; pend int; begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000022');
 select count(*) into pend from jsonb_array_elements(public.care_member_invitations(c)->'items') x where x->>'status'='pending';
 for k in 1..(10-pend) loop
  r:=public.care_member_invite(c,pg_temp.minv('mi-lim'||k||'@example.invalid'),pg_temp.hash(100+k)); assert r->>'status'='200',k||' '||r::text;
 end loop;
 r:=public.care_member_invite(c,pg_temp.minv('mi-lim-extra@example.invalid'),pg_temp.hash(199));
 assert r->>'status'='429' and r->>'code'='circle_limit',r::text;
end $$;
do $$ declare c2 uuid:=current_setting('test.c2')::uuid; r jsonb; k int; begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000023');
 -- Ya invitó una vez en el bloque 2; revoca cada una para no chocar con el límite del círculo.
 for k in 1..19 loop
  r:=public.care_member_invite(c2,pg_temp.minv('mi-acc'||k||'@example.invalid'),pg_temp.hash(300+k)); assert r->>'status'='200',k||' '||r::text;
  assert public.care_member_invitation_revoke(c2,jsonb_build_object('kind','member_revoke_invitation','operationId',gen_random_uuid(),'invitationId',r->>'id'))->>'status'='200';
 end loop;
 r:=public.care_member_invite(c2,pg_temp.minv('mi-acc-extra@example.invalid'),pg_temp.hash(399));
 assert r->>'status'='429' and r->>'code'='account_limit',r::text;
end $$;

-- 5. Vencida se informa como vencida.
reset role;
update public.care_invitations set expires_at=now()-interval '1 minute' where id=current_setting('test.primainv')::uuid;
set local role authenticated;
do $$ declare c uuid:=current_setting('test.c')::uuid; begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000020');
 assert exists(select 1 from jsonb_array_elements(public.care_member_invitations(c)->'items') x where x->>'id'=current_setting('test.primainv') and x->>'status'='expired');
end $$;

-- 6. Dejar de acompañar: solo cuidador/a, sobre su propio vínculo, una vez; la persona cuidada no.
do $$ declare c uuid:=current_setting('test.c')::uuid; r jsonb; op uuid:=gen_random_uuid(); begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000020');
 r:=public.care_member_leave(c,jsonb_build_object('kind','member_leave','operationId',gen_random_uuid()));
 assert r->>'status'='409' and r->>'code'='patient_cannot_leave',r::text;
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000024');
 assert public.care_instruction_access(c),'La tía aceptó y entra';
 r:=public.care_member_leave(c,jsonb_build_object('kind','member_leave','operationId',op));
 assert r->>'status'='200',r::text;
 assert not public.care_instruction_access(c),'Mismo JWT pierde acceso al instante';
 r:=public.care_member_leave(c,jsonb_build_object('kind','member_leave','operationId',op));
 assert r->>'status'='404','Sin vínculo ya no hay nada que hacer: '||r::text;
 assert public.care_member_invite(c,pg_temp.minv('mi-w@example.invalid'),pg_temp.hash(400))->>'status'='404','Tras la baja no invita';
end $$;
reset role;
do $$ begin
 assert (select count(*) from public.care_memberships where user_id='98000000-0000-4000-8000-000000000024' and revoked_by='98000000-0000-4000-8000-000000000024')=1,'Baja propia registrada con su autor';
 assert (select count(*) from public.care_access_audit where actor_id='98000000-0000-4000-8000-000000000024' and action='member_leave')=1;
 update public.hospitals set active=false where id='98000000-0000-4000-8000-000000000002';
end $$;
set local role authenticated;

-- 7. Hospital inactivo y nombre propio.
do $$ declare c2 uuid:=current_setting('test.c2')::uuid; r jsonb; begin
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000023');
 assert public.care_member_invite(c2,pg_temp.minv('mi-v@example.invalid'),pg_temp.hash(500))->>'status'='404','Hospital inactivo';
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000021');
 r:=public.care_profile_update('  Camila Renombrada  ');
 assert r->>'status'='200',r::text;
 assert (public.care_session_read()->'profile'->>'name')='Camila Renombrada';
 assert public.care_profile_update('x')->>'code'='invalid';
 perform pg_temp.as_user('98000000-0000-4000-8000-000000000099');
 assert public.care_profile_update('Sin Perfil')->>'status'='404','Cuenta sin perfil de cuidado';
end $$;
rollback;
