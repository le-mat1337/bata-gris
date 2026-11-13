// Prueba SQL de ADR-042 contra la base LOCAL (55322), todo dentro de una transacción que se deshace al final:
// - account_locale: lee/fija el idioma propio, copia a app_metadata, rechaza idiomas no admitidos y anónimos;
// - la voz del cuidado sigue el idioma efectivo y conserva la variante vos/tú;
// - account_locale_init: solo service_role y solo si la cuenta no eligió idioma;
// - voice_sessions.language: lo fija el trigger al crear la sesión y no cambia después; el borrador inicial de una
//   sesión en inglés guarda «Insufficient information» y el de español no cambia.
import { spawnSync } from "node:child_process"
import assert from "node:assert/strict"

const db = process.env.LOCAL_DB_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
assert.match(db, /@(127\.0\.0\.1|localhost):\d+\//, "Solo base local")

const sql = String.raw`
\set ON_ERROR_STOP 1
begin;
create temp table r(k text primary key, v text) on commit drop;
grant all on r to authenticated, service_role;
do $$
declare doctor uuid; carer uuid; fresh uuid; hospital uuid; c uuid := gen_random_uuid(); res jsonb;
begin
 select d.id, s.hospital_id into doctor, hospital from public.doctors d join public.staff_profiles s on s.user_id=d.id
  where d.deactivated_at is null and not exists(select 1 from public.account_preferences p where p.user_id=d.id) limit 1;
 select cp.user_id into carer from public.care_profiles cp join public.care_assist_preferences a on a.actor_id=cp.user_id
  where a.locale='es-MX' and public.care_account_enabled(cp.user_id) limit 1;
 select cp.user_id into fresh from public.care_profiles cp where public.care_account_enabled(cp.user_id)
  and not exists(select 1 from public.care_assist_preferences a where a.actor_id=cp.user_id)
  and not exists(select 1 from public.account_preferences p where p.user_id=cp.user_id) limit 1;
 if doctor is null or carer is null or fresh is null then raise exception 'faltan datos ficticios locales'; end if;
 insert into r values('doctor',doctor),('carer',carer),('fresh',fresh),('hospital',hospital),('consultation',c);
end $$;

-- Anónimo: no lee ni escribe.
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
do $$ begin
 begin perform public.account_locale('en-US'); raise exception 'anon pudo ejecutar';
 exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Médico: fija inglés; un idioma no admitido no cambia nada.
select set_config('request.jwt.claims', json_build_object('sub',(select v from r where k='doctor'),'role','authenticated')::text, true);
set local role authenticated;
do $$ declare res jsonb; begin
 res := public.account_locale(null); if res->>'locale' is not null then raise exception 'sin preferencia debía ser null: %', res; end if;
 res := public.account_locale('en-US'); if res->>'locale' <> 'en-US' then raise exception 'no fijó en-US: %', res; end if;
 res := public.account_locale('fr-FR'); if res is not null then raise exception 'aceptó fr-FR'; end if;
 res := public.account_locale(null); if res->>'locale' <> 'en-US' then raise exception 'fr-FR cambió el idioma'; end if;
 begin perform 1 from public.account_preferences; raise exception 'authenticated lee la tabla directo';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if (select raw_app_meta_data->>'ui_locale' from auth.users where id=(select v::uuid from r where k='doctor')) <> 'en-US'
  then raise exception 'app_metadata no se copió'; end if;
end $$;

-- La consulta nueva del médico queda en inglés y no cambia después.
insert into public.consultations(id,doctor_id,hospital_id) select (select v::uuid from r where k='consultation'),(select v::uuid from r where k='doctor'),(select v::uuid from r where k='hospital');
insert into public.voice_sessions(consultation_id,doctor_id,document,language)
 select (select v::uuid from r where k='consultation'),(select v::uuid from r where k='doctor'),public.voice_empty(),'es';
do $$ begin
 if (select language from public.voice_sessions where consultation_id=(select v::uuid from r where k='consultation')) <> 'en'
  then raise exception 'la sesión no tomó el idioma del médico'; end if;
 if (select document#>>'{triage,rationale}' from public.voice_sessions where consultation_id=(select v::uuid from r where k='consultation')) <> 'Insufficient information'
  then raise exception 'el borrador inicial en inglés quedó con el fundamento en español'; end if;
 if public.voice_empty()#>>'{triage,rationale}' <> 'Información insuficiente' then raise exception 'cambió el borrador en español'; end if;
 update public.voice_sessions set language='es' where consultation_id=(select v::uuid from r where k='consultation');
 if (select language from public.voice_sessions where consultation_id=(select v::uuid from r where k='consultation')) <> 'en'
  then raise exception 'el idioma de la sesión cambió'; end if;
end $$;

-- Cuidado con variante es-MX: inglés pisa el idioma efectivo pero conserva la variante; volver al español la restaura.
select set_config('request.jwt.claims', json_build_object('sub',(select v from r where k='carer'),'role','authenticated')::text, true);
set local role authenticated;
do $$ declare res jsonb; begin
 perform public.account_locale('en-US');
 res := public.care_assist_preference(null);
 if res->>'locale' <> 'en-US' or res->>'variant' <> 'es-MX' then raise exception 'voz en inglés: %', res; end if;
 res := public.care_assist_preference('es-ES');
 if res->>'locale' <> 'en-US' or res->>'variant' <> 'es-ES' then raise exception 'variante con interfaz en inglés: %', res; end if;
 if public.care_assist_preference('en-US') is not null then raise exception 'la variante aceptó en-US'; end if;
 perform public.account_locale('es-AR');
 res := public.care_assist_preference(null);
 if res->>'locale' <> 'es-ES' or res->>'variant' <> 'es-ES' then raise exception 'volver al español: %', res; end if;
end $$;
reset role;

-- Cuidado sin fila de voz: el idioma de la cuenta crea el idioma efectivo para los avisos.
select set_config('request.jwt.claims', json_build_object('sub',(select v from r where k='fresh'),'role','authenticated')::text, true);
set local role authenticated;
do $$ begin
 begin perform public.account_locale_init((select v::uuid from r where k='fresh'),'en-US'); raise exception 'authenticated usó account_locale_init';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
do $$ begin
 if not public.account_locale_init((select v::uuid from r where k='fresh'),'en-US') then raise exception 'init no aplicó'; end if;
 if public.account_locale_init((select v::uuid from r where k='fresh'),'es-AR') then raise exception 'init pisó una elección'; end if;
end $$;
reset role;
do $$ begin
 if (select locale from public.care_assist_preferences where actor_id=(select v::uuid from r where k='fresh')) <> 'en-US'
  then raise exception 'los avisos no quedaron en inglés'; end if;
end $$;
select 'OK';
rollback;
`
const r = spawnSync("psql", [db, "-X", "-At", "-q"], { input: sql, encoding: "utf8" })
if (r.status !== 0 || !r.stdout.includes("OK")) {
  console.error(r.stdout, r.stderr)
  process.exit(1)
}
console.log("✓ i18n SQL: idioma por cuenta, app_metadata, voz del cuidado, init y idioma de la consulta (sin cambios: rollback).")
