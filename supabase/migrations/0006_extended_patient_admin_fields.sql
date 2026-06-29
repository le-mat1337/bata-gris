-- Sesión 12: ficha administrativa extendida del paciente.
--
-- Cambio de decisión consciente respecto del MVP: hasta acá `patients`
-- modelaba PII mínima (nombre/DNI/edad/género/cobertura) y NO guardaba
-- domicilio, teléfono ni email (ver Sesiones 3–5 y docs/DATA_MODEL.md). Por
-- requerimiento de gestión clínica se agrega una ficha administrativa más
-- completa (apellido, fecha de nacimiento, nacionalidad, domicilio, contacto,
-- estudios complementarios). Estos datos:
--   * siguen protegidos por la RLS por médico de 0002 (no se agregan policies),
--   * NO se envían a OpenAI ni forman parte de ningún prompt clínico,
--   * NO se loguean ni viajan a audit_logs,
--   * NO participan del análisis clínico de IA.
-- Ver docs/SECURITY_AND_PRIVACY.md y docs/DATA_MODEL.md.
--
-- Compatibilidad: todas las columnas son nuevas y nullable. NO se migra
-- `full_name` legacy partiéndolo en nombre/apellido (sería heurístico y
-- riesgoso); `full_name`, `age` y `coverage` se conservan tal cual. Para filas
-- NUEVAS la app construye `full_name` desde first_name + last_name cuando
-- corresponde, pero las filas existentes quedan intactas.

-- ── Identificación ──────────────────────────────────────────────────────
alter table patients
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists birth_date date,
  add column if not exists nationality text;

-- ── Contacto / domicilio ────────────────────────────────────────────────
alter table patients
  add column if not exists address text,
  add column if not exists locality text,
  add column if not exists country text,
  add column if not exists postal_code text,
  add column if not exists phone text,
  add column if not exists email text;

-- ── Cobertura (estado explícito, además del texto libre `coverage`) ─────
-- `coverage` (texto libre de obra social / prepaga) se conserva. `coverage_status`
-- modela el estado declarado sin inventar cobertura: null = no informado.
-- No se fuerza coherencia entre ambos a nivel DB (la UI la maneja).
alter table patients
  add column if not exists coverage_status text;

do $$ begin
  alter table patients
    add constraint patients_coverage_status_check
    check (coverage_status in ('with_coverage', 'without_coverage', 'unknown'));
exception when duplicate_object then null;
end $$;

-- ── Información complementaria ──────────────────────────────────────────
alter table patients
  add column if not exists complementary_studies text;

-- ── Comentarios (PII administrativa) ────────────────────────────────────
comment on column patients.first_name is
  'PII administrativa. Nombre del paciente. No se envía a IA ni se loguea.';
comment on column patients.last_name is
  'PII administrativa. Apellido del paciente. No se envía a IA ni se loguea.';
comment on column patients.birth_date is
  'PII administrativa. Fecha de nacimiento; fuente principal de la edad (se calcula en la app). No se envía a IA ni se loguea.';
comment on column patients.nationality is
  'PII administrativa. Nacionalidad. No se envía a IA ni se loguea.';
comment on column patients.address is
  'PII administrativa. Domicilio. No se envía a IA ni se loguea.';
comment on column patients.locality is
  'PII administrativa. Localidad. No se envía a IA ni se loguea.';
comment on column patients.country is
  'PII administrativa. País. No se envía a IA ni se loguea.';
comment on column patients.postal_code is
  'PII administrativa. Código postal (texto). No se envía a IA ni se loguea.';
comment on column patients.phone is
  'PII administrativa. Teléfono (texto). No se envía a IA ni se loguea.';
comment on column patients.email is
  'PII administrativa. Email de contacto. No se envía a IA ni se loguea.';
comment on column patients.coverage_status is
  'Estado de cobertura declarado: with_coverage | without_coverage | unknown. null = no informado. No se inventa cobertura.';
comment on column patients.complementary_studies is
  'PII administrativa. Estudios complementarios (texto libre). No se envía a IA ni se loguea.';
