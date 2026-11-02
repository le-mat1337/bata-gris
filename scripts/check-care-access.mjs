import assert from "node:assert/strict"
import fs from "node:fs"
import { load } from "./lib/load-ts.mjs"
const c = load("lib/care/contracts.ts"),
  t = load("lib/admin/tokens.ts")
const id = "94000000-0000-4000-8000-000000000001"
const invite = {
  operationId: id,
  patientId: id,
  hospitalId: id,
  email: "  TEST+alias@Example.Invalid ",
  name: "Prueba Ficticia",
  role: "patient",
  identityVerified: true,
}
assert.equal(c.careInviteInputSchema.parse(invite).email, "test+alias@example.invalid")
for (const extra of [
  { actorId: id },
  { userId: id },
  { permissions: ["clinical"] },
  { expiresAt: "tomorrow" },
])
  assert(!c.careInviteInputSchema.safeParse({ ...invite, ...extra }).success)
assert(!c.careInviteInputSchema.safeParse({ ...invite, identityVerified: false }).success)
const caregiver = {
  ...invite,
  role: "caregiver",
  relationship: "Hermana",
  authorizedBy: "patient",
  authorizationReference: "Autorización ficticia verificada",
}
delete caregiver.identityVerified
assert(c.careInviteInputSchema.safeParse(caregiver).success)
for (const extra of [
  { relationship: "" },
  { authorizedBy: "doctor" },
  { authorizationReference: "corta" },
  { name: "x" },
])
  assert(!c.careInviteInputSchema.safeParse({ ...caregiver, ...extra }).success)
assert(
  !c.carePasswordSchema.safeParse({
    password: "1234567",
    confirmation: "1234567",
  }).success,
)
assert(
  !c.carePasswordSchema.safeParse({
    password: "x".repeat(129),
    confirmation: "x".repeat(129),
  }).success,
)
assert(
  !c.carePasswordSchema.safeParse({
    password: "123456789012",
    confirmation: "123456789013",
  }).success,
)
assert(
  c.carePasswordSchema.safeParse({
    password: "Contraseña local 123",
    confirmation: "Contraseña local 123",
  }).success,
)
// Supabase Auth (bcrypt) rejects more than 72 UTF-8 bytes: refuse before claiming a token.
const pair = (p) => c.carePasswordSchema.safeParse({ password: p, confirmation: p })
assert(pair("a".repeat(72)).success, "72 ASCII bytes")
assert(!pair("a".repeat(73)).success, "73 ASCII bytes")
assert(!pair("x".repeat(100)).success, "Previously accepted 100-character password")
assert(pair("ñ".repeat(36)).success, "36 ñ = 72 bytes")
assert(!pair("ñ".repeat(37)).success, "37 ñ = 74 bytes")
assert(!pair("a".repeat(69) + "😀").success, "Emoji counts 4 bytes")
assert(pair("a".repeat(8)).success, "8 characters is the minimum")
assert(!pair("a".repeat(7)).success, "7 characters is too short")
assert.match(pair("a".repeat(73)).error.issues[0].message, /8 a 72/)
assert.match(pair("corta").error.issues[0].message, /8 a 72/, "Spanish minimum message")
const token = t.generateInviteToken(),
  path = "/invite/care/" + token
assert(c.careTokenSchema.safeParse(token).success)
assert.equal(t.hashInviteToken(token).length, 64)
assert.equal(c.careInviteReturn(path), path)
for (const path of [
  "https://evil.invalid",
  "//evil.invalid",
  "/admin",
  "/invite/care/" + token + "?next=/admin",
  "/invite/care/%61" + "a".repeat(42),
  "/invite/care/" + token + "#x",
  "/invite/care/" + token + "\n",
  "\\evil.invalid",
])
  assert.equal(c.careInviteReturn(path), null)
assert(c.careCommandSchema.safeParse({ kind: "invite", input: invite }).success)
assert(
  !c.careCommandSchema.safeParse({
    kind: "revoke_membership",
    operationId: id,
    membershipId: id,
    actorId: id,
  }).success,
)
assert(!c.careSearchSchema.safeParse({ hospitalId: id, query: "x".repeat(101) }).success)
assert(
  !c.carePatientSummarySchema.safeParse({
    circleId: id,
    patientId: id,
    name: "Prueba",
    birthDate: null,
    hospitalId: id,
    hospitalName: "Hospital ficticio",
    role: "patient",
    dni: "sensitive",
  }).success,
)
const migration = fs.readFileSync("supabase/migrations/202610130001_care_access.sql", "utf8")
assert(!/create policy.*on public\.(patients|consultations|voice_|storage)/i.test(migration))
console.log(
  "CU-01 contracts: normalization, strict inputs, authorization, passwords, safe returns and minimal projection PASS",
)
const { provisionCareAccount, consumeCareReset } = load("lib/care/provisioning.ts")
let acceptedId = null
assert.equal(
  await provisionCareAccount({
    create: async () => ({ id: "new-auth-id", error: null }),
    accept: async (id) => {
      acceptedId = id
      return true
    },
  }),
  "accepted",
)
assert.equal(acceptedId, "new-auth-id")
assert.equal(
  await provisionCareAccount({
    create: async () => ({ id: null, error: { status: 422 } }),
    accept: async () => {
      throw Error("must not accept an existing email")
    },
  }),
  "login_required",
)
assert.equal(
  await provisionCareAccount({
    create: async () => ({ id: "persisted-id", error: null }),
    accept: async () => {
      throw Error("lost Postgres response")
    },
  }),
  "login_required",
)
assert.equal(
  await provisionCareAccount({
    create: async () => {
      throw Error("Auth committed but response lost")
    },
    accept: async () => false,
  }),
  "login_required",
)
async function resetCase(
  outcome,
  { lateRevoke = false, finishFails = false, disabled = false } = {},
) {
  let state = "pending",
    calls = 0
  const info = { id: "reset-id", userId: "user-id" }
  const deps = {
    info: async () => (state === "pending" ? info : null),
    enabled: async () => !disabled,
    claim: async () => {
      if (state !== "pending") return null
      state = "processing"
      return info
    },
    update: async () => {
      calls++
      if (lateRevoke) state = "revoked"
      if (outcome === "throw") throw Error("lost response")
      return { error: outcome === 200 ? null : { status: outcome } }
    },
    finish: async (_id, target) => {
      if (finishFails) throw Error("lost completion")
      if (state !== "processing") return false
      state = target
      return true
    },
  }
  const result = await consumeCareReset(deps)
  if (!disabled) assert.equal(await consumeCareReset(deps), "unavailable", "No token reuse")
  return { result, state, calls }
}
assert.deepEqual(await resetCase(200), {
  result: "used",
  state: "used",
  calls: 1,
})
assert.deepEqual(await resetCase(422), {
  result: "failed",
  state: "failed",
  calls: 1,
})
assert.deepEqual(await resetCase(503), {
  result: "uncertain",
  state: "processing",
  calls: 1,
})
assert.deepEqual(await resetCase("throw"), {
  result: "uncertain",
  state: "processing",
  calls: 1,
})
assert.deepEqual(await resetCase(200, { lateRevoke: true }), {
  result: "uncertain",
  state: "revoked",
  calls: 1,
})
assert.deepEqual(await resetCase(200, { finishFails: true }), {
  result: "uncertain",
  state: "processing",
  calls: 1,
})
assert.deepEqual(await resetCase(200, { disabled: true }), {
  result: "unavailable",
  state: "pending",
  calls: 0,
})
console.log(
  "CU-01 SIMULATED Auth/Postgres failures: signup recovery, known/unknown reset failures, no reuse and late revocation PASS",
)
