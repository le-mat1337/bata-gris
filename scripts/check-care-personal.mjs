// CU-11 (feedback de la CEO del 26/10): la cuenta de cuidado carga a una persona nueva sin pasar por el
// hospital. Contratos de crear y corregir, mensajes por código SQL y sesión con los dos tipos de círculo.
import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID } from "node:crypto"
import { load } from "./lib/load-ts.mjs"
const p = load("lib/care/personal.ts")
const c = load("lib/care/contracts.ts")

const crear = (extra = {}) => ({ kind: "personal_create", operationId: randomUUID(), name: "  Mamá Prueba ", relationship: "Hija", birthDate: "1948-05-10", conditions: ["Alzheimer"], conditionOther: null, ...extra })
const ok = p.personalCreateSchema.parse(crear())
assert.equal(ok.name, "Mamá Prueba", "El nombre llega sin espacios de más")
assert.deepEqual(p.personalCreateSchema.parse(crear({ birthDate: null, conditions: [] })).conditions, [])
assert(p.personalCreateSchema.safeParse(crear({ birthDate: undefined, conditionOther: undefined })).success, "Nacimiento y «otro» son opcionales")
const manana = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
for (const [bad, label] of [
  [{ name: "M" }, "nombre corto"], [{ relationship: "" }, "sin relación"], [{ birthDate: manana }, "nacimiento futuro"], [{ birthDate: "1899-12-31" }, "antes de 1900"],
  [{ birthDate: "10/05/1948" }, "fecha con otro formato"], [{ conditions: ["Alzheimer", "alzheimer"] }, "diagnóstico repetido"], [{ conditions: [""] }, "diagnóstico vacío"],
  [{ conditions: Array.from({ length: 21 }, (_, i) => `D${i}`) }, "más de 20"], [{ conditionOther: "x".repeat(201) }, "otro largo"],
  [{ role: "patient" }, "rol"], [{ hospitalId: randomUUID() }, "hospital"], [{ patientId: randomUUID() }, "paciente"],
]) assert(!p.personalCreateSchema.safeParse(crear(bad)).success, `Rechaza ${label}`)

const editar = (extra = {}) => ({ kind: "personal_update", operationId: randomUUID(), expectedVersion: 1, name: "Mamá", birthDate: null, conditions: ["Parkinson"], conditionOther: "Fibromialgia", ...extra })
assert(p.personalUpdateSchema.safeParse(editar()).success)
for (const bad of [{ expectedVersion: 0 }, { expectedVersion: 1.5 }, { relationship: "Hija" }, { name: "" }]) assert(!p.personalUpdateSchema.safeParse(editar(bad)).success, JSON.stringify(bad))

// Un mensaje en español por cada código que devuelve el SQL.
const sql = fs.readFileSync("supabase/migrations/202610260003_care_personal_circles.sql", "utf8")
const nuevas = sql.slice(sql.indexOf("create function public.care_personal_create"), sql.indexOf("-- Sesión:"))
const codes = new Set([...nuevas.matchAll(/"code":"([a-z_]+)"|'code','([a-z_]+)'/g)].map((m) => m[1] || m[2]))
assert(codes.size >= 6, [...codes].join())
for (const code of codes) assert(p.personalMessages[code], `Falta el mensaje de ${code}`)
for (const code of ["personal_limit", "no_email", "version_conflict", "hospital_circle", "personal_circle", "operation_conflict"]) assert(p.personalMessages[code], code)

// La sesión acepta el formato anterior (sin kind ni person) y el nuevo con círculos propios.
const viejo = { circleId: randomUUID(), patientId: randomUUID(), name: "Alex", birthDate: null, hospitalId: randomUUID(), hospitalName: "Hospital", role: "caregiver" }
const v = c.carePatientSummarySchema.parse(viejo)
assert.equal(v.kind, "hospital"); assert.equal(v.person, null)
const propio = { circleId: randomUUID(), patientId: null, name: "Mamá", birthDate: "1948-05-10", hospitalId: null, hospitalName: null, role: "caregiver", kind: "personal", person: { conditions: ["Alzheimer"], conditionOther: null, version: 1 } }
const n = c.carePatientSummarySchema.parse(propio)
assert.equal(p.esPersonal(n), true); assert.equal(p.esPersonal(v), false)
assert.equal(p.lugarDe(v), "Hospital"); assert.equal(p.lugarDe(n), "Cargada por la familia")
assert(!c.carePatientSummarySchema.safeParse({ ...propio, kind: "personal", person: null }).success, "Un círculo propio trae los datos de la persona")
assert(!c.carePatientSummarySchema.safeParse({ ...viejo, hospitalId: null }).success, "Un círculo de hospital trae paciente y hospital")
assert.equal(p.diagnosticosTexto(n.person), "Alzheimer")
assert.equal(p.diagnosticosTexto({ conditions: ["Enfermedad rara"], conditionOther: "Huntington", version: 1 }), "Enfermedad rara (Huntington)")
assert.equal(p.diagnosticosTexto({ conditions: [], conditionOther: "Fibromialgia", version: 1 }), "Fibromialgia")
console.log("check-care-personal: contratos de personas propias aprobados")
