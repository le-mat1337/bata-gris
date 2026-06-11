-- Sesión 3: schema clínico completo + RLS.
-- Asume que 0001_doctors_auth_base.sql ya fue aplicada: la tabla `doctors`,
-- su RLS y sus policies viven allá y NO se repiten ni se modifican acá.
--
-- Principios de seguridad (ver docs/SECURITY_AND_PRIVACY.md y docs/DATA_MODEL.md):
-- - El aislamiento por médico lo garantiza Postgres/RLS, no el código de aplicación.
-- - Sin policy de DELETE en patients/consultations (sin soft-delete en MVP).
-- - audit_logs es append-only: solo INSERT y SELECT, sin UPDATE ni DELETE.
-- - Minimización de PII: patients no guarda domicilio, teléfono ni email.
-- - No se persiste audio (solo transcripciones, ver ADR-007).

-- ── Extensiones ────────────────────────────────────────────────────────
-- gen_random_uuid(). En Supabase ya viene habilitada; idempotente igual.
create extension if not exists "pgcrypto";

-- ── Enums ──────────────────────────────────────────────────────────────
-- `create type` no soporta `if not exists`; se envuelve en un bloque que
-- ignora duplicate_object para que la migración sea repetible en entornos
-- donde el enum ya exista.
do $$ begin
  create type consultation_status as enum ('draft', 'transcribed', 'ai_generated', 'validated');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type patient_sex as enum ('M', 'F', 'X', 'unknown');
exception when duplicate_object then null;
end $$;

-- ── Pacientes ──────────────────────────────────────────────────────────
-- PII mínima deliberada: sin domicilio/teléfono/email (docs/DATA_MODEL.md).
-- Todos los campos de identidad son opcionales: el MVP funciona con
-- paciente anónimo/ficticio.
create table patients (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  full_name text,
  dni text,
  age int check (age between 0 and 130),
  sex patient_sex default 'unknown',
  coverage text,
  created_at timestamptz not null default now()
);

-- ── Consultas ──────────────────────────────────────────────────────────
-- ai_output (crudo, inmutable a nivel de proceso) y doctor_validated_output
-- (lo que el médico firmó) viven separados — ADR-008. Lo mismo aplica a
-- original_transcript vs corrected_transcript.
-- prompt_version y model_used existen desde ya para trazabilidad de IA
-- (ADR-012); se completan en sesiones posteriores.
create table consultations (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  patient_id uuid references patients (id),
  status consultation_status not null default 'draft',
  original_transcript text not null default '',
  corrected_transcript text,
  structured_data jsonb not null default '{}',
  ai_output jsonb not null default '{}',
  doctor_validated_output jsonb,
  validation_notes text,
  prompt_version text not null default '',
  model_used text not null default '',
  created_at timestamptz not null default now(),
  validated_at timestamptz
);

-- ── Audit log (append-only) ────────────────────────────────────────────
-- Sin policies de UPDATE/DELETE (más abajo): con RLS activa eso equivale a
-- denegar ambas operaciones para cualquier rol sujeto a RLS.
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references consultations (id),
  actor_id uuid not null references doctors (id),
  action text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

-- ── Índices ────────────────────────────────────────────────────────────
-- Los mínimos para los accesos del MVP: listados por médico y timeline de
-- auditoría por consulta. No sobrediseñar todavía.
create index idx_patients_doctor on patients (doctor_id);
create index idx_consultations_doctor on consultations (doctor_id, created_at desc);
create index idx_audit_consultation on audit_logs (consultation_id, created_at);

-- ── RLS ────────────────────────────────────────────────────────────────
-- `doctors` ya tiene RLS activa desde 0001; no se repite acá.
alter table patients enable row level security;
alter table consultations enable row level security;
alter table audit_logs enable row level security;

-- ── Policies: patients ─────────────────────────────────────────────────
-- Un médico solo ve/crea/actualiza pacientes propios. Sin DELETE en MVP.
create policy "own patients select"
on patients for select
using (doctor_id = auth.uid());

create policy "own patients insert"
on patients for insert
with check (doctor_id = auth.uid());

create policy "own patients update"
on patients for update
using (doctor_id = auth.uid())
with check (doctor_id = auth.uid());

-- ── Policies: consultations ────────────────────────────────────────────
-- Además del ownership (doctor_id = auth.uid()), el with check de
-- insert/update impide vincular una consulta a un paciente de OTRO médico:
-- patient_id debe ser null o pertenecer al médico autenticado. El subselect
-- sobre patients corre bajo la RLS de patients, pero la condición explícita
-- p.doctor_id = auth.uid() no depende de eso.
create policy "own consultations select"
on consultations for select
using (doctor_id = auth.uid());

create policy "own consultations insert"
on consultations for insert
with check (
  doctor_id = auth.uid()
  and (
    patient_id is null
    or exists (
      select 1
      from patients p
      where p.id = consultations.patient_id
      and p.doctor_id = auth.uid()
    )
  )
);

create policy "own consultations update"
on consultations for update
using (doctor_id = auth.uid())
with check (
  doctor_id = auth.uid()
  and (
    patient_id is null
    or exists (
      select 1
      from patients p
      where p.id = consultations.patient_id
      and p.doctor_id = auth.uid()
    )
  )
);

-- ── Policies: audit_logs ───────────────────────────────────────────────
-- Append-only: solo INSERT (como uno mismo, sobre consultas propias) y
-- SELECT (de consultas propias). La ausencia deliberada de policies de
-- UPDATE/DELETE hace que esas operaciones fallen/afecten 0 filas para todo
-- rol sujeto a RLS.
create policy "audit insert as self for own consultation"
on audit_logs for insert
with check (
  actor_id = auth.uid()
  and exists (
    select 1
    from consultations c
    where c.id = audit_logs.consultation_id
    and c.doctor_id = auth.uid()
  )
);

create policy "audit select own consultations"
on audit_logs for select
using (
  exists (
    select 1
    from consultations c
    where c.id = audit_logs.consultation_id
    and c.doctor_id = auth.uid()
  )
);
