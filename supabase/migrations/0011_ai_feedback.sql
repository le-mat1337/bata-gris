-- Sesión 18: feedback OPCIONAL del médico sobre el análisis IA.
--   Rating binario (useful|not_useful) + comentario libre opcional, 1 por
--   consulta (editable). El comentario puede contener texto clínico: NUNCA se
--   lee desde analytics admin, NUNCA viaja a OpenAI y NUNCA va a logs/audit
--   (el audit solo registra {rating, hasComment}).
--   ai_output permanece inmutable: el feedback vive en columnas propias.

alter table consultations
  add column if not exists ai_feedback_rating text,
  add column if not exists ai_feedback_comment text,
  add column if not exists ai_feedback_at timestamptz;

-- Constraint: rating must be valid enum value or null
do $$ begin
  alter table consultations
    add constraint consultations_ai_feedback_rating_check
    check (ai_feedback_rating is null or ai_feedback_rating in ('useful', 'not_useful'));
exception when duplicate_object then null;
end $$;

-- Coherencia: no puede haber comentario/fecha sin rating.
do $$ begin
  alter table consultations
    add constraint consultations_ai_feedback_coherence_check
    check (
      ai_feedback_rating is not null
      or (ai_feedback_comment is null and ai_feedback_at is null)
    );
exception when duplicate_object then null;
end $$;

comment on column consultations.ai_feedback_rating is
  'Feedback opcional del médico sobre el análisis IA (useful|not_useful). '
  'Métrica de producto, no dato clínico. Analytics admin puede leerla (solo conteos).';
comment on column consultations.ai_feedback_comment is
  'Comentario libre opcional del feedback. PUEDE contener texto clínico: '
  'PROHIBIDO leerlo desde analytics admin, enviarlo a OpenAI o volcarlo a logs/audit.';
comment on column consultations.ai_feedback_at is
  'Momento del último feedback (se pisa si el médico lo edita).';

-- ── consultation_usage_events: evento nuevo ─────────────────────────────
alter table consultation_usage_events drop constraint if exists usage_events_event_type_check;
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
    'manual_input_used',
    'ai_feedback_submitted'
  ));
