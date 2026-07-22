-- Sesión 17: gestión de cuentas de médicos desde /admin.
--   (1) Baja LÓGICA de médicos: doctors.deactivated_at (null = activa). Nunca se
--       borra la cuenta ni sus datos clínicos (auditabilidad; sin DELETE, como todo
--       el MVP). El bloqueo de login lo hace el ban de Supabase Auth (server-side);
--       esta columna es la fuente de verdad para la UI y el layout protegido.
--   (2) password_reset_requests: reset de contraseña por link de un solo uso,
--       espejo del patrón de doctor_invitations (token crudo solo en el link;
--       en DB únicamente su SHA-256).
--   (3) Amplía el dominio de admin_audit_logs.action con las acciones nuevas.

-- ── doctors: baja lógica ────────────────────────────────────────────────
alter table doctors add column if not exists deactivated_at timestamptz;

comment on column doctors.deactivated_at is
  'Baja lógica (null = cuenta activa). La setea/limpia solo el panel admin '
  '(service role tras requireAdmin). El bloqueo real de login lo hace el ban '
  'de Supabase Auth; esta columna gobierna la UI y el layout protegido. '
  'Nunca implica borrado de datos clínicos.';

-- ── password_reset_requests ─────────────────────────────────────────────
create table password_reset_requests (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  token_hash text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'used', 'revoked', 'expired')),
  created_by uuid references auth.users (id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

comment on table password_reset_requests is
  'Resets de contraseña por link de un solo uso (panel admin). token_hash = '
  'SHA-256 del token crudo; el token crudo nunca se persiste ni se loguea. '
  'Sin DELETE: el ciclo de vida es pending → used/revoked/expired.';

create index idx_password_resets_doctor on password_reset_requests (doctor_id, created_at desc);
-- A lo sumo un reset pending por médico.
create unique index uniq_pending_reset_per_doctor
  on password_reset_requests (doctor_id)
  where status = 'pending';

-- RLS: solo admins por sesión. El flujo público /reset-password/<token> NO pasa
-- por estas policies: valida server-side con service role. Sin DELETE.
alter table password_reset_requests enable row level security;

create policy "admins select password resets"
on password_reset_requests for select
using (public.is_app_admin());

create policy "admins insert password resets"
on password_reset_requests for insert
with check (public.is_app_admin());

create policy "admins update password resets"
on password_reset_requests for update
using (public.is_app_admin())
with check (public.is_app_admin());

-- ── admin_audit_logs: acciones nuevas ───────────────────────────────────
alter table admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
alter table admin_audit_logs add constraint admin_audit_logs_action_check
  check (action in (
    'doctor_invitation_created',
    'doctor_invitation_revoked',
    'doctor_invitation_accepted',
    'password_reset_created',
    'password_reset_used',
    'password_reset_revoked',
    'doctor_deactivated',
    'doctor_reactivated',
    'doctor_updated'
  ));
