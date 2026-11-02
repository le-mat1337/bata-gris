// Invitaciones de personal contra el Supabase local: reinvitar tras un vencimiento, centro nuevo
// desde la invitación, matrícula opcional (la aceptación deja la matrícula vacía) y «Reenviar».
// Crea sus filas con mails .invalid propios y las borra al terminar; no toca otras invitaciones.
import assert from "node:assert/strict"
import Module from "node:module"
import { createClient } from "@supabase/supabase-js"
import { load } from "./lib/load-ts.mjs"
import { localTestSettings } from "./lib/local-test-settings.mjs"

const settings = localTestSettings()
process.env.NEXT_PUBLIC_SUPABASE_URL = settings.API_URL
process.env.SUPABASE_SERVICE_ROLE_KEY = settings.SERVICE_ROLE_KEY
const loadModule = Module._load
Module._load = function (request, ...rest) {
  return request === "server-only" ? {} : loadModule.call(this, request, ...rest)
}
const { createInvitation, renewInvitation, acceptInvitation } = load("lib/admin/invitations.ts")
const { createInvitationSchema } = load("lib/schemas/admin.ts")
const db = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const stamp = Date.now()
const email = `reinvitar-${stamp}@example.invalid`
const newCenterEmail = `centro-nuevo-${stamp}@example.invalid`
const centerName = `Consultorio de prueba ${stamp}`
const { data: admin } = await db.from("admin_users").select("user_id").limit(1).single()
const { data: hospital } = await db.from("hospitals").select("id").eq("active", true).limit(1).single()
assert(admin && hospital, "Faltan un admin y un hospital activo locales")
const input = { email, name: "Médica Reinvitada", licenseNumber: "MP-0001", hospitalId: hospital.id, role: "doctor" }
let acceptedUser = null

// Contrato: un hospital existente o un centro nuevo, nunca los dos ni ninguno; matrícula opcional.
const base = { email: "a@example.invalid", name: "Ana Prueba", role: "doctor" }
assert(createInvitationSchema.safeParse({ ...base, hospitalId: hospital.id }).success, "Médico sin matrícula")
assert(createInvitationSchema.safeParse({ ...base, hospitalName: "Consultorio Ana" }).success, "Centro nuevo")
assert(!createInvitationSchema.safeParse(base).success, "Sin hospital ni centro")
assert(!createInvitationSchema.safeParse({ ...base, hospitalId: hospital.id, hospitalName: "Otro" }).success, "Hospital y centro a la vez")
assert(!createInvitationSchema.safeParse({ ...base, hospitalId: hospital.id, licenseNumber: "M" }).success, "Matrícula de un carácter")

try {
  const first = await createInvitation(input, admin.user_id)
  assert.equal(first.ok, true, "Primera invitación")
  assert.equal((await createInvitation(input, admin.user_id)).reason, "duplicate_pending", "Una pendiente vigente sigue bloqueando")

  // Vence sin que nadie la abra: el estado en la base queda 'pending'.
  await db.from("doctor_invitations").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", first.invitation.id)
  const second = await createInvitation(input, admin.user_id)
  assert.equal(second.ok, true, `Reinvitar después del vencimiento: ${second.reason ?? ""}`)
  assert.notEqual(second.rawToken, first.rawToken)

  const { data: rows } = await db.from("doctor_invitations").select("id, status").eq("email", email)
  assert.equal(rows.find((r) => r.id === first.invitation.id).status, "expired", "La vencida queda marcada como vencida")
  assert.equal(rows.find((r) => r.id === second.invitation.id).status, "pending")

  // «Reenviar»: la pendiente se revoca y nace otra con los mismos datos y otro token.
  const renewed = await renewInvitation(second.invitation.id, admin.user_id)
  assert.equal(renewed.ok, true, `Reenviar: ${renewed.reason ?? ""}`)
  assert.notEqual(renewed.rawToken, second.rawToken)
  const { data: afterRenew } = await db.from("doctor_invitations").select("id, status, name, license_number, hospital_id, staff_role").eq("email", email)
  assert.equal(afterRenew.find((r) => r.id === second.invitation.id).status, "revoked", "La anterior queda revocada")
  const fresh = afterRenew.find((r) => r.id === renewed.invitation.id)
  assert.deepEqual(
    { status: fresh.status, name: fresh.name, license: fresh.license_number, hospital: fresh.hospital_id, role: fresh.staff_role },
    { status: "pending", name: input.name, license: input.licenseNumber, hospital: hospital.id, role: "doctor" },
  )
  // Reenviar una revocada también sirve («Invitar de nuevo»), pero no si ya hay otra pendiente.
  assert.equal((await renewInvitation(second.invitation.id, admin.user_id)).reason, "duplicate_pending")

  // Centro nuevo desde la invitación, sin matrícula.
  const centered = await createInvitation({ email: newCenterEmail, name: "Médico Sin Matrícula", licenseNumber: "", hospitalName: centerName, role: "doctor" }, admin.user_id)
  assert.equal(centered.ok, true, `Centro nuevo: ${centered.reason ?? ""}`)
  const { data: center } = await db.from("hospitals").select("id, name, active").eq("id", centered.invitation.hospital_id).single()
  assert.deepEqual({ name: center.name, active: center.active }, { name: centerName, active: true })
  const { data: centerAudit } = await db.from("hospital_audit").select("action").eq("hospital_id", center.id)
  assert(centerAudit.some((a) => a.action === "hospital_created"), "La creación del centro queda auditada")
  // Una segunda invitación pendiente para el mismo mail no deja otro centro vacío.
  const { count: before } = await db.from("hospitals").select("id", { count: "exact", head: true }).ilike("name", centerName)
  assert.equal((await createInvitation({ email: newCenterEmail, name: "Otro", licenseNumber: "", hospitalName: centerName, role: "doctor" }, admin.user_id)).reason, "duplicate_pending")
  const { count: afterDup } = await db.from("hospitals").select("id", { count: "exact", head: true }).ilike("name", centerName)
  assert.equal(afterDup, before, "Sin centros huérfanos")

  // Aceptar sin matrícula: la cuenta nace con matrícula vacía (el layout la manda a /profile).
  assert.deepEqual(await acceptInvitation(centered.rawToken, "ocho-car"), { ok: true }, "Aceptar con contraseña de 8 y sin matrícula")
  const { data: account } = await db.from("staff_profiles").select("user_id, hospital_id, role").eq("email", newCenterEmail).single()
  acceptedUser = account.user_id
  assert.deepEqual({ hospital: account.hospital_id, role: account.role }, { hospital: center.id, role: "doctor" })
  const { data: doctor } = await db.from("doctors").select("license_number, organization_id").eq("id", acceptedUser).single()
  assert.deepEqual(doctor, { license_number: "", organization_id: center.id })
} finally {
  if (acceptedUser) {
    await db.from("doctors").delete().eq("id", acceptedUser)
    await db.from("staff_profiles").delete().eq("user_id", acceptedUser)
    await db.from("hospital_audit").delete().eq("actor_id", acceptedUser)
  }
  const { data: rows } = await db.from("doctor_invitations").select("id, hospital_id").in("email", [email, newCenterEmail])
  const ids = (rows ?? []).map((r) => r.id)
  if (ids.length) {
    await db.from("admin_audit_logs").delete().in("target_invitation_id", ids)
    await db.from("doctor_invitations").delete().in("id", ids)
  }
  if (acceptedUser) await db.auth.admin.deleteUser(acceptedUser)
  const { data: centers } = await db.from("hospitals").select("id").ilike("name", centerName)
  for (const c of centers ?? []) {
    await db.from("hospital_audit").delete().eq("hospital_id", c.id)
    await db.from("hospitals").delete().eq("id", c.id)
  }
}
console.log("check-admin-invitations: ok")
