-- CU-10 (feedback de la CEO, 26/10/2026): un integrante activo del círculo invita a otro familiar
-- como cuidador/a sin pasar por administración; un cuidador/a puede dejar de acompañar por su cuenta;
-- cada cuenta corrige su nombre visible. Reutiliza invitaciones, vínculos, aceptación y auditoría de
-- CU-01 sin cambiar sus contratos: rol, autorización y referencia los fija el servidor, el mail nunca
-- se devuelve completo y administración conserva visibilidad y revocación. Aditiva.
begin;
alter table public.care_invitations add column invited_by_membership uuid references public.care_memberships(id);
create index care_invite_member_pending on public.care_invitations(circle_id,created_at) where invited_by_membership is not null;
create index care_invite_member_actor on public.care_invitations(created_by,created_at) where invited_by_membership is not null;
alter table public.care_access_operations drop constraint care_access_operations_kind_check;
alter table public.care_access_operations add constraint care_access_operations_kind_check
 check(kind in ('invite','revoke_invitation','revoke_membership','create_reset','revoke_reset','member_invite','member_revoke_invitation','member_leave'));

-- Mismo enmascarado que maskCareEmail (lib/care/invitations.ts).
create function public.care_mask_email(p_email text) returns text language sql immutable set search_path='' as $$
 select left(split_part(p_email,'@',1),1)||'•••@'||left(split_part(p_email,'@',2),1)||'•••.'||regexp_replace(p_email,'^.*\.','');
$$;

create function public.care_member_invite(p_circle uuid,p_command jsonb,p_token_hash text) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); d jsonb:=coalesce(p_command,'null'::jsonb); op uuid; rh text; prior public.care_access_operations;
 m public.care_memberships; i public.care_invitations; em text; nm text; rel text; result jsonb;
begin
 if uid is null or not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if jsonb_typeof(d)<>'object' or d->>'kind' is distinct from 'member_invite' or (d-array['kind','operationId','email','name','relationship'])<>'{}'::jsonb
  or coalesce(d->>'operationId','') !~ '^[0-9a-fA-F-]{36}$' or coalesce(p_token_hash,'') !~ '^[a-f0-9]{64}$' then return '{"status":400,"code":"invalid"}'; end if;
 op:=(d->>'operationId')::uuid; em:=d->>'email'; nm:=btrim(coalesce(d->>'name','')); rel:=btrim(coalesce(d->>'relationship',''));
 if em is null or em<>lower(btrim(em)) or char_length(em)>320 or em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  or char_length(nm) not between 2 and 120 or char_length(rel) not between 2 and 120 then return '{"status":400,"code":"invalid"}'; end if;
 rh:=encode(extensions.digest(p_circle::text||d::text,'sha256'),'hex');
 -- Orden: operación → cuenta (límite diario) → círculo → hospital → invitaciones. Igual que CU-01: círculo antes que invitación.
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,0));
 select * into prior from public.care_access_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.result||'{"replayed":true}';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('care-member-invite:'||uid::text,0));
 perform 1 from public.care_circles where id=p_circle for update;
 perform 1 from public.hospitals h join public.care_circles c on c.hospital_id=h.id where c.id=p_circle and h.active for share of h;
 if not found then return '{"status":404,"code":"unavailable"}'; end if;
 select * into m from public.care_memberships where circle_id=p_circle and user_id=uid and revoked_at is null;
 if m.id is null or not public.care_account_enabled(uid) then return '{"status":404,"code":"unavailable"}'; end if;
 update public.care_invitations set status='expired' where circle_id=p_circle and status='pending' and expires_at<=now();
 if exists(select 1 from public.care_invitations where circle_id=p_circle and status='pending' and email=em) then return '{"status":409,"code":"pending_invitation"}'; end if;
 if exists(select 1 from public.care_memberships mm join auth.users u on u.id=mm.user_id where mm.circle_id=p_circle and mm.revoked_at is null and lower(btrim(u.email))=em)
  then return '{"status":409,"code":"active_membership"}'; end if;
 if (select count(*) from public.care_invitations where circle_id=p_circle and status='pending' and invited_by_membership is not null)>=10
  then return '{"status":429,"code":"circle_limit"}'; end if;
 if (select count(*) from public.care_invitations where created_by=uid and invited_by_membership is not null and created_at>now()-interval '1 day')>=20
  then return '{"status":429,"code":"account_limit"}'; end if;
 insert into public.care_invitations(circle_id,email,name,role,relationship,authorized_by,authorization_reference,identity_verified,created_by,token_hash,invited_by_membership)
  values(p_circle,em,nm,'caregiver',rel,case when m.role='patient' then 'patient' else 'representative' end,
   'Invitación desde el círculo por la membresía '||m.id||' ('||case when m.role='patient' then 'paciente' else 'cuidador/a' end||') el '||to_char(now() at time zone 'UTC','YYYY-MM-DD'),
   false,uid,p_token_hash,m.id) returning * into i;
 insert into public.care_access_audit(actor_id,action,circle_id,invitation_id) values(uid,'member_invite',p_circle,i.id);
 result:=jsonb_build_object('status',200,'id',i.id,'circleId',p_circle,'kind','member_invite','expiresAt',i.expires_at,'replayed',false);
 insert into public.care_access_operations(actor_id,operation_id,kind,request_hash,result) values(uid,op,'member_invite',rh,result);
 return result;
end $$;

create function public.care_member_invitations(p_circle uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 return jsonb_build_object('status',200,'items',coalesce((select jsonb_agg(jsonb_build_object(
  'id',i.id,'name',i.name,'maskedEmail',public.care_mask_email(i.email),
  'status',case when i.status='pending' and i.expires_at<=now() then 'expired' else i.status end,
  'createdAt',i.created_at,'expiresAt',i.expires_at,
  'createdByName',coalesce((select p.name from public.care_profiles p where p.user_id=i.created_by),'Integrante'),
  'self',i.created_by=auth.uid()) order by i.created_at desc,i.id)
  from (select * from public.care_invitations where circle_id=p_circle and invited_by_membership is not null order by created_at desc,id limit 50) i),'[]'::jsonb));
end $$;

create function public.care_member_invitation_revoke(p_circle uuid,p_command jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); d jsonb:=coalesce(p_command,'null'::jsonb); op uuid; rh text; prior public.care_access_operations;
 m public.care_memberships; i public.care_invitations; result jsonb;
begin
 if uid is null or not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if jsonb_typeof(d)<>'object' or d->>'kind' is distinct from 'member_revoke_invitation' or (d-array['kind','operationId','invitationId'])<>'{}'::jsonb
  or coalesce(d->>'operationId','') !~ '^[0-9a-fA-F-]{36}$' or coalesce(d->>'invitationId','') !~ '^[0-9a-fA-F-]{36}$' then return '{"status":400,"code":"invalid"}'; end if;
 op:=(d->>'operationId')::uuid; rh:=encode(extensions.digest(p_circle::text||d::text,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,0));
 select * into prior from public.care_access_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.result||'{"replayed":true}';
 end if;
 perform 1 from public.care_circles where id=p_circle for update;
 perform 1 from public.hospitals h join public.care_circles c on c.hospital_id=h.id where c.id=p_circle and h.active for share of h;
 if not found then return '{"status":404,"code":"unavailable"}'; end if;
 select * into m from public.care_memberships where circle_id=p_circle and user_id=uid and revoked_at is null;
 if m.id is null or not public.care_account_enabled(uid) then return '{"status":404,"code":"unavailable"}'; end if;
 select * into i from public.care_invitations where id=(d->>'invitationId')::uuid and circle_id=p_circle for update;
 -- Las invitaciones de administración no son del círculo: para un integrante no existen.
 if i.id is null or i.invited_by_membership is null then return '{"status":404,"code":"unavailable"}'; end if;
 if i.created_by<>uid and m.role<>'patient' then return '{"status":409,"code":"not_inviter"}'; end if;
 if i.status='accepted' then return '{"status":409,"code":"already_accepted"}'; end if;
 if i.status='pending' then
  update public.care_invitations set status='revoked',revoked_at=now(),revoked_by=uid where id=i.id;
  insert into public.care_access_audit(actor_id,action,circle_id,invitation_id) values(uid,'member_revoke_invitation',p_circle,i.id);
 end if;
 result:=jsonb_build_object('status',200,'id',i.id,'circleId',p_circle,'kind','member_revoke_invitation','replayed',false);
 insert into public.care_access_operations(actor_id,operation_id,kind,request_hash,result) values(uid,op,'member_revoke_invitation',rh,result);
 return result;
end $$;

-- «Dejar de acompañar»: solo el propio vínculo de cuidador/a. Los disparadores existentes de pérdida
-- de vínculo (avisos CU-06, coordinación CU-08) actúan igual que con una revocación administrativa.
create function public.care_member_leave(p_circle uuid,p_command jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); d jsonb:=coalesce(p_command,'null'::jsonb); op uuid; rh text; prior public.care_access_operations;
 m public.care_memberships; result jsonb;
begin
 if uid is null or not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if jsonb_typeof(d)<>'object' or d->>'kind' is distinct from 'member_leave' or (d-array['kind','operationId'])<>'{}'::jsonb
  or coalesce(d->>'operationId','') !~ '^[0-9a-fA-F-]{36}$' then return '{"status":400,"code":"invalid"}'; end if;
 op:=(d->>'operationId')::uuid; rh:=encode(extensions.digest(p_circle::text||d::text,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,0));
 select * into prior from public.care_access_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.result||'{"replayed":true}';
 end if;
 perform 1 from public.care_circles where id=p_circle for update;
 select * into m from public.care_memberships where circle_id=p_circle and user_id=uid and revoked_at is null for update;
 if m.id is null or not public.care_account_enabled(uid) then return '{"status":404,"code":"unavailable"}'; end if;
 if m.role='patient' then return '{"status":409,"code":"patient_cannot_leave"}'; end if;
 update public.care_memberships set revoked_at=now(),revoked_by=uid where id=m.id;
 insert into public.care_access_audit(actor_id,action,circle_id,membership_id) values(uid,'member_leave',p_circle,m.id);
 result:=jsonb_build_object('status',200,'id',m.id,'circleId',p_circle,'kind','member_leave','replayed',false);
 insert into public.care_access_operations(actor_id,operation_id,kind,request_hash,result) values(uid,op,'member_leave',rh,result);
 return result;
end $$;

-- Nombre visible propio (lo ven los integrantes de sus círculos). No toca Auth ni otros perfiles.
create function public.care_profile_update(p_name text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); n text:=btrim(coalesce(p_name,''));
begin
 if uid is null or not public.care_account_enabled(uid) then return '{"status":404,"code":"unavailable"}'; end if;
 if char_length(n) not between 2 and 120 then return '{"status":400,"code":"invalid"}'; end if;
 update public.care_profiles set name=n,updated_at=now() where user_id=uid;
 if not found then return '{"status":404,"code":"unavailable"}'; end if;
 return jsonb_build_object('status',200,'name',n);
end $$;

revoke all on function public.care_mask_email(text),public.care_member_invite(uuid,jsonb,text),public.care_member_invitations(uuid),
 public.care_member_invitation_revoke(uuid,jsonb),public.care_member_leave(uuid,jsonb),public.care_profile_update(text) from public,anon,authenticated,service_role;
grant execute on function public.care_member_invite(uuid,jsonb,text),public.care_member_invitations(uuid),
 public.care_member_invitation_revoke(uuid,jsonb),public.care_member_leave(uuid,jsonb),public.care_profile_update(text) to authenticated;
commit;
