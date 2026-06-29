-- Sesión 16: preferencias visuales del dashboard del médico.
--
-- Persiste QUÉ métricas/cards quiere ver cada médico en su home protegida `/`.
-- Es configuración de PRODUCTO puramente visual: NO contiene datos clínicos ni
-- PII de pacientes. La única información que guarda es una lista de claves de
-- métricas (dominio cerrado validado en TypeScript/Zod, ver lib/dashboard/).
--
-- Principios (ver docs/SECURITY_AND_PRIVACY.md):
--   * Una fila por médico (`doctor_id` PK). Aislamiento por RLS (auth.uid()).
--   * `enabled_metrics` es SOLO un array de strings (claves de métricas). NUNCA
--     resumen clínico, transcripción, output IA, nombres, DNI ni contacto.
--   * Sin policy de DELETE (igual que el resto del modelo en MVP): se gestiona
--     por upsert (insert/update). Borrar preferencias no es un caso de uso.
--   * La validación FUERTE de claves permitidas vive en la app (Zod). Acá solo
--     se garantiza, a nivel DB, que el valor sea un array JSON.

create table if not exists doctor_dashboard_preferences (
  doctor_id uuid primary key references doctors (id) on delete cascade,
  enabled_metrics jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Garantía mínima a nivel DB: el valor es un array JSON. La whitelist de claves
-- (dominio cerrado) la impone la app con Zod, no la DB.
do $$ begin
  alter table doctor_dashboard_preferences
    add constraint doctor_dashboard_preferences_enabled_metrics_is_array
    check (jsonb_typeof(enabled_metrics) = 'array');
exception when duplicate_object then null;
end $$;

comment on table doctor_dashboard_preferences is
  'Preferencias VISUALES del dashboard del médico (Sesión 16). Configuración de producto, no clínica: solo qué métricas/cards visualizar. NO contiene datos clínicos ni PII de pacientes. Una fila por médico, aislada por RLS.';
comment on column doctor_dashboard_preferences.enabled_metrics is
  'Array JSON de claves de métricas habilitadas (dominio cerrado validado en lib/dashboard/metrics.ts con Zod). Solo claves técnicas de visualización; nunca contenido clínico ni PII.';

-- ── RLS ──────────────────────────────────────────────────────────────────
-- Cada médico lee/inserta/actualiza SOLO su propia fila. Sin DELETE (ausencia
-- deliberada de policy ⇒ DELETE denegado para todo rol sujeto a RLS).
alter table doctor_dashboard_preferences enable row level security;

create policy "own dashboard prefs select"
on doctor_dashboard_preferences for select
using (doctor_id = auth.uid());

create policy "own dashboard prefs insert"
on doctor_dashboard_preferences for insert
with check (doctor_id = auth.uid());

create policy "own dashboard prefs update"
on doctor_dashboard_preferences for update
using (doctor_id = auth.uid())
with check (doctor_id = auth.uid());
