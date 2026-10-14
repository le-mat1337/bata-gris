-- CU-01 only. Additive; does not change medical, scheduling or Storage policies.
begin;

create table public.care_profiles (
 user_id uuid primary key references auth.users(id),
 name text not null check(char_length(btrim(name)) between 2 and 120),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.patients add constraint care_patient_hospital_key unique(id,hospital_id);
create table public.care_circles (
 id uuid primary key default gen_random_uuid(), patient_id uuid not null unique,
 hospital_id uuid not null references public.hospitals(id),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 foreign key(patient_id,hospital_id) references public.patients(id,hospital_id)
);
create table public.care_invitations (
 id uuid primary key default gen_random_uuid(), circle_id uuid not null references public.care_circles(id),
 email text not null check(email=lower(btrim(email)) and char_length(email)<=320 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 name text not null check(char_length(btrim(name)) between 2 and 120),
 role text not null check(role in ('patient','caregiver')),
 relationship text, authorized_by text, authorization_reference text, identity_verified boolean not null default false,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz not null default now()+interval '14 days',
 status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
 accepted_by uuid references auth.users(id), accepted_at timestamptz, revoked_by uuid references auth.users(id), revoked_at timestamptz,
 check((role='patient' and identity_verified and relationship is null and authorized_by is null and authorization_reference is null)
   or (role='caregiver' and not identity_verified and char_length(btrim(relationship)) between 2 and 120
       and authorized_by in ('patient','representative') and char_length(btrim(authorization_reference)) between 10 and 500
       and relationship is not null and authorized_by is not null and authorization_reference is not null))
);
create unique index care_invite_pending_email on public.care_invitations(circle_id,email) where status='pending';
create unique index care_invite_pending_patient on public.care_invitations(circle_id) where status='pending' and role='patient';
create table public.care_memberships (
 id uuid primary key default gen_random_uuid(), circle_id uuid not null references public.care_circles(id),
 user_id uuid not null references public.care_profiles(user_id), role text not null check(role in ('patient','caregiver')),
 invitation_id uuid not null unique references public.care_invitations(id), created_at timestamptz not null default now(),
 revoked_at timestamptz, revoked_by uuid references auth.users(id)
);
create unique index care_member_active_user on public.care_memberships(circle_id,user_id) where revoked_at is null;
create unique index care_member_active_patient on public.care_memberships(circle_id) where revoked_at is null and role='patient';
create index care_member_user on public.care_memberships(user_id,circle_id);
create table public.care_password_resets (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.care_profiles(user_id),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '3 days',
 status text not null default 'pending' check(status in ('pending','processing','used','revoked','failed')),
 processing_at timestamptz, finished_at timestamptz, revoked_by uuid references auth.users(id)
);
create unique index care_reset_open on public.care_password_resets(user_id) where status in ('pending','processing');
create table public.care_access_operations (
 actor_id uuid not null references auth.users(id), operation_id uuid not null,
 kind text not null check(kind in ('invite','revoke_invitation','revoke_membership','create_reset','revoke_reset')),
 request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'), result jsonb not null,
 created_at timestamptz not null default now(), primary key(actor_id,operation_id)
);
create table public.care_access_audit (
 id bigint generated always as identity primary key, actor_id uuid not null references auth.users(id),
 created_at timestamptz not null default now(), action text not null,
 circle_id uuid references public.care_circles(id), invitation_id uuid references public.care_invitations(id),
 membership_id uuid references public.care_memberships(id), reset_id uuid references public.care_password_resets(id)
);

alter table public.care_profiles enable row level security;
alter table public.care_circles enable row level security;
alter table public.care_invitations enable row level security;
alter table public.care_memberships enable row level security;
alter table public.care_password_resets enable row level security;
alter table public.care_access_operations enable row level security;
alter table public.care_access_audit enable row level security;
revoke all on public.care_profiles,public.care_circles,public.care_invitations,public.care_memberships,
 public.care_password_resets,public.care_access_operations,public.care_access_audit from public,anon,authenticated;
grant select on public.care_profiles to authenticated;
create policy care_own_profile on public.care_profiles for select to authenticated using(user_id=auth.uid());
grant all on public.care_profiles,public.care_circles,public.care_invitations,public.care_memberships,
 public.care_password_resets,public.care_access_operations,public.care_access_audit to service_role;
revoke all on sequence public.care_access_audit_id_seq from public,anon,authenticated;
grant usage,select on sequence public.care_access_audit_id_seq to service_role;

create function public.care_immutable() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='care_circles' and new is distinct from old then raise exception 'Immutable care circle' using errcode='23514'; end if;
 if tg_table_name='care_memberships' then
  if (to_jsonb(new)-'revoked_at'-'revoked_by') is distinct from (to_jsonb(old)-'revoked_at'-'revoked_by')
     or (old.revoked_at is not null and new is distinct from old) then raise exception 'Immutable membership' using errcode='23514'; end if;
 end if;
 return new;
end $$;
create trigger care_circle_immutable before update on public.care_circles for each row execute function public.care_immutable();
create trigger care_membership_immutable before update on public.care_memberships for each row execute function public.care_immutable();

create function public.care_account_enabled(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users where id=p_user and deleted_at is null and (banned_until is null or banned_until<=now()));
$$;
create function public.care_has_access(p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.care_account_enabled(p_user) and exists(
  select 1 from public.care_memberships m join public.care_circles c on c.id=m.circle_id
  join public.hospitals h on h.id=c.hospital_id where m.user_id=p_user and m.revoked_at is null and h.active);
$$;
create function public.care_session_read() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('profile',
  (select jsonb_build_object('userId',p.user_id,'name',p.name) from public.care_profiles p where p.user_id=auth.uid() and public.care_account_enabled(auth.uid())),
  'patients',coalesce((select jsonb_agg(jsonb_build_object('circleId',c.id,'patientId',p.id,'name',p.full_name,
   'birthDate',p.birth_date,'hospitalId',h.id,'hospitalName',h.name,'role',m.role) order by c.created_at,c.id)
  from public.care_memberships m join public.care_profiles cp on cp.user_id=m.user_id
  join public.care_circles c on c.id=m.circle_id join public.patients p on p.id=c.patient_id and p.hospital_id=c.hospital_id
  join public.hospitals h on h.id=c.hospital_id
  where m.user_id=auth.uid() and public.care_account_enabled(auth.uid()) and m.revoked_at is null and h.active),'[]'::jsonb));
$$;
create function public.care_circle_read(p_circle uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select j from jsonb_array_elements(public.care_session_read()->'patients') j where j->>'circleId'=p_circle::text;
$$;
create function public.care_admin_search(p_hospital uuid,p_query text,p_cursor uuid default null) returns jsonb
 language sql stable security definer set search_path='' as $$
 with page as (
  select p.id,p.hospital_id,p.full_name,p.dni,p.document_type,p.document_country,p.birth_date
  from public.patients p join public.hospitals h on h.id=p.hospital_id and h.active
  where p.hospital_id=p_hospital and char_length(p_query)<=100 and (p_cursor is null or p.id>p_cursor)
   and (p_query='' or strpos(lower(p.full_name),lower(p_query))>0 or strpos(coalesce(p.dni,''),p_query)>0)
  order by p.id limit 21
 ) select jsonb_build_object('patients',coalesce((select jsonb_agg(to_jsonb(t) order by id) from (select * from page order by id limit 20)t),'[]'::jsonb),
 'cursor',case when (select count(*) from page)>20 then (select id from page order by id offset 19 limit 1) end);
$$;

-- Service-only entry point. actor is supplied by the server after requireAdmin,
-- including the existing local bootstrap; it is never an HTTP input field.
create function public.care_admin_command(p_actor uuid,p_command jsonb,p_token_hash text default null) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 k text:=p_command->>'kind'; d jsonb:=case when k='invite' then p_command->'input' else p_command end;
 op uuid:=(d->>'operationId')::uuid; rh text:=encode(extensions.digest(p_command::text,'sha256'),'hex');
 prior public.care_access_operations; c public.care_circles; i public.care_invitations;
 m public.care_memberships; r public.care_password_resets; cid uuid; rid uuid; result jsonb; uid uuid;
begin
 if not public.care_account_enabled(p_actor) then return '{"status":404,"code":"unavailable"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text||op::text,0));
 select * into prior from public.care_access_operations where actor_id=p_actor and operation_id=op;
 if found then
  if prior.request_hash<>rh then return '{"status":409,"code":"operation_conflict"}'; end if;
  return prior.result||'{"replayed":true}';
 end if;
 if k='invite' then
  perform 1 from public.hospitals where id=(d->>'hospitalId')::uuid and active for share;
  if not found or not exists(select 1 from public.patients where id=(d->>'patientId')::uuid and hospital_id=(d->>'hospitalId')::uuid)
   then return '{"status":404,"code":"unavailable"}'; end if;
  insert into public.care_circles(patient_id,hospital_id,created_by) values((d->>'patientId')::uuid,(d->>'hospitalId')::uuid,p_actor)
   on conflict(patient_id) do nothing;
  select * into c from public.care_circles where patient_id=(d->>'patientId')::uuid for update;
  cid:=c.id;
  update public.care_invitations set status='expired' where circle_id=cid and status='pending' and expires_at<=now();
  if exists(select 1 from public.care_invitations where circle_id=cid and status='pending' and (email=d->>'email' or (role='patient' and d->>'role'='patient')))
    then return '{"status":409,"code":"pending_invitation"}'; end if;
  if exists(select 1 from public.care_memberships mm join auth.users u on u.id=mm.user_id
    where mm.circle_id=cid and mm.revoked_at is null and (lower(btrim(u.email))=d->>'email' or (mm.role='patient' and d->>'role'='patient')))
    then return '{"status":409,"code":"active_membership"}'; end if;
  insert into public.care_invitations(circle_id,email,name,role,relationship,authorized_by,authorization_reference,identity_verified,created_by,token_hash)
   values(cid,d->>'email',d->>'name',d->>'role',d->>'relationship',d->>'authorizedBy',d->>'authorizationReference',coalesce((d->>'identityVerified')::boolean,false),p_actor,p_token_hash) returning * into i;
  rid:=i.id;
  insert into public.care_access_audit(actor_id,action,circle_id,invitation_id) values(p_actor,k,cid,rid);
 elsif k in ('revoke_invitation','revoke_membership') then
  if k='revoke_invitation' then select circle_id into cid from public.care_invitations where id=(d->>'invitationId')::uuid;
  else select circle_id into cid from public.care_memberships where id=(d->>'membershipId')::uuid; end if;
  if cid is null then return '{"status":404,"code":"unavailable"}'; end if;
  perform 1 from public.care_circles where id=cid for update;
  if k='revoke_invitation' then
   select * into i from public.care_invitations where id=(d->>'invitationId')::uuid for update;
   if i.status='accepted' then return '{"status":409,"code":"already_accepted"}'; end if;
   rid:=i.id;
   if i.status<>'revoked' then
    update public.care_invitations set status='revoked',revoked_at=now(),revoked_by=p_actor where id=rid;
    insert into public.care_access_audit(actor_id,action,circle_id,invitation_id) values(p_actor,k,cid,rid);
   end if;
  else
   select * into m from public.care_memberships where id=(d->>'membershipId')::uuid for update;
   rid:=m.id;
   if m.revoked_at is null then
    update public.care_memberships set revoked_at=now(),revoked_by=p_actor where id=rid;
    insert into public.care_access_audit(actor_id,action,circle_id,membership_id) values(p_actor,k,cid,rid);
   end if;
  end if;
 elsif k in ('create_reset','revoke_reset') then
  if k='create_reset' then uid:=(d->>'userId')::uuid;
  else select user_id into uid from public.care_password_resets where id=(d->>'resetId')::uuid; end if;
  perform 1 from public.care_profiles where user_id=uid for update;
  if not found then return '{"status":404,"code":"unavailable"}'; end if;
  if k='create_reset' then
   if not public.care_has_access(uid) then return '{"status":404,"code":"unavailable"}'; end if;
   update public.care_password_resets set status='failed',finished_at=now() where user_id=uid and status='pending' and expires_at<=now();
   if exists(select 1 from public.care_password_resets where user_id=uid and status in ('pending','processing')) then return '{"status":409,"code":"pending_reset"}'; end if;
   insert into public.care_password_resets(user_id,token_hash,created_by) values(uid,p_token_hash,p_actor) returning * into r;
   rid:=r.id;
   insert into public.care_access_audit(actor_id,action,reset_id) values(p_actor,k,rid);
  else
   select * into r from public.care_password_resets where id=(d->>'resetId')::uuid for update;
   rid:=r.id;
   if r.status not in ('pending','processing','revoked') then return '{"status":409,"code":"reset_finished"}'; end if;
   if r.status<>'revoked' then
    update public.care_password_resets set status='revoked',finished_at=now(),revoked_by=p_actor where id=rid;
    insert into public.care_access_audit(actor_id,action,reset_id) values(p_actor,k,rid);
   end if;
  end if;
 else return '{"status":400,"code":"invalid"}';
 end if;
 result:=jsonb_build_object('status',200,'id',rid,'circleId',cid,'kind',k,'replayed',false);
 insert into public.care_access_operations(actor_id,operation_id,kind,request_hash,result) values(p_actor,op,k,rh,result);
 return result;
end $$;

create function public.care_invitation_info(p_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('email',i.email,'status',i.status)
 from public.care_invitations i join public.care_circles c on c.id=i.circle_id join public.hospitals h on h.id=c.hospital_id
 where i.token_hash=p_hash and h.active and ((i.status='pending' and i.expires_at>now()) or
 (i.status='accepted' and exists(select 1 from public.care_memberships m where m.invitation_id=i.id and m.revoked_at is null)));
$$;
create function public.care_accept(p_hash text,p_user uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.care_invitations; cid uuid; mid uuid; em text;
begin
 select circle_id into cid from public.care_invitations where token_hash=p_hash;
 if cid is null then return '{"status":404,"code":"unavailable"}'; end if;
 -- Same lock order as revocation: circle first, then invitation.
 perform 1 from public.care_circles where id=cid for update;
 select * into i from public.care_invitations where token_hash=p_hash for update;
 perform 1 from public.hospitals h join public.care_circles c on c.hospital_id=h.id where c.id=cid and h.active for share of h;
 if not found or not public.care_account_enabled(p_user) then return '{"status":404,"code":"unavailable"}'; end if;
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
end $$;

create function public.care_reset_info(p_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',id,'userId',user_id) from public.care_password_resets
 where token_hash=p_hash and status='pending' and expires_at>now() and public.care_has_access(user_id);
$$;
create function public.care_claim_reset(p_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.care_password_resets; uid uuid;
begin
 select user_id into uid from public.care_password_resets where token_hash=p_hash;
 perform 1 from public.care_profiles where user_id=uid for update;
 select * into r from public.care_password_resets where token_hash=p_hash for update;
 if r.id is null or r.status<>'pending' or r.expires_at<=now() or not public.care_has_access(uid) then return null; end if;
 update public.care_password_resets set status='processing',processing_at=now() where id=r.id;
 insert into public.care_access_audit(actor_id,action,reset_id) values(uid,'reset_processing',r.id);
 return jsonb_build_object('id',r.id,'userId',uid);
end $$;
create function public.care_finish_reset(p_id uuid,p_outcome text) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid;
begin
 if p_outcome not in ('used','failed') then raise exception 'Invalid reset outcome'; end if;
 update public.care_password_resets set status=p_outcome,finished_at=now() where id=p_id and status='processing' returning user_id into uid;
 if not found then return false; end if;
 insert into public.care_access_audit(actor_id,action,reset_id) values(uid,'reset_'||p_outcome,p_id);
 return true;
end $$;

revoke all on function public.care_immutable(),public.care_account_enabled(uuid),public.care_has_access(uuid),
 public.care_session_read(),public.care_circle_read(uuid),public.care_admin_search(uuid,text,uuid),
 public.care_admin_command(uuid,jsonb,text),public.care_invitation_info(text),public.care_accept(text,uuid),
 public.care_reset_info(text),public.care_claim_reset(text),public.care_finish_reset(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.care_session_read(),public.care_circle_read(uuid) to authenticated;
grant execute on function public.care_admin_search(uuid,text,uuid),public.care_admin_command(uuid,jsonb,text),
 public.care_invitation_info(text),public.care_accept(text,uuid),public.care_reset_info(text),public.care_claim_reset(text),public.care_finish_reset(uuid,text) to service_role;
commit;
