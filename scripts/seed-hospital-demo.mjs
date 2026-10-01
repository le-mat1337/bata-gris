// Persistent, additive demo. Credentials and progress remain local and gitignored.
import fs from "node:fs"
import assert from "node:assert/strict"
import { createHash, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"

const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321")
const file = ".env.hospital-demo.json"
const tag = "hospital-demo-v1"
const uuid = (key) => {
  const hex = createHash("sha256").update(`${tag}:${key}`).digest("hex")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
const state = fs.existsSync(file)
  ? JSON.parse(fs.readFileSync(file, "utf8"))
  : {
      tag,
      day: new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Argentina/Tucuman",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date()),
      hospitalId: uuid("hospital"),
      accounts: {
        doctor: {
          email: "medico.demo@example.test",
          name: "Dr. Martín Demo",
          password: `Demo-${randomBytes(9).toString("hex")}!`,
        },
        secretary: {
          email: "secretaria.demo@example.test",
          name: "Lucía Demo",
          password: `Demo-${randomBytes(9).toString("hex")}!`,
        },
      },
      completed: {},
      patients: [],
      appointments: [],
      consultations: [],
    }
assert.equal(state.tag, tag)
function persist() {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 })
  fs.chmodSync(`${file}.tmp`, 0o600)
  fs.renameSync(`${file}.tmp`, file)
}
persist()
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
function data(result) {
  assert.ifError(result.error)
  return result.data
}
async function rpc(client, name, args) {
  const result = data(await client.rpc(name, args))
  assert(result && (!result.status || result.status === 200), `${name}: ${JSON.stringify(result)}`)
  return result
}
async function once(key, action) {
  if (Object.hasOwn(state.completed, key)) return state.completed[key]
  const result = await action()
  state.completed[key] = result ?? true
  persist()
  return result
}
const existingHospital = data(
  await admin.from("hospitals").select("id").eq("id", state.hospitalId).maybeSingle(),
)
if (!existingHospital)
  data(
    await admin
      .from("hospitals")
      .insert({ id: state.hospitalId, name: "Hospital Demo", zone: "America/Argentina/Tucuman" }),
  )

const clients = {}
for (const role of ["doctor", "secretary"]) {
  const person = state.accounts[role]
  let existing
  for (let page = 1; ; page++) {
    const batch = data(await admin.auth.admin.listUsers({ page, perPage: 1000 })).users
    existing = batch.find((u) => u.email === person.email)
    if (existing || batch.length < 1000) break
  }
  if (existing)
    assert.equal(
      existing.user_metadata?.local_demo,
      tag,
      "Cuenta existente ajena a esta demo; no se modifica",
    )
  const user =
    existing ??
    data(
      await admin.auth.admin.createUser({
        email: person.email,
        password: person.password,
        email_confirm: true,
        user_metadata: { local_demo: tag },
      }),
    ).user
  person.id = user.id
  persist()
  const staff = data(
    await admin
      .from("staff_profiles")
      .select("hospital_id,role")
      .eq("user_id", user.id)
      .maybeSingle(),
  )
  if (staff) {
    assert.equal(staff.hospital_id, state.hospitalId)
    assert.equal(staff.role, role)
  } else
    data(
      await admin
        .from("staff_profiles")
        .insert({
          user_id: user.id,
          hospital_id: state.hospitalId,
          role,
          name: person.name,
          email: person.email,
        }),
    )
  if (
    role === "doctor" &&
    !data(await admin.from("doctors").select("id").eq("id", user.id).maybeSingle())
  ) {
    data(
      await admin
        .from("doctors")
        .insert({
          id: user.id,
          organization_id: state.hospitalId,
          name: person.name,
          email: person.email,
          license_number: "DEMO-LOCAL",
        }),
    )
  }
  const client = createClient(settings.API_URL, settings.ANON_KEY, {
    auth: { persistSession: false },
  })
  data(await client.auth.signInWithPassword({ email: person.email, password: person.password }))
  clients[role] = client
}
function date(offset) {
  const value = new Date(`${state.day}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() + offset)
  return value.toISOString().slice(0, 10)
}
const command = (role, key, kind, body) =>
  once(key, () =>
    rpc(clients[role], "schedule_command", {
      p_request: { operationId: uuid(`operation:${key}`), kind, data: body },
    }),
  )
const doctorId = state.accounts.doctor.id
for (let weekday = 0; weekday < 7; weekday++) {
  await command("secretary", `rule:${weekday}`, "rule", {
    id: uuid(`rule:${weekday}`),
    version: 0,
    doctorId,
    weekday,
    from: "09:00",
    until: "17:00",
    validFrom: state.day,
  })
}
const names = ["Ana", "Bruno", "Carla", "Diego", "Elena", "Felipe", "Gabriela", "Helena"]
for (let i = 0; i < names.length; i++) {
  const key = `patient:${names[i]}`
  const patient = await once(key, async () => {
    const result = await rpc(clients.secretary, "register_patient", {
      p_attempt_id: uuid(key),
      p_data: {
        first_name: names[i],
        last_name: "Demo",
        full_name: `${names[i]} Demo`,
        dni: String(99000101 + i),
        document_type: "dni",
        document_country: "AR",
        document_unknown: false,
        birth_date: `198${i}-05-15`,
        birth_date_unknown: false,
        no_contact: true,
        coverage_status: "unknown",
      },
    })
    assert(result.patientId, JSON.stringify(result))
    return { id: result.patientId, name: `${names[i]} Demo`, document: String(99000101 + i) }
  })
  state.patients[i] = patient
  persist()
}
async function appointment(key, patientIndex, offset, time) {
  const id = uuid(key)
  if (offset === 0) {
    // Today's reception fixtures may be in the past when the demo is installed.
    // Interactive reservations still enforce the normal future-time rule.
    await once(key, async () => {
      const existing = data(
        await admin.from("schedule_appointments").select("id").eq("id", id).maybeSingle(),
      )
      if (!existing) {
        const start = new Date(`${date(offset)}T${time}:00-03:00`)
        data(
          await admin
            .from("schedule_appointments")
            .insert({
              id,
              hospital_id: state.hospitalId,
              doctor_id: doctorId,
              patient_id: state.patients[patientIndex].id,
              kind: "scheduled",
              service_day: date(offset),
              starts_at: start.toISOString(),
              ends_at: new Date(start.getTime() + 30 * 60000).toISOString(),
              room: "Consultorio 1",
              created_by: state.accounts.secretary.id,
            }),
        )
      }
      return id
    })
  } else
    await command("secretary", key, "appointment", {
      id,
      version: 0,
      doctorId,
      patientId: state.patients[patientIndex].id,
      localStart: `${date(offset)}T${time}`,
      minutes: 30,
      room: "Consultorio 1",
    })
  if (!state.appointments.some((a) => a.id === id))
    state.appointments.push({ id, patient: names[patientIndex], day: date(offset), time })
  persist()
}
for (let i = 0; i < 4; i++)
  await appointment(`today:${i}`, i, 0, `${String(9 + i).padStart(2, "0")}:00`)
await command("secretary", "walkin:elena", "walk_in", {
  id: uuid("walkin:elena"),
  version: 0,
  doctorId,
  patientId: state.patients[4].id,
})
for (let offset = 1; offset <= 7; offset++)
  await appointment(`future:${offset}`, (offset - 1) % 4, offset, "14:00")

for (const index of [5, 6, 7]) {
  const id = uuid(`consultation:${index}`)
  await once(`consultation:${index}`, async () => {
    await rpc(clients.doctor, "voice_start", {
      p_operation: id,
      p_patient: state.patients[index].id,
    })
    const initial = await rpc(clients.doctor, "voice_read", { p_id: id })
    const document = {
      ...initial.record.document,
      reason: "Consulta ficticia de demostración",
      summary: `Documento de prueba de ${names[index]} Demo. Sin datos de personas reales.`,
      followUp: "Seguimiento ficticio para probar coordinación administrativa.",
    }
    const saved = await rpc(clients.doctor, "voice_command", {
      p_id: id,
      p_request: { kind: "save", operationId: uuid(`save:${index}`), version: 0, document },
    })
    await rpc(clients.doctor, "voice_command", {
      p_id: id,
      p_request: {
        kind: "finalize",
        operationId: uuid(`finalize:${index}`),
        version: saved.record.version,
        reviewed: true,
      },
    })
    return id
  })
  if (!state.consultations.some((c) => c.id === id))
    state.consultations.push({ id, patient: names[index] })
  persist()
}
await command("doctor", "request:felipe", "request", {
  id: uuid("request:felipe"),
  consultationId: uuid("consultation:5"),
  dueDate: date(7),
})
state.ready = true
persist()
console.log(
  `Demo lista: Hospital Demo · fecha inicial ${state.day} · 8 pacientes · 11 turnos · 1 llegada · 3 consultas confirmadas · 1 control pendiente.`,
)
console.log(
  `Credenciales y referencias: ${file} (privado, no versionado). Reejecutar conserva las modificaciones manuales y las fechas originales.`,
)
