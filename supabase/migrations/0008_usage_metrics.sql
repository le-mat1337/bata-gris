-- Sesión 14: base técnica de métricas de uso (instrumentación).
--
-- Deja preparada la capa de datos para que sesiones futuras construyan paneles
-- de uso (admin) y dashboards del médico SIN leer contenido clínico. Esta
-- migración NO crea dashboards ni vistas admin: solo persistencia + RLS.
--
-- Principio de privacidad (ver docs/SECURITY_AND_PRIVACY.md):
--   * Las métricas son AGREGADAS y NO clínicas.
--   * NO se guarda audio, transcripción, resumen clínico, output IA, prompts,
--     ni PII del paciente (nombre/DNI/email/teléfono/dirección/cobertura).
--   * `consultation_usage_events` guarda SOLO metadata técnica y estados.
--   * Aislamiento por médico garantizado por Postgres/RLS, no por la app.
--
-- Diferencia con `audit_logs`:
--   * `audit_logs` es la traza append-only legal/clínica por consulta (quién
--     hizo qué transición). `consultation_usage_events` es la capa de PRODUCTO
--     para métricas agregables de uso (cuántas consultas, horas, modalidad).
--   * Ambas son append-only y sin PHI, pero tienen propósitos distintos y se
--     mantienen separadas a propósito.
--
-- Compatibilidad: todas las columnas nuevas traen default seguro; las
-- constraints están diseñadas para NO romper filas legacy.

-- ── Campos de timing / uso en `consultations` ────────────────────────────
-- created_at (ya existe) = creación de la consulta.
-- validated_at (ya existe) = validación médica final.
alter table consultations
  add column if not exists input_mode text not null default 'unknown',
  add column if not exists recording_duration_seconds int not null default 0,
  add column if not exists summary_confirmed_at timestamptz,
  add column if not exists ai_generated_at timestamptz,
  add column if not exists last_activity_at timestamptz not null default now();

-- Modalidad de carga de la consulta.
do $$ begin
  alter table consultations
    add constraint consultations_input_mode_check
    check (input_mode in ('unknown', 'audio', 'manual', 'mixed'));
exception when duplicate_object then null;
end $$;

-- Duración de grabación: métrica técnica aproximada. Tope defensivo de 8 horas.
do $$ begin
  alter table consultations
    add constraint consultations_recording_duration_check
    check (recording_duration_seconds >= 0 and recording_duration_seconds <= 28800);
exception when duplicate_object then null;
end $$;

-- Backfill de `last_activity_at` para filas previas: la mejor aproximación es la
-- última transición conocida (validación si existe, si no la creación).
update consultations
  set last_activity_at = coalesce(validated_at, created_at)
  where last_activity_at is not null;

comment on column consultations.input_mode is
  'Modalidad de carga de la consulta: unknown|audio|manual|mixed. Métrica técnica de uso, no dato clínico. La reporta el cliente al confirmar el resumen y se valida defensivamente.';
comment on column consultations.recording_duration_seconds is
  'Duración aproximada de la grabación en segundos (0 si no hubo audio). Métrica técnica; NO se guarda el audio. Tope defensivo de 28800 (8 h).';
comment on column consultations.summary_confirmed_at is
  'Momento en que el médico confirmó el resumen clínico (draft → summarized). null si todavía no se confirmó.';
comment on column consultations.ai_generated_at is
  'Momento en que se generó el análisis IA (summarized → ai_generated). null si todavía no se generó.';
comment on column consultations.last_activity_at is
  'Última actividad relevante del médico sobre la consulta (creación/resumen/análisis/validación/seguimiento/descarga). Base para "actividad por usuario".';

-- ── Tabla de eventos de uso (append-only) ────────────────────────────────
-- Eventos técnicos/agregables. NUNCA contenido clínico ni PII: solo estados y
-- metadata técnica. `consultation_id` es nullable para tolerar eventos no
-- ligados a una consulta puntual en el futuro.
create table if not exists consultation_usage_events (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references doctors (id),
  consultation_id uuid references consultations (id),
  event_type text not null,
  duration_seconds int,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Dominio cerrado de eventos. Cualquier tipo nuevo ⇒ nueva migración.
do $$ begin
  alter table consultation_usage_events
    add constraint usage_events_event_type_check
    check (event_type in (
      'consultation_created',
      'clinical_summary_confirmed',
      'clinical_analysis_generated',
      'clinical_analysis_validated',
      'followup_updated',
      'final_report_downloaded',
      'recording_used',
      'manual_input_used'
    ));
exception when duplicate_object then null;
end $$;

-- Duración opcional; si está, en rango válido (mismo tope que la consulta).
do $$ begin
  alter table consultation_usage_events
    add constraint usage_events_duration_check
    check (duration_seconds is null or (duration_seconds >= 0 and duration_seconds <= 28800));
exception when duplicate_object then null;
end $$;

-- ── Índices ──────────────────────────────────────────────────────────────
-- Acceso típico: agregados por médico y, dentro de un médico, por tipo/fecha.
create index if not exists idx_usage_events_doctor on consultation_usage_events (doctor_id, created_at desc);
create index if not exists idx_usage_events_doctor_type on consultation_usage_events (doctor_id, event_type);
create index if not exists idx_usage_events_consultation on consultation_usage_events (consultation_id);

-- ── RLS ────────────────────────────────────────────────────────────────
-- Append-only por médico: INSERT y SELECT de eventos propios. La ausencia
-- deliberada de policies de UPDATE/DELETE deniega esas operaciones para todo
-- rol sujeto a RLS (igual que audit_logs).
alter table consultation_usage_events enable row level security;

-- INSERT: el evento debe ser del propio médico y, si referencia una consulta,
-- esa consulta debe pertenecerle (no se permite instrumentar consultas ajenas).
create policy "own usage events insert"
on consultation_usage_events for insert
with check (
  doctor_id = auth.uid()
  and (
    consultation_id is null
    or exists (
      select 1
      from consultations c
      where c.id = consultation_usage_events.consultation_id
      and c.doctor_id = auth.uid()
    )
  )
);

-- SELECT: solo eventos propios. El futuro panel admin NO leerá esta tabla con
-- la sesión del usuario; consumirá agregados server-side detrás de requireAdmin
-- (se resolverá en la sesión de admin analytics, fuera de alcance acá).
create policy "own usage events select"
on consultation_usage_events for select
using (doctor_id = auth.uid());

comment on table consultation_usage_events is
  'Eventos técnicos de uso (append-only, por médico, sin PHI/PII). Capa de producto para métricas agregables; distinta de audit_logs (traza clínica). Metadata permitida: solo estados/flags/metadata técnica (status, inputMode, conteos de validación, promptVersion, modelUsed, format). PROHIBIDO: resumen clínico, transcripción, output IA, prompts, nombres, DNI, email, teléfono, dirección, notas médicas/seguimiento.';
comment on column consultation_usage_events.event_type is
  'Tipo de evento técnico (dominio cerrado por constraint). No clínico.';
comment on column consultation_usage_events.duration_seconds is
  'Duración técnica opcional asociada al evento (p. ej. grabación). null si no aplica.';
comment on column consultation_usage_events.metadata is
  'Metadata técnica no clínica (jsonb). Sanitizada server-side por lib/metrics. NUNCA contenido clínico ni PII.';
