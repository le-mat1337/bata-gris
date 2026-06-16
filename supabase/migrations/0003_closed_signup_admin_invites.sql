-- Sesión "Closed signup + admin invitations".
-- Cierra el alta pública y la reemplaza por un flujo cerrado de invitaciones:
--   panel /admin (solo admins) crea invitaciones de un solo uso → el médico
--   define su contraseña en /invite/<token> y recién ahí se crea su cuenta.
--
-- Asume 0001 (doctors) y 0002 (schema clínico) ya aplicadas; NO las modifica
-- salvo por una policy ADICIONAL de SELECT en `doctors` para admins (las 3
-- policies de owner de 0001 quedan intactas).
--
-- Principios de seguridad (ver docs/SECURITY_AND_PRIVACY.md):
-- - RLS activa en todas las tablas nuevas; nadie público lee invitaciones.
-- - Nunca se guarda el token crudo: solo su SHA-256 (token_hash).
-- - Sin DELETE en ninguna tabla (igual que el resto del MVP).
-- - is_app_admin() es SECURITY DEFINER para evitar recursión de RLS al
--   consultarse desde policies de otras tablas.
-- - El service role (server-side, user-management) solo se usa en la
--   aceptación de invitaciones; la decisión de "quién es admin" la resuelve
--   el cliente con sesión + RLS (ver lib/admin/auth.ts).

create extension if not exists "pgcrypto";

-- ── admin_users ─────────────────────────────────────────────────────────
-- Quién puede entrar a /admin. Bootstrap del primer admin: insertar acá el
-- auth.users.id manualmente (ver docs/DEPLOYMENT.md). No hay UI para esto.
create table admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

-- ── doctor_invitations ──────────────────────────────────────────────────
-- Una fila por invitación. token_hash = SHA-256 del token crudo (hex);
-- el token crudo nunca se persiste ni se loguea.
create table doctor_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  license_number text not null,
  token_hash text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid references auth.users (id),
  accepted_user_id uuid references auth.users (id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);

create index idx_doctor_invitations_token on doctor_invitations (token_hash);
create index idx_doctor_invitations_email on doctor_invitations (lower(email));
-- A lo sumo una invitación `pending` por email (case-insensitive).
create unique index uniq_pending_invitation_per_email
  on doctor_invitations (lower(email))
  where status = 'pending';

-- ── admin_audit_logs ────────────────────────────────────────────────────
-- Auditoría append-only de acciones de admin. SIN PHI clínica, sin tokens,
-- sin contraseñas. El email NO se guarda acá (basta el id de invitación).
create table admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id),
  action text not null
    check (action in (
      'doctor_invitation_created',
      'doctor_invitation_revoked',
      'doctor_invitation_accepted'
    )),
  target_invitation_id uuid,
  target_user_id uuid,
  created_at timestamptz not null default now()
);

create index idx_admin_audit_actor on admin_audit_logs (actor_id, created_at desc);

-- ── Helper: is_app_admin() ──────────────────────────────────────────────
-- SECURITY DEFINER + search_path fijo: corre como owner, así puede leerse
-- desde policies de otras tablas sin disparar (ni recursar) la RLS de
-- admin_users. Devuelve true si el usuario autenticado tiene fila admin.
create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from admin_users where user_id = auth.uid()
  );
$$;

revoke execute on function public.is_app_admin() from public;
grant execute on function public.is_app_admin() to authenticated, anon, service_role;

-- ── RLS: admin_users ────────────────────────────────────────────────────
alter table admin_users enable row level security;

-- Cada usuario puede leer su propia fila admin (para que lib/admin/auth.ts
-- detecte admin con anon key + sesión, sin service role). Sin INSERT/UPDATE/
-- DELETE por RLS: el alta de admins es manual (service role / SQL directo).
create policy "admin reads own admin row"
on admin_users for select
using (user_id = auth.uid());

-- ── RLS: doctor_invitations ─────────────────────────────────────────────
-- Solo admins ven/crean/actualizan invitaciones por RLS. La validación del
-- token de /invite/<token> NO pasa por estas policies: se hace server-side
-- con service role (el visitante del link no está autenticado). Sin DELETE.
alter table doctor_invitations enable row level security;

create policy "admins select invitations"
on doctor_invitations for select
using (public.is_app_admin());

create policy "admins insert invitations"
on doctor_invitations for insert
with check (public.is_app_admin());

create policy "admins update invitations"
on doctor_invitations for update
using (public.is_app_admin())
with check (public.is_app_admin());

-- ── RLS: admin_audit_logs ───────────────────────────────────────────────
-- Append-only para admins. Sin UPDATE/DELETE por RLS.
alter table admin_audit_logs enable row level security;

create policy "admins select audit logs"
on admin_audit_logs for select
using (public.is_app_admin());

create policy "admins insert audit logs"
on admin_audit_logs for insert
with check (public.is_app_admin() and actor_id = auth.uid());

-- ── doctors: lectura para admins ────────────────────────────────────────
-- Policy ADICIONAL (permissive ⇒ se OR-ea con las de owner de 0001): un
-- admin puede listar todos los médicos. No se agrega INSERT/UPDATE/DELETE de
-- doctors para admins: la creación de la fila doctor en la aceptación de
-- invitación la hace la RPC SECURITY DEFINER de abajo (no vía RLS de admin).
create policy "admins read all doctors"
on doctors for select
using (public.is_app_admin());

-- ── RPC: accept_doctor_invitation ───────────────────────────────────────
-- Transacción única para la aceptación de una invitación. Se invoca con
-- service role DESPUÉS de crear el usuario en Supabase Auth (ver
-- app/invite/[token]/actions.ts). Toma SOLO el token_hash y el user_id ya
-- creado; el email/nombre/matrícula del médico salen de la invitación (no se
-- confía en el form). SECURITY DEFINER: hace el upsert en doctors, marca la
-- invitación accepted y escribe el audit log en una sola transacción, con
-- `for update` para evitar doble aceptación concurrente.
--
-- Devuelve un código de estado ('ok' | 'invalid' | 'not_pending' | 'expired')
-- en vez de lanzar, para que el caller dé un mensaje genérico al usuario.
create or replace function public.accept_doctor_invitation(
  p_token_hash text,
  p_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv doctor_invitations%rowtype;
begin
  select * into v_inv
  from doctor_invitations
  where token_hash = p_token_hash
  for update;

  if not found then
    return 'invalid';
  end if;

  if v_inv.status <> 'pending' then
    return 'not_pending';
  end if;

  if v_inv.expires_at <= now() then
    update doctor_invitations set status = 'expired' where id = v_inv.id;
    return 'expired';
  end if;

  -- Crea/actualiza la fila doctor con los datos firmados en la invitación.
  insert into doctors (id, email, name, license_number)
  values (p_user_id, v_inv.email, v_inv.name, v_inv.license_number)
  on conflict (id) do update
    set email = excluded.email,
        name = excluded.name,
        license_number = excluded.license_number;

  update doctor_invitations
    set status = 'accepted',
        accepted_user_id = p_user_id,
        accepted_at = now()
  where id = v_inv.id;

  insert into admin_audit_logs (actor_id, action, target_invitation_id, target_user_id)
  values (p_user_id, 'doctor_invitation_accepted', v_inv.id, p_user_id);

  return 'ok';
end;
$$;

-- Solo el service role (server-side, aceptación de invitación) puede ejecutarla.
revoke execute on function public.accept_doctor_invitation(text, uuid) from public;
grant execute on function public.accept_doctor_invitation(text, uuid) to service_role;
