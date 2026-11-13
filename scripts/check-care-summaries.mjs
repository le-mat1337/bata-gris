import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const { newsCommandSchema, emptyNews } = load("lib/care/news.ts")
const { periodDates, summaryCommandSchema, recipientCommandSchema } = load(
  "lib/care/summaries.ts",
)
const id = "b4000000-0000-4000-8000-000000000001"
const command = {
  operationId: id,
  newsId: id,
  action: "create",
  expectedVersion: 0,
  content: { ...emptyNews(), text: "Literal <script>texto</script>" },
  reason: null,
}
assert(newsCommandSchema.safeParse(command).success)
for (const field of ["actor", "circleId", "createdAt", "owner"])
  assert(!newsCommandSchema.safeParse({ ...command, [field]: id }).success)
assert(
  !newsCommandSchema.safeParse({
    ...command,
    content: { ...command.content, text: "a".repeat(4001) },
  }).success,
)
assert(
  !newsCommandSchema.safeParse({
    ...command,
    content: { ...command.content, intensity: "urgent" },
  }).success,
)
for (const [now, days] of [
  ["2023-03-15", 28],
  ["2024-03-15", 29],
  ["2024-05-15", 30],
  ["2024-02-15", 31],
]) {
  const p = periodDates("previous_month", "UTC", new Date(now + "T12:00:00Z"))
  assert.equal((Date.parse(p.to) - Date.parse(p.from)) / 86400000 + 1, days)
}
assert.deepEqual(
  periodDates(
    "seven",
    "America/Argentina/Tucuman",
    new Date("2024-03-01T01:00:00Z"),
  ),
  { from: "2024-02-23", to: "2024-02-29" },
)
assert.deepEqual(
  periodDates("thirty", "UTC", new Date("2024-03-01T12:00:00Z")),
  { from: "2024-02-01", to: "2024-03-01" },
)
const preview = {
  action: "preview",
  operationId: id,
  id,
  period: {
    preset: "seven",
    from: null,
    to: null,
    zone: "UTC",
    olderQuestions: true,
  },
}
assert(summaryCommandSchema.safeParse(preview).success)
assert(
  !summaryCommandSchema.safeParse({ ...preview, now: "2024-01-01" }).success,
)
assert(
  !summaryCommandSchema.safeParse({
    ...preview,
    document: { counts: { done: 99 } },
  }).success,
)
const save = {
  action: "save",
  operationId: id,
  id,
  previewId: id,
  selected: [],
  previousId: null,
  reviewed: true,
}
assert(summaryCommandSchema.safeParse(save).success)
assert(!summaryCommandSchema.safeParse({ ...save, reviewed: false }).success)
assert(
  !summaryCommandSchema.safeParse({ ...save, selected: Array(501).fill(id) })
    .success,
)
assert(
  !recipientCommandSchema.safeParse({
    operationId: id,
    id,
    doctorId: id,
    expectedVersion: 0,
    action: "authorize",
    actor: id,
  }).success,
)
console.log(
  "CU-04 strict contracts, inert text, no browser clock/document/actor, inclusive presets and calendar months: PASS",
)
// HAL-09: shared summary projection (screen, copy, PDF) never shows raw ISO/UTC timestamps.
{
  const { summarySections, summaryText } = load("lib/care/summary-presentation.ts")
  const { translator } = load("lib/i18n/translator.ts")
  // Pantalla, copia y PDF reciben los dos traductores: careSummaries y careInstructions (pauta, cierres, ocasiones).
  const tr = (locale) => ({ summaries: translator(locale, "careSummaries"), instructions: translator(locale, "careInstructions") })
  const es = tr("es-AR")
  const at = "2026-10-19T17:25:51.434368+00:00"
  const news = {
    id,
    section: "period",
    creator: { name: "QA", at },
    current: {
      version: 1,
      author: { name: "QA", at },
      content: { category: "symptom", text: "Mareo", precision: "instant", date: "2026-10-19", at: "2026-10-19T10:00:00-03:00", zone: "America/Argentina/Tucuman", questionState: null, instructionId: null },
    },
  }
  const record = {
    id,
    version: 1,
    previousId: null,
    document: {
      contract: "care-summary.v2",
      patient: { name: "QA", hospitalName: "QA" },
      period: { from: "2026-10-13", to: "2026-10-19", zone: "America/Argentina/Tucuman" },
      cutoff: at,
      preparedBy: { name: "QA", at },
      selection: { included: 1, eligible: 1, excluded: 0 },
      counts: { applicable: 0, done: 0, notDone: 0, missing: 0, pending: 0, cancelled: 0, cancelledWithResult: 0 },
      instructions: [],
      deliveries: [{ instructionId: id, publicationId: id, itemId: id, status: { state: "withdrawn", at, reason: "QA" } }],
      news: [news],
      schedules: [],
    },
  }
  const text = summaryText(record, es, "es-AR")
  assert(!/\d{4}-\d\d-\d\dT\d\d:\d\d/.test(text), "No raw ISO timestamps in summary text")
  assert.match(text, /19\/10\/26, 2:25 p\. m\./, "Cutoff in reference zone with day period")
  assert.match(text, /19\/10\/26, 10:00 a\. m\. · America\/Argentina\/Tucuman/, "Instant news in its zone")
  assert(!/m\.\./.test(text), "No double period after a. m./p. m.")
  assert(!/[\u00a0\u202f]/.test(text), "Plain spaces, identical in browser and server")
  assert.equal(summarySections(record, es, "es-AR").length > 3, true)
  console.log("HAL-09 summary projection: zoned human timestamps, no raw ISO: PASS")
  // ADR-042: the same projection in English follows the viewer's locale; typed content stays as written.
  const en = summaryText(record, tr("en-US"), "en-US")
  assert(!/\d{4}-\d\d-\d\dT\d\d:\d\d/.test(en), "No raw ISO timestamps in English text")
  assert.match(en, /^Care summary\n/, "English section title")
  assert.match(en, /10\/19\/26, 2:25 PM/, "English cutoff in the reference zone")
  assert.match(en, /From Oct 13, 2026 to Oct 19, 2026, inclusive\./, "English inclusive period")
  assert.match(en, /Symptom or change · 10\/19\/26, 10:00 AM · America\/Argentina\/Tucuman/, "English news label, instant in its zone")
  assert.match(en, /\nMareo\n/, "Typed text is not translated")
  assert.match(en, /Withdrawn since 10\/19\/26, 2:25 PM · QA\. Withdrawing a source is not a clinical order/, "Source state and safety note")
  assert(!/Resumen del cuidado|Novedades|Sin registros|Versión/.test(en), "No Spanish labels in English text")
  assert(!/[\u00a0\u202f]/.test(en), "Plain spaces in English too")
  assert.equal(summarySections(record, tr("en-US"), "en-US").length, summarySections(record, es, "es-AR").length)
  console.log("ADR-042 summary projection in English: same sections, viewer labels, typed text as written: PASS")
  // ADR-042 (integración): los rótulos de SQL del seguimiento (cierre, «Ocasión N») y la pauta salen del idioma de quien
  // mira, como en el seguimiento; en español, igual que siempre.
  const content = { kind: "medication", receivedText: null, source: null, indicationDate: null, professional: null, note: null, medication: { name: "Ficticio", dose: "1", unit: "comprimido", frequency: "twice_daily", customFrequency: null, moment: "noche", startDate: null, durationDays: null, endDate: null, durationBasis: null } }
  const source = { version: 1, state: "active", content, reviewer: { name: "QA", at }, professionalSource: null, familyNote: null, reason: null }
  const scheduled = { ...record, document: { ...record.document, schedules: [{ id, instructionId: id, sourceVersion: 1, name: "QA", createdAt: at, closedAt: at, reason: "Organización reemplazada", config: { zone: "America/Argentina/Tucuman", start: "2026-10-13", end: null }, source, occasions: [{ date: "2026-10-14", label: "Ocasión 1", at: null, anomaly: false, cancelled: false, key: "k1", history: [] }] }] } }
  const esText = summaryText(scheduled, es, "es-AR"), enText = summaryText(scheduled, tr("en-US"), "en-US")
  for (const piece of ["Organización reemplazada", "Ocasión 1", "Ficticio · 1 comprimido · 2 veces por día · noche", "Sin registro"]) assert(esText.includes(piece), piece)
  for (const piece of ["Plan replaced", "Time 1", "Ficticio · 1 comprimido · twice a day · night", "Not logged"]) assert(enText.includes(piece), piece)
  assert(!/Organización|Ocasión|veces por día|Sin registro/.test(enText), "No Spanish SQL labels in English text")
  console.log("ADR-042 summary schedules: closure, scheduled times and directions in the viewer's language: PASS")
}
