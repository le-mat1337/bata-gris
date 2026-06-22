-- Sesión 9: reemplazo de `sexo`/`sex`/`patient_sex` por `género`/`gender`/`patient_gender`.
--
-- A partir de esta migración el modelo de paciente usa `patients.gender`
-- (enum `patient_gender`) en lugar de `patients.sex` (enum `patient_sex`).
-- El concepto pasa de "sexo" a "género" en todo el flujo activo (UI, API,
-- tipos, mappers, análisis clínico). NO se introduce "sexo biológico" ni
-- "sexo asignado al nacer": es un único campo de género informado.
--
-- Ver README.md, docs/DATA_MODEL.md, docs/SECURITY_AND_PRIVACY.md y ROADMAP.

-- ── Nuevo enum de género ────────────────────────────────────────────────
-- `create type` no soporta `if not exists`; se envuelve en un bloque que
-- ignora duplicate_object para que la migración sea repetible.
do $$ begin
  create type patient_gender as enum ('female', 'male', 'non_binary', 'other', 'unknown');
exception when duplicate_object then null;
end $$;

-- ── Columna nueva ───────────────────────────────────────────────────────
alter table patients
  add column if not exists gender patient_gender default 'unknown';

comment on column patients.gender is
  'Género informado para el paciente. Reemplaza a patients.sex desde Sesión 9.';

-- ── Migración de datos legacy (sex → gender) ────────────────────────────
-- Solo toca filas que todavía no tengan género real (recién agregadas con el
-- default 'unknown'). Mapeo: F→female, M→male, X→other, unknown/null→unknown.
update patients
set gender = case sex
  when 'F' then 'female'::patient_gender
  when 'M' then 'male'::patient_gender
  when 'X' then 'other'::patient_gender
  else 'unknown'::patient_gender
end
where gender is null or gender = 'unknown';

-- ── Migración de ai_output legacy (sexoMencionado → generoMencionado) ───
-- El análisis persistido (consultations.ai_output) se valida en la app con un
-- schema .strict(): una fila pre-Sesión 9 con
-- `structuredData.datosContextuales.sexoMencionado` dejaría de validar (clave
-- extra + falta `generoMencionado`) y caería al fallback "no pudo interpretarse"
-- en el detalle, tanto en `ai_generated` como en `validated`. Se renombra la
-- clave in situ preservando su valor (string o JSON null). Solo toca filas que
-- todavía tengan la clave vieja; en un entorno recién reseteado afecta 0 filas.
--
-- Nota: doctor_validated_output guarda la estructura como dato opaco
-- (`z.unknown()`) y la UI de validación renderiza desde ai_output, no desde esa
-- copia; por eso no requiere migración.
update consultations
set ai_output = jsonb_set(
  ai_output #- '{structuredData,datosContextuales,sexoMencionado}',
  '{structuredData,datosContextuales,generoMencionado}',
  ai_output #> '{structuredData,datosContextuales,sexoMencionado}'
)
where ai_output #> '{structuredData,datosContextuales,sexoMencionado}' is not null;

-- ── Baja definitiva del campo legacy ────────────────────────────────────
-- El código activo ya no selecciona, escribe ni renderiza `sex` (Sesión 9):
-- no hay tipos generados de Supabase ni queries que dependan de la columna.
-- Por eso se dropea la columna y el enum en lugar de dejarlos deprecados.
alter table patients
  drop column if exists sex;

drop type if exists patient_sex;
