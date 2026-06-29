-- Sesión 13: seguimiento clínico de la consulta.
--
-- Agrega a `consultations` el seguimiento clínico posterior a la consulta:
--   1. Próxima consulta (Sí/No + fecha + nota) — DECISIÓN del médico.
--   2. Interconsulta/derivación sugerida ORIENTATIVAMENTE por el score de
--      triage de la IA (umbral), y la DECISIÓN MÉDICA FINAL sobre esa sugerencia.
--
-- Principios (ver docs/AI_GUARDRAILS.md, docs/SECURITY_AND_PRIVACY.md):
--   * `follow_up_*` es decisión/nota del médico, nunca generada por IA.
--   * `interconsultation_suggested_by_score` es una sugerencia ORIENTATIVA
--     derivada del score de triage IA; NO es decisión médica ni mandato.
--   * `interconsultation_decision` es la DECISIÓN MÉDICA FINAL (el médico
--     acepta/descarta/deja pendiente/marca no aplica). La IA solo sugiere.
--   * El score/umbral se calculan SERVER-SIDE desde el `ai_output` ya guardado;
--     el cliente nunca los inventa. `ai_output` permanece INMUTABLE: estos son
--     campos nuevos, no se toca la salida de IA.
--   * No se guarda contenido clínico extenso en audit_logs (solo flags/metadatos).
--
-- Compatibilidad: todas las columnas son nuevas. Las nullable quedan en null
-- para filas previas (= "no definido"); las NOT NULL traen default seguro. Las
-- constraints están diseñadas para NO romper filas legacy.

-- ── Próxima consulta (decisión del médico) ───────────────────────────────
alter table consultations
  add column if not exists follow_up_required boolean,
  add column if not exists follow_up_date date,
  add column if not exists follow_up_notes text;

-- ── Interconsulta / derivación ───────────────────────────────────────────
alter table consultations
  add column if not exists interconsultation_suggested_by_score boolean not null default false,
  add column if not exists interconsultation_score int,
  add column if not exists interconsultation_threshold int,
  add column if not exists interconsultation_decision text not null default 'not_applicable',
  add column if not exists interconsultation_specialty text,
  add column if not exists interconsultation_notes text,
  add column if not exists interconsultation_decided_at timestamptz;

-- ── Constraints (compatibles con filas legacy en null) ───────────────────
-- Decisión médica: dominio cerrado.
do $$ begin
  alter table consultations
    add constraint consultations_interconsultation_decision_check
    check (interconsultation_decision in ('pending', 'accepted', 'dismissed', 'not_applicable'));
exception when duplicate_object then null;
end $$;

-- Score y umbral en el rango de triage (1..4) cuando no son null.
do $$ begin
  alter table consultations
    add constraint consultations_interconsultation_score_check
    check (interconsultation_score is null or interconsultation_score between 1 and 4);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table consultations
    add constraint consultations_interconsultation_threshold_check
    check (interconsultation_threshold is null or interconsultation_threshold between 1 and 4);
exception when duplicate_object then null;
end $$;

-- Coherencia de la próxima consulta: si se requiere, debe haber fecha; si no se
-- requiere, no debe haber fecha. `null` (no definido) queda permitido en ambas
-- ramas para no romper filas previas.
do $$ begin
  alter table consultations
    add constraint consultations_follow_up_date_check
    check (
      (follow_up_required is not true or follow_up_date is not null)
      and (follow_up_required is not false or follow_up_date is null)
    );
exception when duplicate_object then null;
end $$;

-- ── Comentarios ──────────────────────────────────────────────────────────
comment on column consultations.follow_up_required is
  'Decisión del médico: ¿requiere próxima consulta? true/false; null = no definido. No generado por IA.';
comment on column consultations.follow_up_date is
  'Decisión del médico: fecha de la próxima consulta. Obligatoria si follow_up_required = true; null si false/no definido.';
comment on column consultations.follow_up_notes is
  'Nota de seguimiento del médico (texto libre). No se vuelca a audit_logs (puede contener PHI).';
comment on column consultations.interconsultation_suggested_by_score is
  'Sugerencia ORIENTATIVA derivada del score de triage IA (score >= umbral). NO es decisión médica. Se calcula server-side desde ai_output.';
comment on column consultations.interconsultation_score is
  'Score de triage IA usado para la sugerencia (1..4). Sale del ai_output guardado, nunca del cliente.';
comment on column consultations.interconsultation_threshold is
  'Umbral usado para sugerir interconsulta por score (1..4). Constante de la app, persistida para trazabilidad.';
comment on column consultations.interconsultation_decision is
  'DECISIÓN MÉDICA FINAL sobre la interconsulta/derivación: pending|accepted|dismissed|not_applicable. La IA solo sugiere; decide el médico.';
comment on column consultations.interconsultation_specialty is
  'Especialidad/destino indicado por el médico (texto libre, opcional). Solo validado por el médico; no inventado por IA. No va a audit_logs.';
comment on column consultations.interconsultation_notes is
  'Nota médica breve sobre la interconsulta (texto libre, opcional). No se vuelca a audit_logs (puede contener PHI).';
comment on column consultations.interconsultation_decided_at is
  'Momento en que el médico registró una decisión NO pendiente sobre la interconsulta. null mientras está pending/no definido.';
