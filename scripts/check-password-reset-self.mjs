// «¿Olvidaste tu contraseña?» (ADR-034) contra el Supabase local: `self_password_reset` crea el enlace
// de recuperación del personal activo o de la cuenta de cuidado con acceso, con `created_by` nulo,
// revoca el pendiente anterior, limita a 3 pedidos por mail y por día, y no la puede llamar `anon`.
// Crea sus cuentas `self-reset-*` y las borra al terminar.
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"

const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const db = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const tag = randomUUID().slice(0, 8)
const mail = (who) => `self-reset-${who}-${tag}@example.test`
const hash = () => randomBytes(32).toString("hex")
let hospital

const ask = async (email) => {
  const { data, error } = await db.rpc("self_password_reset", { p_mail: email, p_token_hash: hash() })
  assert.ifError(error)
  return data
}
async function account(who) {
  const { data, error } = await db.auth.admin.createUser({ email: mail(who), password: randomBytes(12).toString("hex"), email_confirm: true })
  assert.ifError(error)
  return data.user.id
}

try {
  hospital = (await db.from("hospitals").insert({ name: `Centro self-reset ${tag}` }).select("id").single()).data.id
  const staff = await account("medica")
  const off = await account("baja")
  for (const [id, who, deactivated] of [[staff, "medica", null], [off, "baja", new Date().toISOString()]])
    assert.ifError((await db.from("staff_profiles").insert({ user_id: id, hospital_id: hospital, role: "secretary", name: `Persona ${who}`, email: mail(who), deactivated_at: deactivated })).error)

  // Cuidado: perfil y una persona propia (CU-11) para que la cuenta tenga acceso.
  const carer = await account("cuida")
  assert.ifError((await db.from("care_profiles").insert({ user_id: carer, name: "Cuidadora Prueba" })).error)
  const password = randomBytes(12).toString("hex")
  assert.ifError((await db.auth.admin.updateUserById(carer, { password })).error)
  const session = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
  assert.ifError((await session.auth.signInWithPassword({ email: mail("cuida"), password })).error)
  const created = await session.rpc("care_personal_create", {
    p_command: { kind: "personal_create", operationId: randomUUID(), name: "Mamá Prueba", relationship: "Hija", birthDate: null, conditions: [], conditionOther: null },
  })
  assert.equal(created.data?.status, 200, JSON.stringify(created.data ?? created.error))
  assert.match(created.data.circleId, /^[0-9a-f-]{36}$/, "La cuenta queda con una persona propia")

  // anon y authenticated no pueden llamar la RPC: el resultado revelaría si el mail tiene cuenta.
  const anon = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
  assert((await anon.rpc("self_password_reset", { p_mail: mail("medica"), p_token_hash: hash() })).error, "anon no la ejecuta")
  assert((await session.rpc("self_password_reset", { p_mail: mail("medica"), p_token_hash: hash() })).error, "una sesión no la ejecuta")

  // Personal activo: enlace nuevo, pedido por la persona, y el anterior queda revocado.
  const first = await ask(mail("medica").toUpperCase())
  assert.equal(first.kind, "staff"); assert.equal(first.name, "Persona medica")
  const second = await ask(mail("medica"))
  assert.equal(second.kind, "staff")
  const { data: resets } = await db.from("password_reset_requests").select("status, created_by").eq("doctor_id", staff).order("created_at")
  assert.deepEqual(resets.map((r) => [r.status, r.created_by]), [["revoked", null], ["pending", null]])
  const { data: audit } = await db.from("admin_audit_logs").select("action, actor_id").eq("target_user_id", staff)
  assert(audit.length === 2 && audit.every((a) => a.action === "password_reset_created" && a.actor_id === staff))
  await ask(mail("medica"))
  assert.equal((await ask(mail("medica"))).status, 429, "Cuarto pedido del día")

  // Desactivado o inexistente: misma respuesta y ninguna fila.
  assert.deepEqual(await ask(mail("baja")), { status: 200 })
  assert.equal((await db.from("password_reset_requests").select("id").eq("doctor_id", off)).data.length, 0)
  assert.deepEqual(await ask(mail("nadie")), { status: 200 })
  assert.equal((await ask("no-es-un-mail")).status, 400)

  // Cuidado con acceso: recuperación de cuidado y auditoría propia.
  const care = await ask(mail("cuida"))
  assert.equal(care.kind, "care"); assert.equal(care.name, "Cuidadora Prueba")
  const { data: careResets } = await db.from("care_password_resets").select("status, created_by").eq("user_id", carer)
  assert.deepEqual(careResets.map((r) => [r.status, r.created_by]), [["pending", null]])
  // Con una recuperación en curso no se reemplaza.
  await db.from("care_password_resets").update({ status: "processing", processing_at: new Date().toISOString() }).eq("user_id", carer)
  assert.deepEqual(await ask(mail("cuida")), { status: 200 })
  assert.equal((await db.from("care_password_resets").select("id").eq("user_id", carer)).data.length, 1)

  // La tabla de límites guarda solo el hash del mail, y ni el service role la lee directo.
  const h = createHash("sha256").update(mail("medica")).digest("hex")
  const stored = execFileSync("psql", [settings.DB_URL, "-Atc", `select count(*) from public.password_reset_asks where mail_hash='${h}'`]).toString().trim()
  assert.equal(stored, "3", "Los tres pedidos aceptados de la médica, por hash; el cuarto no cuenta")
  assert((await db.from("password_reset_asks").select("id").limit(1)).error, "Sin acceso directo")
  console.log("check-password-reset-self: ok")
} finally {
  cleanup(`self-reset-%-${tag}@example.test`)
}

/** Borra las cuentas de prueba y todo lo que cuelga de ellas; el círculo propio es inmutable, de ahí la réplica. */
export function cleanup(pattern) {
  execFileSync("psql", [settings.DB_URL, "-v", "ON_ERROR_STOP=1", "-qc", `begin; set local session_replication_role=replica;
create temp table gone on commit drop as select id from auth.users where email like '${pattern.replace(/'/g, "")}';
create temp table circles on commit drop as select id from public.care_circles where created_by in (select id from gone);
do $$ declare t record; begin
 for t in select table_name from information_schema.columns where table_schema='public' and column_name='circle_id' and table_name<>'care_circles' loop
  execute format('delete from public.%I where circle_id in (select id from circles)', t.table_name); end loop;
 for t in select table_name, column_name from information_schema.columns c join information_schema.tables using(table_schema,table_name)
  where c.table_schema='public' and table_type='BASE TABLE' and column_name in ('user_id','actor_id','doctor_id','created_by','target_user_id') loop
  execute format('delete from public.%I where %I in (select id from gone)', t.table_name, t.column_name); end loop;
end $$;
delete from public.care_circles where id in (select id from circles);
delete from public.hospitals h where name like 'Centro self-reset %' and not exists(select 1 from public.staff_profiles s where s.hospital_id=h.id);
delete from auth.users where id in (select id from gone);
commit;`], { stdio: "pipe" })
}
