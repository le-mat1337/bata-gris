// Invitaciones de personal contra el Supabase local: una invitación vencida no impide volver a invitar.
// Crea sus filas con un mail .invalid propio y las borra al terminar; no toca otras invitaciones.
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
const { createInvitation } = load("lib/admin/invitations.ts")
const db = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })

const email = `reinvitar-${Date.now()}@example.invalid`
const { data: admin } = await db.from("admin_users").select("user_id").limit(1).single()
const { data: hospital } = await db.from("hospitals").select("id").eq("active", true).limit(1).single()
assert(admin && hospital, "Faltan un admin y un hospital activo locales")
const input = { email, name: "Médica Reinvitada", licenseNumber: "MP-0001", hospitalId: hospital.id, role: "doctor" }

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
} finally {
  const { data: rows } = await db.from("doctor_invitations").select("id").eq("email", email)
  const ids = (rows ?? []).map((r) => r.id)
  if (ids.length) {
    await db.from("admin_audit_logs").delete().in("target_invitation_id", ids)
    await db.from("doctor_invitations").delete().in("id", ids)
  }
}
console.log("check-admin-invitations: ok")
