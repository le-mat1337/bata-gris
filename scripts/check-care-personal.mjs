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
// ADR-042: mensajes como claves que se traducen en el borde, y «Cargada por la familia» en el idioma de la pantalla.
const { translator } = load("lib/i18n/translator.ts")
const es = translator("es-AR", "careWellbeing"), en = translator("en-US", "careWellbeing")
for (const [code, key] of Object.entries(p.personalMessages)) assert.match(key, /^(careWellbeing|common)\./, code)
assert.equal(p.lugarDe(n, es), "Cargada por la familia"); assert.equal(p.lugarDe(n, en), "Added by family"); assert.equal(p.lugarDe(v, en), "Hospital")

// Preguntas personales del check-in (lib/care/wellbeing.ts): voseo en es-AR y tú en es-MX/es-ES (careVariant), con el
// mismo texto que antes daba el reemplazo de cadenas; el inglés no tiene variante.
const w = load("lib/care/wellbeing.ts")
const antes = { sleep: "¿Cómo dormiste la noche anterior?", feeling: "¿Cómo te sentís emocionalmente?", ownTime: "¿Tuviste un momento para vos?", overwhelmed: "¿Sentiste que no dabas más?" }
const tuteo = (title) => title.replace("te sentís", "te sientes").replace("para vos", "para ti")
for (const [key, title] of Object.entries(antes)) {
  assert.equal(w.personalQuestion(es, key, "es-AR"), title, `${key} es-AR`)
  for (const locale of ["es-MX", "es-ES"]) assert.equal(w.personalQuestion(es, key, locale), tuteo(title), `${key} ${locale}`)
  assert.doesNotMatch(w.personalQuestion(en, key, "es-MX"), /[áéíóú¿]|\{/, `${key} en inglés`)
}
assert.doesNotMatch(w.personalQuestion(en, "ownTime", "en-US"), /para (vos|ti)|\{/, "Con la interfaz en inglés, la pregunta en inglés")
const checkin = { sleep: "fair", feeling: "exhausted", ownTime: "yes", overwhelmed: "little", activity: "leer" }
assert.deepEqual(w.checkinLines(es, "es-AR", checkin), ["¿Cómo dormiste la noche anterior? Regular.", "¿Cómo te sentís emocionalmente? Agotada/o.", "¿Tuviste un momento para vos? Sí.", "¿Sentiste que no dabas más? Un poco.", "Actividad personal: leer."])
assert.equal(w.checkinLines(es, "es-AR", { ...checkin, ownTime: "no", activity: null }).at(-1), "Actividad personal: No informada.")
assert.equal(w.checkinLines(en, "en-US", checkin).at(-1), "Personal activity: reading.", "El gusto guardado en español se muestra en inglés")
assert.equal(w.likeLabel(en, "en-US", "📚 leer"), "📚 reading"); assert.equal(w.likeLabel(en, "en-US", "🌿 plantas"), "🌿 plants")
assert.equal(w.likeLabel(es, "es-AR", "🌿 plantas"), "🌿 plantas"); assert.equal(w.likeLabel(en, "en-US", "jardinería con mi nieta"), "jardinería con mi nieta", "Texto libre tal cual")
assert.equal(w.likeLabel(en, "en-US", "constructor"), "constructor")
assert.deepEqual(w.wellbeingSections(es, "es-AR", { id: randomUUID(), kind: "note", version: 2, day: "2026-11-13", zone: "UTC", createdAt: "", updatedAt: "", content: { text: "Uno\n\nDos" } }).map((x) => x.title), ["Nota privada", "Parte 1 de la nota", "Parte 2 de la nota"])
assert.equal(w.wellbeingProblem({ action: "zone", zone: "Not/AZone", expectedVersion: 0, operationId: randomUUID(), reviewed: true }), "errors.zoneInvalid")
assert.equal(es(w.wellbeingProblem({ action: "zone", zone: "Not/AZone", expectedVersion: 0, operationId: randomUUID(), reviewed: true })), "Elegí una zona horaria válida.")
console.log("check-care-personal: contratos de personas propias aprobados")
