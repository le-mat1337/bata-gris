-- Piloto (ADR-034): administración invita a alguien al portal de cuidado sin ficha de hospital.
-- Al aceptar nace solo la cuenta de cuidado; la persona carga a quien cuida desde el portal
-- (círculo personal, ADR-031). Usa el mismo enlace /invite/care/<token> que las invitaciones de
-- círculo. Todas las funciones son solo para service_role: las llama el servidor tras requireAdmin()
-- o con un token válido.
begin;
create table public.care_account_invitations (
 id uuid primary key default gen_random_uuid(),
 email text not null check(email=lower(btrim(email)) and char_length(email)<=320 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 name text not null check(char_length(btrim(name)) between 2 and 120),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '14 days',
 status text not null default 'pending' check(status in ('pending','accepted','revoked','expired')),
 accepted_by uuid references auth.users(id), accepted_at timestamptz,
 revoked_by uuid references auth.users(id), revoked_at timestamptz
);
create unique index care_account_invitation_pending on public.care_account_invitations(email) where status='pending';
alter table public.care_account_invitations enable row level security;
revoke all on public.care_account_invitations from public,anon,authenticated;
grant all on public.care_account_invitations to service_role;

create function public.care_account_invite(p_actor uuid,p_email text,p_name text,p_token_hash text,p_replace boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m text:=lower(btrim(coalesce(p_email,''))); nm text:=btrim(coalesce(p_name,'')); i public.care_account_invitations;
begin
 if not exists(select 1 from public.admin_users where user_id=p_actor) then return '{"status":404,"code":"unavailable"}'; end if;
 if char_length(m)>320 or m !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or char_length(nm) not between 2 and 120
  or coalesce(p_token_hash,'') !~ '^[a-f0-9]{64}$' then return '{"status":400,"code":"invalid"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended('care-account-invite:'||m,13));
 update public.care_account_invitations set status='expired' where email=m and status='pending' and expires_at<=now();
 if exists(select 1 from public.care_profiles p join auth.users u on u.id=p.user_id where lower(btrim(u.email))=m)
  then return '{"status":409,"code":"active_account"}'; end if;
 if coalesce(p_replace,false) then
  update public.care_account_invitations set status='revoked',revoked_at=now(),revoked_by=p_actor where email=m and status='pending';
 elsif exists(select 1 from public.care_account_invitations where email=m and status='pending') then
  return '{"status":409,"code":"pending_invitation"}';
 end if;
 insert into public.care_account_invitations(email,name,token_hash,created_by) values(m,nm,p_token_hash,p_actor) returning * into i;
 insert into public.care_access_audit(actor_id,action) values(p_actor,'invite_account');
 return jsonb_build_object('status',200,'id',i.id,'expiresAt',i.expires_at);
end $$;

create function public.care_account_invitation_info(p_hash text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('email',email,'status',status) from public.care_account_invitations
 where token_hash=p_hash and ((status='pending' and expires_at>now()) or status='accepted');
$$;

create function public.care_account_accept(p_hash text,p_user uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare i public.care_account_invitations; em text;
begin
 select * into i from public.care_account_invitations where token_hash=p_hash for update;
 if not found or not public.care_account_enabled(p_user) then return '{"status":404,"code":"unavailable"}'; end if;
 select lower(btrim(email)) into em from auth.users where id=p_user;
 if em is distinct from i.email then return '{"status":409,"code":"wrong_account"}'; end if;
 if i.status='accepted' then
  return case when i.accepted_by=p_user then '{"status":200}'::jsonb else '{"status":404,"code":"unavailable"}'::jsonb end;
 end if;
 if i.status<>'pending' or i.expires_at<=now() then return '{"status":404,"code":"unavailable"}'; end if;
 insert into public.care_profiles(user_id,name) values(p_user,i.name) on conflict(user_id) do nothing;
 update public.care_account_invitations set status='accepted',accepted_by=p_user,accepted_at=now() where id=i.id;
 insert into public.care_access_audit(actor_id,action) values(p_user,'accept_account');
 return '{"status":200}';
end $$;

create function public.care_account_revoke(p_actor uuid,p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s text;
begin
 if not exists(select 1 from public.admin_users where user_id=p_actor) then return '{"status":404,"code":"unavailable"}'; end if;
 select status into s from public.care_account_invitations where id=p_id for update;
 if s is null then return '{"status":404,"code":"unavailable"}'; end if;
 if s='accepted' then return '{"status":409,"code":"already_accepted"}'; end if;
 if s='pending' then
  update public.care_account_invitations set status='revoked',revoked_at=now(),revoked_by=p_actor where id=p_id;
  insert into public.care_access_audit(actor_id,action) values(p_actor,'revoke_account_invitation');
 end if;
 return '{"status":200}';
end $$;

revoke all on function public.care_account_invite(uuid,text,text,text,boolean),public.care_account_invitation_info(text),
 public.care_account_accept(text,uuid),public.care_account_revoke(uuid,uuid) from public,anon,authenticated;
grant execute on function public.care_account_invite(uuid,text,text,text,boolean),public.care_account_invitation_info(text),
 public.care_account_accept(text,uuid),public.care_account_revoke(uuid,uuid) to service_role;
commit;
