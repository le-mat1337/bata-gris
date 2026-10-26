// Fixtures ficticias de CU-10 en Supabase LOCAL (127.0.0.1:55321): hospital, médico, administración,
// Alex Prueba (titular con cuenta) y Camila Prueba (cuida a Alex). Escribe /tmp/cu10-fixtures.json (0600).
// Nunca toca bases remotas ni borra datos existentes; cada corrida crea fixtures nuevas.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"

export const FIXTURES = "/tmp/cu10-fixtures.json"
export function status() {
  const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
  assert.equal(s.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
  return s
}
const ok = (r) => {
  assert.ifError(r.error)
  return r.data
}
export function service() {
  const s = status()
  return createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
}
export async function createFixtures() {
  const svc = service()
  const tag = randomUUID().slice(0, 8)
  const f = { tag, hospital: randomUUID(), alex: randomUUID(), accounts: {} }
  ok(await svc.from("hospitals").insert({ id: f.hospital, name: `Hospital CU-10 ${tag}` }))
  async function account(key, name, role) {
    const email = `cu10-${key}-${tag}@example.invalid`,
      password = randomBytes(18).toString("hex")
    const user = ok(await svc.auth.admin.createUser({ email, password, email_confirm: true })).user
    if (role) {
      ok(await svc.from("staff_profiles").insert({ user_id: user.id, hospital_id: f.hospital, role, name, email }))
      if (role === "doctor") ok(await svc.from("doctors").insert({ id: user.id, organization_id: f.hospital, name, email, license_number: "CU10-TEST" }))
    }
    f.accounts[key] = { id: user.id, email, password, name }
    return f.accounts[key]
  }
  const admin = await account("admin", "Admin CU-10")
  const doctor = await account("doctor", "Dra. Ficticia CU-10", "doctor")
  await account("alex", "Alex Prueba")
  await account("camila", "Camila Prueba")
  ok(await svc.from("admin_users").insert({ user_id: admin.id, email: admin.email }))
  ok(await svc.from("patients").insert({ id: f.alex, doctor_id: doctor.id, hospital_id: f.hospital, full_name: "Alex Prueba", dni: `CU10-${randomUUID()}`, birth_date: "1950-04-02" }))
  async function invite(key, role) {
    const token = randomBytes(32).toString("base64url"),
      hash = createHash("sha256").update(token).digest("hex")
    const input = { operationId: randomUUID(), patientId: f.alex, hospitalId: f.hospital, email: f.accounts[key].email, name: f.accounts[key].name, role, ...(role === "patient" ? { identityVerified: true } : { relationship: "Hija", authorizedBy: "patient", authorizationReference: "Autorización ficticia CU-10" }) }
    const r = ok(await svc.rpc("care_admin_command", { p_actor: admin.id, p_command: { kind: "invite", input }, p_token_hash: hash }))
    assert.equal(r.status, 200, JSON.stringify(r))
    const a = ok(await svc.rpc("care_accept", { p_hash: hash, p_user: f.accounts[key].id }))
    assert.equal(a.status, 200, JSON.stringify(a))
    f.circle = r.circleId
  }
  await invite("alex", "patient")
  await invite("camila", "caregiver")
  fs.writeFileSync(FIXTURES, JSON.stringify(f, null, 2), { mode: 0o600 })
  return f
}
export function loadFixtures() {
  return JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
}
