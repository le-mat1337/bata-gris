import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { load } from "./lib/load-ts.mjs"
import { fixture } from "./fixtures/ux04b.mjs"
const g = load("lib/consultations/guided-review.ts"),
  r = load("lib/consultations/review.ts"),
  p = load("lib/consultations/partial-review.ts"),
  { REQUIRED_SECTION_KEYS } = load("lib/schemas/clinical-validation.ts")
const sql = (q) =>
  execFileSync(
    "psql",
    ["postgresql://postgres:postgres@127.0.0.1:55322/postgres", "-At", "-v", "ON_ERROR_STOP=1", "-c", q],
    { encoding: "utf8" },
  ).trim()
const quote = (v) => "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb"
const docs = REQUIRED_SECTION_KEYS.map((k) => g.initialGuided(k, fixture))
for (const doc of docs) {
  assert.equal(g.guidedIssue(doc), null)
  assert(g.guidedReferencesValid(doc, fixture))
  assert.equal(
    sql(`select public.guided_text(${quote(doc)},${quote(fixture)})`),
    g.guidedText(doc, fixture).trim(),
    doc.sectionKey,
  )
  assert.equal(sql(`select public.guided_valid(${quote(doc)},${quote(fixture)},false)`), "t", doc.sectionKey)
}
const data = docs.find((d) => d.sectionKey === "datosClinicosEstructurados")
data.data.signosVitales = { estado: "informado", valor: { presionArterial: "120/80", temperatura: "38 °C" } }
data.data.alergias = { estado: "negado_explicitamente" }
assert.equal(sql(`select public.guided_text(${quote(data)},${quote(fixture)})`), g.guidedText(data, fixture))
data.data.alergias = { estado: "informado", valor: [] }
assert(g.guidedIssue(data))
assert.equal(sql(`select public.guided_valid(${quote(data)},${quote(fixture)},false)`), "f")
data.data.alergias = { estado: "no_informado" }
const dx = docs.find((d) => d.sectionKey === "diagnosticosDiferenciales")
dx.items[0].decision = "exclude"
assert(g.guidedIssue(dx))
dx.items[0].reason = "Información insuficiente"
assert(g.allExcluded(dx))
assert.equal(sql(`select public.guided_valid(${quote(dx)},${quote(fixture)},false)`), "f")
dx.items.push({
  ...g.sourceItem("Hipótesis médica", null),
  probability: "media",
  fundamento: "Fundamento ficticio",
  favor: [],
  contra: [],
})
assert.equal(sql(`select public.guided_text(${quote(dx)},${quote(fixture)})`), g.guidedText(dx, fixture))
assert.equal(sql(`select public.guided_valid(${quote(dx)},${quote(fixture)},false)`), "t")
const forged = structuredClone(dx)
forged.items.shift()
assert(!g.guidedReferencesValid(forged, fixture))
assert.equal(sql(`select public.guided_valid(${quote(forged)},${quote(fixture)},true)`), "f")
const duplicate = structuredClone(dx)
duplicate.items.push(duplicate.items[0])
assert(!g.guidedReferencesValid(duplicate, fixture))
for (const key of ["preguntasFaltantes", "limitaciones"]) {
  const doc = docs.find((d) => d.sectionKey === key)
  doc.items[0].decision = key === "preguntasFaltantes" ? "answered" : "clarified"
  assert(g.guidedIssue(doc))
  doc.items[0].reason = "Aclaración médica"
  assert.equal(sql(`select public.guided_text(${quote(doc)},${quote(fixture)})`), g.guidedText(doc, fixture))
  assert.equal(sql(`select public.guided_valid(${quote(doc)},${quote(fixture)},false)`), "t")
}
const sections = Object.fromEntries(
  docs.map((doc) => [
    doc.sectionKey,
    { action: "edited", note: "", editedText: g.guidedText(doc, fixture), guided: doc },
  ]),
)
const packed = p.packReview(fixture, sections, "")
assert.equal(packed.schemaVersion, "partial-review.v3")
assert.equal(sql(`select public.ux04b_content_valid(${quote(packed)})`), "t")
const recovered = p.unpackReview(packed, {})
assert.deepEqual(recovered.sections, sections)
assert.equal(r.reviewRequest(fixture, sections, "").validationVersion, "clinical-validation.v3")
sections.resumenClinico.draft = {
  sectionKey: "resumenClinico",
  text: "Corrección incompleta",
  fragment: { start: 0, end: 3, replacement: "Nueva" },
}
assert(!r.isResolved(sections.resumenClinico))
assert.equal(r.reviewRequest(fixture, sections, ""), null)
const pending = p.packReview(fixture, sections, "")
assert.equal(sql(`select public.ux04b_content_valid(${quote(pending)})`), "t")
assert.deepEqual(p.unpackReview(pending, {}).sections.resumenClinico.draft, sections.resumenClinico.draft)
delete sections.resumenClinico.draft
sections.resumenClinico.rejectionDraft = "Información insuficiente"
assert(!r.isResolved(sections.resumenClinico))
assert.equal(r.reviewRequest(fixture, sections, ""), null)
const rejection = p.packReview(fixture, sections, "")
assert.equal(sql(`select public.ux04b_content_valid(${quote(rejection)})`), "t")
assert.deepEqual(p.unpackReview(rejection, {}).sections.resumenClinico, sections.resumenClinico)
console.log(
  "OK: nueve editores, equivalencia TS/SQL, estados clínicos, exclusiones, referencias, recuperación estructurada y bloqueo de borrador abierto",
)
