// SQL de los avisos de la cuenta (C2b, ADR-041) con rollback: preferencias, generación con reloj controlado, reserva,
// autorización, cierre, motivos, permisos y retención. Solo Postgres local. Uso: npm run test:care:avisos:sql
import { spawn, spawnSync } from "node:child_process"
import assert from "node:assert/strict"
const db = process.env.CARE_SQL_URL || "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const url = new URL(db)
assert(["127.0.0.1", "localhost"].includes(url.hostname) && ["55322", "55722"].includes(url.port), "Solo Postgres local de pruebas")
const r = spawnSync("psql", [db, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", "supabase/tests/care_notices.sql"], { stdio: "inherit" })
if (r.status !== 0) process.exit(r.status ?? 1)

// Bloqueos, con dos sesiones y fixtures confirmadas que se borran al final: la generación no espera un dispositivo que
// otro proceso tiene tomado (un cierre de envío lo bloquea FOR UPDATE antes del trabajo). Esperarlo puede cerrar un ciclo
// con ese cierre y abortar el cron entero, también los recordatorios de CU-06 (mismo criterio que 202610160005).
const U = "95000000-0000-4000-8000-0000000000f1", D = "95000000-0000-4000-8000-0000000000f2"
const psql = (sql, extra = []) => spawnSync("psql", [db, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", ...extra], { input: sql, encoding: "utf8" })
const limpiar = () => psql(`delete from public.care_notice_jobs where actor_id='${U}'; delete from public.care_notice_preferences where actor_id='${U}';
 delete from public.care_reminder_devices where id='${D}'; delete from public.care_reminder_accounts where actor_id='${U}';
 delete from public.care_profiles where user_id='${U}'; delete from auth.users where id='${U}';`)
limpiar()
try {
  const f = psql(`insert into auth.users(id,email) values('${U}','c2b-locks@example.invalid');
   insert into public.care_profiles(user_id,name) values('${U}','Bloqueos C2b');
   insert into public.care_reminder_accounts values('${U}',true,1,now()-interval '1 hour');
   insert into public.care_reminder_devices(id,actor_id,binding_hash,endpoint_hash,endpoint,p256dh,auth_key,public_key,name,enabled,since)
    values('${D}','${U}',repeat('c',64),repeat('d',64),'https://fcm.googleapis.com/fcm/send/c2blocks',repeat('a',87),repeat('b',22),'x','Bloqueos',true,now()-interval '1 hour');
   insert into public.care_notice_preferences(actor_id,version,dia,dia_hora,semana,semana_dia,semana_hora,zona,devices,since)
    values('${U}',1,true,'08:00',false,0,'20:00','UTC',array['${D}']::uuid[],now()-interval '1 hour');`)
  assert.equal(f.status, 0, f.stderr)
  const tomado = spawn("psql", [db, "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], { stdio: ["pipe", "ignore", "pipe"] })
  tomado.stdin.end(`begin; select 1 from public.care_reminder_devices where id='${D}' for update; select pg_sleep(4); rollback;`)
  await new Promise((res) => setTimeout(res, 800))
  const g = psql("set statement_timeout='2s'; select public.care_notice_materialize(now()+interval '1 minute');")
  assert.equal(g.status, 0, `La generación esperó al dispositivo tomado: ${g.stderr}`)
  await new Promise((res) => tomado.once("exit", res))
  // Suelto el dispositivo, la generación siguiente lo programa.
  psql(`update public.care_notice_preferences set generated_at=null where actor_id='${U}'`)
  assert.equal(psql("select public.care_notice_materialize(now()+interval '1 minute');").status, 0)
  assert(Number(psql(`select count(*) from public.care_notice_jobs where actor_id='${U}'`).stdout) > 0, "sin el bloqueo se programa")
} finally { limpiar() }
console.log("check-care-avisos-sql: ok (con bloqueos)")
