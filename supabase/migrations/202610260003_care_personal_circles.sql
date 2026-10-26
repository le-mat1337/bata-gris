-- CU-11 (feedback de la CEO, 26/10/2026): «agregar a una nueva persona si me toca cuidarla». La cuenta de
-- cuidado carga a la persona sin pasar por un hospital: el círculo es «personal» (sin paciente ni hospital),
-- los datos visibles de la persona viven aparte porque care_circles es inmutable, y quien la carga queda como
-- cuidador/a con una invitación ya aceptada (mismo modelo de vínculos de CU-01). Los círculos de hospital no
-- cambian de comportamiento: los accesos pasan a «hospital activo o círculo personal». Aditiva.
begin;
alter table public.care_circles alter column patient_id drop not null, alter column hospital_id drop not null,
 add column kind text not null default 'hospital';
alter table public.care_circles add constraint care_circles_kind_check
 check((kind='hospital' and patient_id is not null and hospital_id is not null) or (kind='personal' and patient_id is null and hospital_id is null));
alter table public.care_circles add constraint care_circles_id_kind_key unique(id,kind);
create index care_circles_personal_creator on public.care_circles(created_by) where kind='personal';

-- Datos de la persona que carga la familia. Los ven y corrigen los integrantes activos de su círculo.
create table public.care_circle_people (
 circle_id uuid primary key,
 kind text not null default 'personal' check(kind='personal'),
 name text not null check(char_length(btrim(name)) between 2 and 120),
 birth_date date check(birth_date>=date '1900-01-01'),
 conditions text[] not null default '{}' check(cardinality(conditions)<=20),
 condition_other text check(condition_other is null or char_length(condition_other) between 1 and 200),
 version integer not null default 1 check(version>=1),
 updated_by uuid not null references auth.users(id),
 updated_at timestamptz not null default clock_timestamp(),
 foreign key(circle_id,kind) references public.care_circles(id,kind)
);
alter table public.care_circle_people enable row level security;
revoke all on public.care_circle_people from public,anon,authenticated,service_role;

alter table public.care_access_operations drop constraint care_access_operations_kind_check;
alter table public.care_access_operations add constraint care_access_operations_kind_check
 check(kind in ('invite','revoke_invitation','revoke_membership','create_reset','revoke_reset','member_invite','member_revoke_invitation','member_leave','personal_create','personal_update'));

create function public.care_circle_personal(p_circle uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.care_circles where id=p_circle and kind='personal');
$$;

-- Campos de la persona normalizados, o null si algo no es válido. Nombre 2–120; nacimiento opcional entre
-- 1900 y hoy; hasta 20 diagnósticos de 1–60 sin repetir; «otro» opcional de hasta 200.
create function public.care_person_input(d jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare nm text; bd date; conds text[]:='{}'; otra text; e jsonb;
begin
 if jsonb_typeof(d->'name') is distinct from 'string' then return null; end if;
 nm:=btrim(d->>'name');
 if char_length(nm) not between 2 and 120 then return null; end if;
 if d ? 'birthDate' and jsonb_typeof(d->'birthDate')<>'null' then
  if jsonb_typeof(d->'birthDate')<>'string' or d->>'birthDate' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return null; end if;
  begin bd:=(d->>'birthDate')::date; exception when others then return null; end;
  if bd<date '1900-01-01' or bd>current_date then return null; end if;
 end if;
 if jsonb_typeof(d->'conditions') is distinct from 'array' or jsonb_array_length(d->'conditions')>20 then return null; end if;
 for e in select value from jsonb_array_elements(d->'conditions') loop
  if jsonb_typeof(e)<>'string' or char_length(btrim(e#>>'{}')) not between 1 and 60
   or lower(btrim(e#>>'{}'))=any(select lower(x) from unnest(conds) x) then return null; end if;
  conds:=conds||btrim(e#>>'{}');
 end loop;
 if d ? 'conditionOther' and jsonb_typeof(d->'conditionOther')<>'null' then
  if jsonb_typeof(d->'conditionOther')<>'string' or char_length(d->>'conditionOther')>200 then return null; end if;
  otra:=nullif(btrim(d->>'conditionOther'),'');
 end if;
 return jsonb_build_object('name',nm,'birthDate',bd,'conditions',to_jsonb(conds),'conditionOther',otra);
end $$;

create function public.care_personal_create(p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); d jsonb:=coalesce(p_command,'null'::jsonb); f jsonb; op uuid; rh text; prior public.care_access_operations;
 rel text; em text; who text; c uuid; i uuid; m uuid; result jsonb;
begin
 if uid is null or not public.care_account_enabled(uid) or not exists(select 1 from public.care_profiles where user_id=uid) then return '{"status":404,"code":"unavailable"}'; end if;
 if jsonb_typeof(d)<>'object' or d->>'kind' is distinct from 'personal_create'
  or (d-array['kind','operationId','name','relationship','birthDate','conditions','conditionOther'])<>'{}'::jsonb
  or coalesce(d->>'operationId','') !~ '^[0-9a-fA-F-]{36}$' or jsonb_typeof(d->'relationship') is distinct from 'string' then return '{"status":400,"code":"invalid"}'; end if;
 f:=public.care_person_input(d); rel:=btrim(d->>'relationship');
 if f is null or char_length(rel) not between 2 and 120 then return '{"status":400,"code":"invalid"}'; end if;
 op:=(d->>'operationId')::uuid; rh:=encode(extensions.digest(d::text,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,0));
 select * into prior from public.care_access_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.result||'{"replayed":true}';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('care-personal-create:'||uid::text,0));
 if (select count(*) from public.care_circles where kind='personal' and created_by=uid)>=10 then return '{"status":429,"code":"personal_limit"}'; end if;
 select lower(btrim(u.email)),cp.name into em,who from auth.users u join public.care_profiles cp on cp.user_id=u.id where u.id=uid for share of u;
 if em is null or char_length(em)>320 or em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then return '{"status":409,"code":"no_email"}'; end if;
 insert into public.care_circles(kind,created_by) values('personal',uid) returning id into c;
 insert into public.care_circle_people(circle_id,name,birth_date,conditions,condition_other,updated_by)
  values(c,f->>'name',(f->>'birthDate')::date,array(select jsonb_array_elements_text(f->'conditions')),f->>'conditionOther',uid);
 insert into public.care_invitations(circle_id,email,name,role,relationship,authorized_by,authorization_reference,identity_verified,created_by,token_hash,status,accepted_by,accepted_at)
  values(c,em,who,'caregiver',rel,'representative','Persona cargada desde el cuidado por la cuenta '||uid||' el '||to_char(now() at time zone 'UTC','YYYY-MM-DD'),
   false,uid,encode(extensions.gen_random_bytes(32),'hex'),'accepted',uid,now()) returning id into i;
 insert into public.care_memberships(circle_id,user_id,role,invitation_id) values(c,uid,'caregiver',i) returning id into m;
 insert into public.care_access_audit(actor_id,action,circle_id,invitation_id,membership_id) values(uid,'personal_create',c,i,m);
 result:=jsonb_build_object('status',200,'circleId',c,'kind','personal_create','replayed',false);
 insert into public.care_access_operations(actor_id,operation_id,kind,request_hash,result) values(uid,op,'personal_create',rh,result);
 return result;
end $$;

-- Corregir los datos de la persona: cualquier integrante activo, con versión esperada.
create function public.care_personal_update(p_circle uuid,p_command jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); d jsonb:=coalesce(p_command,'null'::jsonb); f jsonb; op uuid; rh text; prior public.care_access_operations;
 pp public.care_circle_people; ev integer; result jsonb;
begin
 if uid is null or not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if jsonb_typeof(d)<>'object' or d->>'kind' is distinct from 'personal_update'
  or (d-array['kind','operationId','expectedVersion','name','birthDate','conditions','conditionOther'])<>'{}'::jsonb
  or coalesce(d->>'operationId','') !~ '^[0-9a-fA-F-]{36}$' or jsonb_typeof(d->'expectedVersion') is distinct from 'number'
  or coalesce(d->>'expectedVersion','') !~ '^[1-9][0-9]{0,8}$' then return '{"status":400,"code":"invalid"}'; end if;
 f:=public.care_person_input(d);
 if f is null then return '{"status":400,"code":"invalid"}'; end if;
 op:=(d->>'operationId')::uuid; ev:=(d->>'expectedVersion')::integer; rh:=encode(extensions.digest(p_circle::text||d::text,'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,0));
 select * into prior from public.care_access_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.result||'{"replayed":true}';
 end if;
 perform 1 from public.care_circles where id=p_circle for update;
 if not public.care_instruction_access(p_circle) then return '{"status":404,"code":"unavailable"}'; end if;
 if not public.care_circle_personal(p_circle) then return '{"status":409,"code":"hospital_circle"}'; end if;
 select * into pp from public.care_circle_people where circle_id=p_circle for update;
 if pp.version<>ev then return jsonb_build_object('status',409,'code','version_conflict','version',pp.version); end if;
 update public.care_circle_people set name=f->>'name',birth_date=(f->>'birthDate')::date,conditions=array(select jsonb_array_elements_text(f->'conditions')),
  condition_other=f->>'conditionOther',version=version+1,updated_by=uid,updated_at=clock_timestamp() where circle_id=p_circle;
 insert into public.care_access_audit(actor_id,action,circle_id) values(uid,'personal_update',p_circle);
 result:=jsonb_build_object('status',200,'circleId',p_circle,'kind','personal_update','version',pp.version+1,'replayed',false);
 insert into public.care_access_operations(actor_id,operation_id,kind,request_hash,result) values(uid,op,'personal_update',rh,result);
 return result;
end $$;

-- Sesión: los círculos personales llegan sin paciente ni hospital, con los datos de la persona.
CREATE OR REPLACE FUNCTION public.care_session_read()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('profile',
  (select jsonb_build_object('userId',p.user_id,'name',p.name) from public.care_profiles p where p.user_id=auth.uid() and public.care_account_enabled(auth.uid())),
  'patients',coalesce((select jsonb_agg(jsonb_build_object('circleId',c.id,'patientId',p.id,'name',coalesce(p.full_name,pp.name),
   'birthDate',coalesce(p.birth_date,pp.birth_date),'hospitalId',h.id,'hospitalName',h.name,'role',m.role,'kind',c.kind,
   'person',case when c.kind='personal' then jsonb_build_object('conditions',to_jsonb(pp.conditions),'conditionOther',pp.condition_other,'version',pp.version) end)
   order by c.created_at,c.id)
  from public.care_memberships m join public.care_profiles cp on cp.user_id=m.user_id
  join public.care_circles c on c.id=m.circle_id
  left join public.patients p on p.id=c.patient_id and p.hospital_id=c.hospital_id
  left join public.hospitals h on h.id=c.hospital_id
  left join public.care_circle_people pp on pp.circle_id=c.id
  where m.user_id=auth.uid() and public.care_account_enabled(auth.uid()) and m.revoked_at is null
   and ((c.kind='hospital' and p.id is not null and h.active) or (c.kind='personal' and pp.circle_id is not null))),'[]'::jsonb));
$function$;

-- Accesos: «hospital activo» pasa a «hospital activo o círculo personal». El resto de cada función no cambia.
CREATE OR REPLACE FUNCTION public.care_has_access(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select public.care_account_enabled(p_user) and exists(
  select 1 from public.care_memberships m join public.care_circles c on c.id=m.circle_id
  left join public.hospitals h on h.id=c.hospital_id where m.user_id=p_user and m.revoked_at is null and (c.kind='personal' or h.active));
$function$;

CREATE OR REPLACE FUNCTION public.care_instruction_access(p_circle uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select public.care_account_enabled(auth.uid()) and exists(
  select 1 from public.care_memberships m join public.care_profiles cp on cp.user_id=m.user_id
  join public.care_circles c on c.id=m.circle_id left join public.hospitals h on h.id=c.hospital_id
  where m.circle_id=p_circle and m.user_id=auth.uid() and m.revoked_at is null and (c.kind='personal' or h.active));
$function$;

CREATE OR REPLACE FUNCTION public.care_assist_member(p_actor uuid, p_circle uuid, p_membership uuid DEFAULT NULL::uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select public.care_account_enabled(p_actor) and exists(
  select 1 from public.care_memberships m join public.care_profiles cp on cp.user_id=m.user_id
  join public.care_circles c on c.id=m.circle_id left join public.hospitals h on h.id=c.hospital_id
  where m.circle_id=p_circle and m.user_id=p_actor and m.revoked_at is null and (c.kind='personal' or h.active)
   and (p_membership is null or m.id=p_membership));
$function$;

CREATE OR REPLACE FUNCTION public.care_coordination_member(p_circle uuid, p_member uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.care_memberships m join public.care_circles c on c.id=m.circle_id left join public.hospitals h on h.id=c.hospital_id
 where m.id=p_member and m.circle_id=p_circle and m.revoked_at is null and (c.kind='personal' or h.active) and public.care_account_enabled(m.user_id));
$function$;

CREATE OR REPLACE FUNCTION public.care_invitation_info(p_hash text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('email',i.email,'status',i.status)
 from public.care_invitations i join public.care_circles c on c.id=i.circle_id left join public.hospitals h on h.id=c.hospital_id
 where i.token_hash=p_hash and (c.kind='personal' or h.active) and ((i.status='pending' and i.expires_at>now()) or
 (i.status='accepted' and exists(select 1 from public.care_memberships m where m.invitation_id=i.id and m.revoked_at is null)));
$function$;

CREATE OR REPLACE FUNCTION public.care_accept(p_hash text, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i public.care_invitations; cid uuid; mid uuid; em text;
begin
 select circle_id into cid from public.care_invitations where token_hash=p_hash;
 if cid is null then return '{"status":404,"code":"unavailable"}'; end if;
 -- Same lock order as revocation: circle first, then invitation.
 perform 1 from public.care_circles where id=cid for update;
 select * into i from public.care_invitations where token_hash=p_hash for update;
 perform 1 from public.hospitals h join public.care_circles c on c.hospital_id=h.id where c.id=cid and h.active for share of h;
 if not (found or public.care_circle_personal(cid)) or not public.care_account_enabled(p_user) then return '{"status":404,"code":"unavailable"}'; end if;
 select lower(btrim(email)) into em from auth.users where id=p_user;
 if em is distinct from i.email then return '{"status":409,"code":"wrong_account"}'; end if;
 if i.status='accepted' then
  select id into mid from public.care_memberships where invitation_id=i.id and user_id=p_user and revoked_at is null;
  if mid is null then return '{"status":404,"code":"unavailable"}'; end if;
  return jsonb_build_object('status',200,'circleId',cid,'membershipId',mid);
 end if;
 if i.status<>'pending' or i.expires_at<=now() then return '{"status":404,"code":"unavailable"}'; end if;
 if exists(select 1 from public.care_memberships where circle_id=cid and revoked_at is null and (user_id=p_user or (role='patient' and i.role='patient')))
   then return '{"status":409,"code":"active_membership"}'; end if;
 insert into public.care_profiles(user_id,name) values(p_user,i.name) on conflict(user_id) do nothing;
 insert into public.care_memberships(circle_id,user_id,role,invitation_id) values(cid,p_user,i.role,i.id) returning id into mid;
 update public.care_invitations set status='accepted',accepted_by=p_user,accepted_at=now() where id=i.id;
 insert into public.care_access_audit(actor_id,action,circle_id,invitation_id,membership_id) values(p_user,'accept',cid,i.id,mid);
 return jsonb_build_object('status',200,'circleId',cid,'membershipId',mid);
end $function$;

CREATE OR REPLACE FUNCTION public.care_member_invite(p_circle uuid, p_command jsonb, p_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 if not (found or public.care_circle_personal(p_circle)) then return '{"status":404,"code":"unavailable"}'; end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.care_member_invitation_revoke(p_circle uuid, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 if not (found or public.care_circle_personal(p_circle)) then return '{"status":404,"code":"unavailable"}'; end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.care_summary_command(p_circle uuid, p_command jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); op uuid; rid uuid; act text:=p_command->>'action'; rh text; prior public.care_summary_operations;
 doc jsonb; preview public.care_summary_previews; summary public.care_summaries; a public.care_summary_authorizations; pub public.care_summary_publications;
 r jsonb; ver int:=1; nm text; selected jsonb; previous uuid; replaces uuid;
begin
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 -- CU-11: una persona cargada por la familia no tiene hospital ni médico a quien publicarle el resumen.
 if public.care_circle_personal(p_circle) then return '{"status":409,"code":"personal_circle"}'; end if;
 if not public.care_instruction_valid('summary_command',p_command) then return '{"status":400,"code":"invalid"}'; end if;
 perform public.care_summary_lock(p_circle);
 if not public.care_instruction_access(p_circle) then return '{"status":404}'; end if;
 op:=(p_command->>'operationId')::uuid; rid:=(p_command->>'id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||op::text,4));
 rh:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 select * into prior from public.care_summary_operations where actor_id=uid and operation_id=op;
 if found then
  if prior.circle_id<>p_circle or prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.receipt||'{"replayed":true}'::jsonb;
 end if;
 select name into nm from public.care_profiles where user_id=uid;
 if act='preview' then
  if exists(select 1 from public.care_summary_previews where id=rid) then return '{"status":409,"code":"version_conflict"}'; end if;
  doc:=public.care_summary_compose(p_circle,p_command->'period',clock_timestamp());
  insert into public.care_summary_previews(id,circle_id,document,created_by) values(rid,p_circle,doc,uid);
 elsif act='save' then
  if exists(select 1 from public.care_summaries where id=rid) then return '{"status":409,"code":"version_conflict"}'; end if;
  select * into preview from public.care_summary_previews where id=(p_command->>'previewId')::uuid and circle_id=p_circle;
  if not found then return '{"status":404}'; end if;
  if preview.created_at<clock_timestamp()-interval '24 hours' then return '{"status":409,"code":"preview_expired"}'; end if;
  doc:=preview.document; selected:=p_command->'selected'; previous:=(p_command->>'previousId')::uuid;
  if (select count(distinct value) from jsonb_array_elements_text(selected))<>jsonb_array_length(selected) or exists(
   select 1 from jsonb_array_elements_text(selected) sel where not exists(select 1 from jsonb_array_elements(doc->'news') n where n->>'id'=sel.value)) then return '{"status":400,"code":"invalid_selection"}'; end if;
  if previous is not null and not exists(select 1 from public.care_summaries where id=previous and circle_id=p_circle and document->'period'=doc->'period') then return '{"status":409,"code":"previous_period"}'; end if;
  doc:=jsonb_set(doc,'{news}',coalesce((select jsonb_agg(n order by ord) from jsonb_array_elements(doc->'news') with ordinality t(n,ord) where selected @> jsonb_build_array(n->>'id')),'[]'));
  doc:=jsonb_set(doc,'{selection}',jsonb_build_object('eligible',(doc->'selection'->>'eligible')::int,'included',jsonb_array_length(selected),'excluded',(doc->'selection'->>'eligible')::int-jsonb_array_length(selected)));
  doc:=jsonb_set(doc,'{preparedBy}',jsonb_build_object('id',uid,'name',nm,'at',clock_timestamp()));
  select coalesce(max(version),0)+1 into ver from public.care_summaries where circle_id=p_circle;
  insert into public.care_summaries(id,circle_id,version,previous_id,document,created_by) values(rid,p_circle,ver,previous,doc,uid);
 elsif act='publish' then
  select * into summary from public.care_summaries where id=(p_command->>'summaryId')::uuid and circle_id=p_circle;
  if not found then return '{"status":404}'; end if;
  select * into a from public.care_summary_authorizations where id=(p_command->>'authorizationId')::uuid and circle_id=p_circle;
  if not found then return '{"status":404}'; end if;
  perform 1 from auth.users where id=a.doctor_id for share;
  perform 1 from public.staff_profiles where user_id=a.doctor_id for share;
  perform 1 from public.doctors where id=a.doctor_id for share;
  if not public.care_summary_doctor(a.doctor_id,p_circle) or exists(select 1 from public.care_summary_revocations where authorization_id=a.id) then return '{"status":404}'; end if;
  if exists(select 1 from public.care_summary_publications where id=rid or (summary_id=summary.id and authorization_id=a.id)) then return '{"status":409,"code":"already_published"}'; end if;
  replaces:=(p_command->>'replacesId')::uuid;
  if replaces is not null then
   select * into pub from public.care_summary_publications where id=replaces and circle_id=p_circle;
   if not found or pub.authorization_id<>a.id or pub.summary_id=summary.id or exists(select 1 from public.care_summary_withdrawals where publication_id=replaces) or exists(select 1 from public.care_summary_publications where replaces_id=replaces) then return '{"status":409,"code":"version_conflict"}'; end if;
  end if;
  insert into public.care_summary_publications(id,circle_id,summary_id,authorization_id,actor_id,name,replaces_id) values(rid,p_circle,summary.id,a.id,uid,nm,replaces);
 elsif act='withdraw' then
  if not exists(select 1 from public.care_summary_publications where id=rid and circle_id=p_circle) then return '{"status":404}'; end if;
  if exists(select 1 from public.care_summary_withdrawals where publication_id=rid) then return '{"status":409,"code":"version_conflict"}'; end if;
  if btrim(p_command->>'reason')='' then return '{"status":400,"code":"invalid"}'; end if;
  insert into public.care_summary_withdrawals(publication_id,circle_id,actor_id,reason) values(rid,p_circle,uid,p_command->>'reason'); ver:=2;
 end if;
 r:=jsonb_build_object('status',200,'id',rid,'version',ver,'replayed',false);
 insert into public.care_summary_operations values(uid,op,p_circle,rh,act,r,clock_timestamp());
 return r;
exception when invalid_datetime_format or datetime_field_overflow or invalid_parameter_value then return '{"status":400,"code":"period_invalid"}';
 when program_limit_exceeded then return '{"status":413,"code":"volume_limit"}';
end $function$;

revoke all on function public.care_circle_personal(uuid),public.care_person_input(jsonb),public.care_personal_create(jsonb),
 public.care_personal_update(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.care_personal_create(jsonb),public.care_personal_update(uuid,jsonb) to authenticated;
commit;
