// Real local Auth/Postgres/Storage. Only deliberate network loss/delay is injected.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"

const s = JSON.parse(
  fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"),
)
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const ok = (r) => {
  assert.ifError(r.error)
  return r.data
}
const svc = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const f = {
  hospitalA: randomUUID(),
  hospitalB: randomUUID(),
  patientA: randomUUID(),
  patientB: randomUUID(),
  accounts: {},
}
ok(
  await svc.from("hospitals").insert([
    { id: f.hospitalA, name: "Hospital CU09 Norte" },
    { id: f.hospitalB, name: "Hospital CU09 Sur" },
  ]),
)
async function account(key, role, hospital = f.hospitalA) {
  const email = `cu09-${key}-${randomUUID()}@example.invalid`,
    password = randomBytes(20).toString("hex")
  const user = ok(
    await svc.auth.admin.createUser({ email, password, email_confirm: true }),
  ).user
  if (role) {
    ok(
      await svc.from("staff_profiles").insert({
        user_id: user.id,
        hospital_id: hospital,
        role,
        name: `CU09 ${key}`,
        email,
      }),
    )
    if (role === "doctor")
      ok(
        await svc.from("doctors").insert({
          id: user.id,
          organization_id: hospital,
          name: `CU09 ${key}`,
          email,
          license_number: "TEST-CU09",
        }),
      )
  }
  const client = createClient(s.API_URL, s.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  ok(await client.auth.signInWithPassword({ email, password }))
  f.accounts[key] = { id: user.id, email, password }
  return { ...f.accounts[key], client }
}
const admin = await account("admin"),
  doctor = await account("doctor", "doctor"),
  doctorB = await account("doctorB", "doctor", f.hospitalB),
  owner = await account("owner"),
  carer = await account("carer")
await account("otherDoctor","doctor")
await account("secretary","secretary")
await account("stranger")
ok(
  await svc
    .from("admin_users")
    .insert({ user_id: admin.id, email: admin.email }),
)
ok(
  await svc.from("patients").insert([
    {
      id: f.patientA,
      doctor_id: doctor.id,
      hospital_id: f.hospitalA,
      full_name: "Alex Prueba",
      dni: `CU09-${randomUUID()}`,
      birth_date: "1980-02-03",
    },
    {
      id: f.patientB,
      doctor_id: doctorB.id,
      hospital_id: f.hospitalB,
      full_name: "Alex Prueba",
      dni: `CU09-${randomUUID()}`,
      birth_date: "1990-03-04",
    },
  ]),
)
async function membership(person, patient, hospital, role) {
  const token = randomBytes(32).toString("hex"),
    hash = createHash("sha256").update(token).digest("hex")
  const input = {
    operationId: randomUUID(),
    patientId: patient,
    hospitalId: hospital,
    email: person.email,
    name: `Cuenta CU09 ${Object.keys(f.accounts).find((k) => f.accounts[k].id === person.id)}`,
    role,
    ...(role === "patient"
      ? { identityVerified: true }
      : {
          relationship: "Familia",
          authorizedBy: "patient",
          authorizationReference: "Autorización ficticia local de CU09",
        }),
  }
  const invited = ok(
    await svc.rpc("care_admin_command", {
      p_actor: admin.id,
      p_command: { kind: "invite", input },
      p_token_hash: hash,
    }),
  )
  assert.equal(invited.status, 200)
  const accepted = ok(
    await svc.rpc("care_accept", { p_hash: hash, p_user: person.id }),
  )
  assert.equal(accepted.status, 200)
  return accepted
}
const mOwner = await membership(owner, f.patientA, f.hospitalA, "patient"),
  mCarer = await membership(carer, f.patientA, f.hospitalA, "caregiver"),
  mOther = await membership(owner, f.patientB, f.hospitalB, "caregiver")
await membership(doctor, f.patientA, f.hospitalA, "caregiver")
await membership(admin, f.patientA, f.hospitalA, "caregiver")
const zero = await account("zero")
const mZero = await membership(zero, f.patientA, f.hospitalA, "caregiver")
ok(await svc.rpc("care_admin_command", {p_actor:admin.id,p_command:{kind:"revoke_membership",operationId:randomUUID(),membershipId:mZero.membershipId},p_token_hash:null}))
f.circleA = mOwner.circleId
f.circleB = mOther.circleId
f.carerMembershipId = mCarer.membershipId
f.ownerMembershipId = mOwner.membershipId
const fixtureOut=process.env.CU09_FIXTURE || "/tmp/cu09-fixtures.json"
assert(fixtureOut.startsWith("/tmp/cu09-") && fixtureOut.endsWith(".json"))
fs.writeFileSync(fixtureOut, JSON.stringify(f, null, 2), {
  mode: 0o600,
})

console.log("CU09 new fictitious local accounts and circles ready; credentials remain private in /tmp")
