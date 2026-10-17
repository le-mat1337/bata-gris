// Real local Auth/Postgres/Storage. Only deliberate network loss/delay is injected.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash, createECDH } from "node:crypto"
import { createClient } from "@supabase/supabase-js"

import { load } from "./lib/load-ts.mjs"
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
    { id: f.hospitalA, name: "Hospital CU06 Norte" },
    { id: f.hospitalB, name: "Hospital CU06 Sur" },
  ]),
)
async function account(key, role, hospital = f.hospitalA) {
  const email = `cu06-${key}-${randomUUID()}@example.invalid`,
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
        name: `CU06 ${key}`,
        email,
      }),
    )
    if (role === "doctor")
      ok(
        await svc.from("doctors").insert({
          id: user.id,
          organization_id: hospital,
          name: `CU06 ${key}`,
          email,
          license_number: "TEST-CU06",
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
      dni: `CU06-${randomUUID()}`,
      birth_date: "1980-02-03",
    },
    {
      id: f.patientB,
      doctor_id: doctorB.id,
      hospital_id: f.hospitalB,
      full_name: "Alex Prueba",
      dni: `CU06-${randomUUID()}`,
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
    name: `Cuenta CU06 ${Object.keys(f.accounts).find((k) => f.accounts[k].id === person.id)}`,
    role,
    ...(role === "patient"
      ? { identityVerified: true }
      : {
          relationship: "Familia",
          authorizedBy: "patient",
          authorizationReference: "Autorización ficticia local de CU06",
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
f.circleA = mOwner.circleId
f.circleB = mOther.circleId
f.carerMembershipId = mCarer.membershipId
fs.writeFileSync("/tmp/cu06-fixtures.json", JSON.stringify(f, null, 2), {
  mode: 0o600,
})
// Dedicated ephemeral VAPID/receiver keys. Never a real browser subscription.
const webpush=(await import("web-push")).default
const receiver=createECDH("prime256v1");receiver.generateKeys()
const config=process.argv.includes("--reuse-push-fixture")?JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json","utf8")):{...webpush.generateVAPIDKeys(),workerSecret:randomBytes(32).toString("hex"),receiverPrivate:receiver.getPrivateKey().toString("base64url"),subscription:{endpoint:"https://fcm.googleapis.com/fcm/send/cu06_fixture_"+randomUUID(),expirationTime:null,keys:{p256dh:receiver.getPublicKey().toString("base64url"),auth:randomBytes(16).toString("base64url")}}}
config.subscription.endpoint="https://fcm.googleapis.com/fcm/send/cu06_fixture_"+randomUUID()
fs.writeFileSync("/tmp/cu06-push-config.json",JSON.stringify(config),{mode:0o600})
fs.writeFileSync("/tmp/cu06-push-scenario.json","{}",{mode:0o600})
const {emptyContent}=load("lib/care/instructions.ts")
const today=new Date().toISOString().slice(0,10)
f.schedules=[]
for(const [label,slots] of [["Organización CU06 sin hora",[{label:"Mañana",time:null},{label:"Noche",time:null}]],["Organización CU06 con hora",[{label:"Ocasión",time:"20:00"}]]]){
 const iid=randomUUID(),sid=randomUUID(),content={...emptyContent("general"),receivedText:label,source:"Fuente familiar ficticia"}
 const r=ok(await owner.client.rpc("care_instruction_command",{p_circle:f.circleA,p_command:{operationId:randomUUID(),instructionId:iid,expectedVersion:0,action:"create",reviewed:true,content,attachmentId:null,reason:null}}));assert.equal(r.status,200)
 const r2=ok(await owner.client.rpc("care_follow_command",{p_circle:f.circleA,p_command:{operationId:randomUUID(),scheduleId:sid,instructionId:iid,sourceVersion:1,expectedVersion:0,action:"activate",reviewed:true,config:{zone:"America/Argentina/Tucuman",start:today,end:null,mode:"daily",slots,weekdays:[],hours:null,anchor:null},key:null,outcome:null,precision:null,date:null,at:null,note:null}}));assert.equal(r2.status,200)
 f.schedules.push({id:sid,instructionId:iid,label})
}
await membership(doctor,f.patientA,f.hospitalA,"caregiver")
fs.writeFileSync("/tmp/cu06-fixtures.json",JSON.stringify(f,null,2),{mode:0o600})
console.log("CU06 new fictitious Auth accounts, circles and schedules prepared; keys remain private in /tmp")
