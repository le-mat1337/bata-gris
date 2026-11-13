// Prueba SQL de ADR-042 (202611130003) contra la base LOCAL (55322), dentro de una transacción que se deshace al final:
// - una consulta en español sigue recibiendo los perfiles de siempre (transcripción v1, análisis Sol/v2);
// - una consulta en inglés recibe voice-consultation.en.v1 para transcribir y analizar;
// - el idioma es el de la sesión (fijado al crearla): cambiar después el idioma del médico no cambia sus trabajos;
// - el metadato que manda quien inserta se ignora y un reintento (UPDATE) lo conserva;
// - el worker acepta exactamente lo que el trigger asigna (registro de lib/voice/prompt.ts).
// También corre supabase/tests/voice_analysis_profiles.sql (rollback) para mostrar que la prueba anterior sigue verde.
// Requiere 202611130003 aplicada: node scripts/apply-local-migrations.mjs 202611130003_voice_language_profiles.sql
import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"

const db = process.env.LOCAL_DB_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
assert.match(db, /@(127\.0\.0\.1|localhost):\d+\//, "Solo base local")
const { JOB_PROFILES, resolveAnalysisProfile, resolveTranscriptionProfile } = load("lib/voice/prompt.ts")

const sql = String.raw`
\set ON_ERROR_STOP 1
begin;
create temp table r(k text primary key, v text) on commit drop;
do $$
declare doctor uuid; hospital uuid; es uuid := gen_random_uuid(); en uuid := gen_random_uuid();
begin
 select d.id, s.hospital_id into doctor, hospital from public.doctors d join public.staff_profiles s on s.user_id=d.id
  where d.deactivated_at is null limit 1;
 if doctor is null then raise exception 'faltan datos ficticios locales'; end if;
 insert into r values('es',es),('en',en);
 -- La sesión toma el idioma del médico al crearse (202611130002).
 insert into public.account_preferences(user_id,ui_locale) values(doctor,'es-AR') on conflict(user_id) do update set ui_locale='es-AR';
 insert into public.consultations(id,doctor_id,hospital_id) values(es,doctor,hospital);
 insert into public.voice_sessions(consultation_id,doctor_id,document) values(es,doctor,public.voice_empty());
 update public.account_preferences set ui_locale='en-US' where user_id=doctor;
 insert into public.consultations(id,doctor_id,hospital_id) values(en,doctor,hospital);
 insert into public.voice_sessions(consultation_id,doctor_id,document) values(en,doctor,public.voice_empty());
 if (select language from public.voice_sessions where consultation_id=es)<>'es'
  or (select language from public.voice_sessions where consultation_id=en)<>'en' then raise exception 'idioma de sesión inesperado'; end if;
 -- Quien inserta no elige el perfil.
 insert into public.voice_jobs(consultation_id,kind,generation,segment_index,model,prompt_version) values
  (es,'transcribe',0,0,'caller-model','caller-version'),(es,'analyze',1,null,'caller-model','caller-version'),
  (en,'transcribe',0,0,'caller-model','caller-version'),(en,'analyze',1,null,'caller-model','caller-version');
 -- El médico vuelve al español: la consulta en inglés sigue en inglés y la española, en español.
 update public.account_preferences set ui_locale='es-AR' where user_id=doctor;
 insert into public.voice_jobs(consultation_id,kind,generation,segment_index) values(en,'transcribe',0,1),(en,'analyze',2,null);
 update public.account_preferences set ui_locale='en-US' where user_id=doctor;
 insert into public.voice_jobs(consultation_id,kind,generation,segment_index) values(es,'transcribe',0,1),(es,'analyze',2,null);
 -- Un reintento no cambia el perfil de un trabajo existente.
 update public.voice_jobs set state='processing',attempts=1 where consultation_id in (es,en);
 update public.voice_jobs set state='queued' where consultation_id in (es,en);
end $$;
do $$ begin
 if has_function_privilege('authenticated','public.voice_job_metadata()','execute') then raise exception 'authenticated ejecuta el trigger'; end if;
 if not exists(select 1 from pg_trigger where tgrelid='public.voice_jobs'::regclass and tgname='voice_job_metadata'
  and tgfoid='public.voice_job_metadata()'::regprocedure) then raise exception 'voice_jobs no usa el trigger probado'; end if;
end $$;
select json_build_object('session', s.language, 'kind', j.kind, 'generation', j.generation, 'segment', j.segment_index,
 'model', j.model, 'prompt_version', j.prompt_version)
 from public.voice_jobs j join public.voice_sessions s using(consultation_id)
 where j.consultation_id in (select v::uuid from r) order by s.language, j.kind, j.generation, j.segment_index;
rollback;
`
const r = spawnSync("psql", [db, "-X", "-At", "-q"], { input: sql, encoding: "utf8" })
if (r.status !== 0) {
  console.error(r.stdout, r.stderr)
  process.exit(1)
}
const jobs = r.stdout.trim().split("\n").filter(Boolean).map((line) => JSON.parse(line))
assert.equal(jobs.length, 8, "ocho trabajos ficticios")
for (const job of jobs) {
  const expected = JOB_PROFILES[job.session][job.kind]
  assert.deepEqual({ model: job.model, prompt_version: job.prompt_version }, expected, JSON.stringify(job))
  const profile = job.kind === "transcribe" ? resolveTranscriptionProfile(job) : resolveAnalysisProfile(job)
  assert.equal(profile.language, job.session, "el worker usa el idioma de la sesión")
}
assert.deepEqual(JOB_PROFILES.es, { transcribe: { model: "gpt-4o-transcribe", prompt_version: "voice-consultation.v1" }, analyze: { model: "gpt-6.1-sol", prompt_version: "voice-consultation.v2" } }, "el español no cambia")
assert.deepEqual(JOB_PROFILES.en, { transcribe: { model: "gpt-4o-transcribe", prompt_version: "voice-consultation.en.v1" }, analyze: { model: "gpt-6.1-sol", prompt_version: "voice-consultation.en.v1" } })

// La prueba SQL anterior (tabla temporal sin consultation_id) sigue pasando con la función nueva.
const previous = spawnSync("psql", [db, "-X", "-q", "-f", "supabase/tests/voice_analysis_profiles.sql"], { encoding: "utf8" })
if (previous.status !== 0 || /FAIL|ERROR/.test(previous.stderr)) {
  console.error(previous.stdout, previous.stderr)
  process.exit(1)
}
console.log("✓ voice SQL: perfiles por idioma de la sesión (es: v1 + Sol/v2; en: en.v1), metadato inmutable, reintentos y prueba anterior (rollback).")
