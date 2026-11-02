// Invitación al portal de cuidado sin ficha (ADR-034) contra el Supabase local: solo administración
// invita, una pendiente por mail, «Reenviar» reemplaza, una cuenta de cuidado existente no se
// reinvita, aceptar crea solo el perfil (sin vínculos) y el mismo enlace /invite/care/<token> se
// resuelve con lib/care/invitations.ts. Crea sus cuentas `cuenta-cuidado-*` y las borra al terminar.
import assert from "node:assert/strict"
import Module from "node:module"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { load } from "./lib/load-ts.mjs"
import { localTestSettings } from "./lib/local-test-settings.mjs"

const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
process.env.NEXT_PUBLIC_SUPABASE_URL = settings.API_URL
process.env.SUPABASE_SERVICE_ROLE_KEY = settings.SERVICE_ROLE_KEY
const loadModule = Module._load
Module._load = function (request, ...rest) {
  return request === "server-only" ? {} : loadModule.call(this, request, ...rest)
}
const { careInvitation, acceptCareInvitation } = load("lib/care/invitations.ts")
const { generateInviteToken, hashInviteToken } = load("lib/admin/tokens.ts")
const c = load("lib/care/contracts.ts")
const db = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const tag = randomUUID().slice(0, 8)
const mail = (who) => `cuenta-cuidado-${who}-${tag}@example.test`
let admin

const invite = async (email, replace = false, actor = admin) => {
  const token = generateInviteToken()
  const { data, error } = await db.rpc("care_account_invite", { p_actor: actor, p_email: email, p_name: "Ana Cuidadora", p_token_hash: hashInviteToken(token), p_replace: replace })
  assert.ifError(error)
  return { ...data, token }
}
async function user(who) {
  const { data, error } = await db.auth.admin.createUser({ email: mail(who), password: randomBytes(12).toString("hex"), email_confirm: true })
  assert.ifError(error)
  return data.user.id
}

// Contrato del comando.
const base = { kind: "invite_account", operationId: randomUUID(), email: " Ana@Example.test ", name: " Ana " }
assert.deepEqual(c.careCommandSchema.parse(base), { ...base, email: "ana@example.test", name: "Ana", replace: false })
assert(!c.careCommandSchema.safeParse({ ...base, name: "A" }).success)
assert(!c.careCommandSchema.safeParse({ ...base, patientId: randomUUID() }).success, "Sin ficha ni hospital")
assert(c.careCommandSchema.safeParse({ kind: "revoke_account_invitation", operationId: randomUUID(), invitationId: randomUUID() }).success)

try {
  admin = await user("admin")
  assert.ifError((await db.from("admin_users").insert({ user_id: admin, email: mail("admin") })).error)
  const stranger = await user("otra")

  // Solo administración; datos válidos.
  assert.equal((await invite(mail("ana"), false, stranger)).status, 404)
  assert.equal((await invite("no-es-mail")).status, 400)

  const first = await invite(mail("ana"))
  assert.equal(first.status, 200)
  assert.equal((await invite(mail("ana"))).code, "pending_invitation", "Una pendiente por mail")
  const replaced = await invite(mail("ana"), true)
  assert.equal(replaced.status, 200, "Reenviar reemplaza")
  const { data: rows } = await db.from("care_account_invitations").select("id, status").eq("email", mail("ana"))
  assert.deepEqual(rows.map((r) => r.status).sort(), ["pending", "revoked"])

  // El enlace viejo ya no sirve; el nuevo se resuelve por el mismo camino que las invitaciones de círculo.
  assert.equal(await careInvitation(first.token), null)
  assert.deepEqual(await careInvitation(replaced.token), { email: mail("ana"), status: "pending" })

  // Otra cuenta no puede aceptarla.
  assert.equal(await acceptCareInvitation(replaced.token, stranger), false)
  assert.equal((await db.rpc("care_account_accept", { p_hash: hashInviteToken(replaced.token), p_user: stranger })).data.code, "wrong_account")

  // Aceptar crea solo el perfil de cuidado, sin vínculos; repetir es idempotente.
  const ana = await user("ana")
  assert.equal(await acceptCareInvitation(replaced.token, ana), true)
  assert.equal(await acceptCareInvitation(replaced.token, ana), true, "Reintento seguro")
  assert.deepEqual((await db.from("care_profiles").select("name").eq("user_id", ana).single()).data, { name: "Ana Cuidadora" })
  assert.equal((await db.from("care_memberships").select("id").eq("user_id", ana)).data.length, 0)
  assert.deepEqual(await careInvitation(replaced.token), { email: mail("ana"), status: "accepted" })

  // Con cuenta de cuidado no se reinvita; una aceptada no se revoca.
  assert.equal((await invite(mail("ana"))).code, "active_account")
  const accepted = rows.find((r) => r.status === "pending").id
  assert.equal((await db.rpc("care_account_revoke", { p_actor: admin, p_id: accepted })).data.code, "already_accepted")

  // Revocar una pendiente; el enlace deja de servir.
  const other = await invite(mail("beto"))
  const { data: beto } = await db.from("care_account_invitations").select("id").eq("email", mail("beto")).single()
  assert.equal((await db.rpc("care_account_revoke", { p_actor: stranger, p_id: beto.id })).data.status, 404, "Solo administración revoca")
  assert.equal((await db.rpc("care_account_revoke", { p_actor: admin, p_id: beto.id })).data.status, 200)
  assert.equal(await careInvitation(other.token), null)

  // Las RPC no están expuestas a anon.
  const anon = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
  assert((await anon.rpc("care_account_invitation_info", { p_hash: hashInviteToken(other.token) })).error)
  console.log("check-care-account-invites: ok")
} finally {
  execFileSync("psql", [settings.DB_URL, "-v", "ON_ERROR_STOP=1", "-qc", `begin; set local session_replication_role=replica;
create temp table gone on commit drop as select id from auth.users where email like 'cuenta-cuidado-%-${tag}@example.test';
delete from public.care_account_invitations where email like 'cuenta-cuidado-%-${tag}@example.test';
do $$ declare t record; begin
 for t in select table_name, column_name from information_schema.columns c join information_schema.tables using(table_schema,table_name)
  where c.table_schema='public' and table_type='BASE TABLE' and column_name in ('user_id','actor_id','created_by','target_user_id') loop
  execute format('delete from public.%I where %I in (select id from gone)', t.table_name, t.column_name); end loop;
end $$;
delete from auth.users where id in (select id from gone);
commit;`], { stdio: "pipe" })
}
