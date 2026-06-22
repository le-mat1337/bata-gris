-- Sesión 8: minimización legal de transcripciones literales.
--
-- A partir de esta migración la aplicación NO persiste la transcripción
-- literal de la consulta. La transcripción existe solo como dato EFÍMERO
-- (audio → route handler → OpenAI → texto temporal en el cliente → resumen
-- clínico → descarte). Lo que se persiste es un RESUMEN CLÍNICO redactado y
-- validado por el médico (consultations.clinical_summary), que es el insumo
-- del análisis clínico orientativo.
--
-- Ver docs/SECURITY_AND_PRIVACY.md, docs/DATA_MODEL.md y ADR-017.

-- ── Nuevo estado del ciclo de vida ──────────────────────────────────────
-- draft → summarized → ai_generated → validated.
-- `summarized` reemplaza conceptualmente a `transcribed`. `transcribed` se
-- conserva en el enum por compatibilidad con filas legacy (no se puede
-- eliminar un valor de enum sin recrear el tipo), pero la app deja de
-- escribirlo: el flujo nuevo persiste `summarized`.
--
-- Nota Postgres: `alter type ... add value` puede correr dentro de una
-- transacción (PG ≥ 12) siempre que el valor nuevo NO se USE en la misma
-- transacción. Esta migración no usa 'summarized' más abajo (la redacción y
-- los comentarios no lo referencian), por lo que es seguro.
alter type consultation_status add value if not exists 'summarized';

-- ── Resumen clínico (nueva unidad persistida) ───────────────────────────
-- Texto NO literal, redactado/editado por el médico, suficiente para
-- alimentar el análisis IA. Nullable: las consultas `draft` todavía no lo
-- tienen, y las filas legacy (transcribed/ai_generated/validated) no lo
-- tendrán. La obligatoriedad "summarized ⇒ clinical_summary presente" se
-- valida en el endpoint (PATCH /api/consultations/[id]/summary), no con un
-- CHECK global, para no romper estados legacy ni los drafts existentes.
alter table consultations
  add column if not exists clinical_summary text;

-- ── Redacción del contenido literal existente ───────────────────────────
-- En cualquier entorno donde ya haya datos, se borra la transcripción
-- literal persistida. No se intenta reconstruir el resumen clínico desde
-- ella (minimización legal): si una fila legacy queda sin resumen, la UI lo
-- marca como "formato anterior, requiere reconstrucción manual".
update consultations
set
  original_transcript = '',
  corrected_transcript = null
where original_transcript <> '' or corrected_transcript is not null;

-- ── Columnas legacy/deprecadas ──────────────────────────────────────────
-- original_transcript y corrected_transcript quedan en la tabla por ahora
-- (dropearlas es una migración más delicada y fuera del alcance de esta
-- sesión), pero a partir de acá:
--   - NO se escriben (el flujo nuevo persiste clinical_summary);
--   - NO se leen para el análisis (clinical-analysis lee clinical_summary);
--   - NO se muestran en UI.
-- Documentadas como deprecadas; su drop definitivo queda como deuda técnica.
comment on column consultations.original_transcript is
  'DEPRECADA (Sesión 8): transcripción literal ya no se persiste; minimización legal. No escribir ni leer. Drop pendiente.';
comment on column consultations.corrected_transcript is
  'DEPRECADA (Sesión 8): transcripción literal ya no se persiste; minimización legal. No escribir ni leer. Drop pendiente.';
comment on column consultations.clinical_summary is
  'Resumen clínico NO literal, validado por el médico (Sesión 8). Insumo del análisis orientativo. Dato de salud: protegido por RLS, nunca en logs ni audit logs.';
