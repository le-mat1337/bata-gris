// (Tramo consultations; el control de perfiles y posología de IA está en check-voice-i18n.mjs.)
// Consulta por voz en dos idiomas (ADR-042), sin navegador ni proveedores. Comprueba que el español quede igual al
// contrato voice.v1 (documentSections, prioridad C-05, PDF) y que el inglés use los rótulos del glosario.
// Uso: node scripts/check-voice-i18n.mjs
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"

const { emptyDocument, documentSections, TRIAGE } = load("lib/voice/contracts.ts")
const { documentSectionTexts, DOCUMENT_SECTIONS } = load("lib/voice/sections.ts")
const { priorityLabel, PRIORITY_LEVELS } = load("lib/ui-priority.ts")
const { translator } = load("lib/i18n/translator.ts")
const { momentText, dayText, untilText } = load("lib/consultations/format.ts")
const { CONSULTATION_PRESENTATION, consultationPresentation } = load("lib/consultations/presentation.ts")
const { microphoneError } = load("lib/audio.ts")
const { careDateTime } = load("lib/care/datetime.ts")

const es = translator("es-AR", "voice"), en = translator("en-US", "voice")
const ref = { title: "Guía ficticia", url: "https://www.argentina.gob.ar/salud/ficticia" }
const full = {
  ...emptyDocument(),
  reason: "Dolor ficticio",
  summary: "Resumen ficticio",
  findings: "Hallazgo ficticio",
  diagnoses: [
    { name: "Hipótesis A", status: "provisional", basis: "Fundamento A" },
    { name: "Hipótesis B", status: "confirmado", basis: "" },
    { name: "Hipótesis C", status: "descartado", basis: "Fundamento C" },
  ],
  recommendations: "Recomendación ficticia",
  doctorTreatment: "Indicación ficticia",
  medicationOptions: [{ name: "Opción ficticia", rationale: "Motivo ficticio", references: [ref] }],
  alarms: "Alarma ficticia",
  followUp: "Control ficticio",
  triage: { level: 2, rationale: "Fundamento de prioridad", missing: ["Dato 1", "Dato 2"] },
  limitations: ["Límite ficticio"],
}

// 1. Español idéntico a documentSections() del contrato, para todos los niveles y sin prioridad.
for (const document of [emptyDocument(), full, ...[1, 3, 4, 5].map((level) => ({ ...full, triage: { ...full.triage, level } }))]) {
  assert.deepEqual(documentSectionTexts(document, es).map(({ label, text }) => [label, text]), documentSections(document))
}
assert.deepEqual(documentSectionTexts(full, es).map(({ id }) => id), [...DOCUMENT_SECTIONS], "ids = campos de documentSchema")

// 2. Inglés: glosario y C-05.
const english = Object.fromEntries(documentSectionTexts(full, en).map(({ id, label, text }) => [id, { label, text }]))
assert.equal(english.reason.label, "Chief complaint")
assert.equal(english.diagnoses.text, "Hipótesis A (presumptive) — Fundamento A\nHipótesis B (confirmed)\nHipótesis C (ruled out) — Fundamento C")
assert.equal(english.triage.label, "Suggested priority")
assert.equal(english.triage.text, "2 · Orange · Very urgent\nFundamento de prioridad\nMissing information: Dato 1; Dato 2")
assert.equal(english.medicationOptions.label, "Medication options without dosage")
assert.equal(documentSectionTexts(emptyDocument(), en).find(({ id }) => id === "triage").text.split("\n")[0], "Insufficient information")

const spanishLabels = ["Inmediata", "Muy urgente", "Urgente", "Menos urgente", "No urgente"]
const englishLabels = ["Immediate", "Very urgent", "Urgent", "Less urgent", "Non-urgent"]
assert.deepEqual(PRIORITY_LEVELS.map((level) => priorityLabel(level, es)), spanishLabels)
assert.deepEqual(Object.values(TRIAGE).map((x) => x.label), spanishLabels, "las etiquetas en español siguen al contrato")
assert.deepEqual(PRIORITY_LEVELS.map((level) => priorityLabel(level, en)), englishLabels)
assert.equal(priorityLabel(null, es), "Información insuficiente")
assert.equal(priorityLabel(null, en), "Insufficient information")
assert.equal(es("priority.title"), "Prioridad orientativa")

// 3. Fechas: es-AR igual a los formatos anteriores; en-US con reloj de 12 h.
const moment = "2026-10-22T06:20:00Z"
const oldMoment = new Intl.DateTimeFormat("es-AR", { timeZone: "America/Argentina/Tucuman", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(moment))
assert.equal(momentText("es-AR", moment), oldMoment)
assert.equal(momentText("en-US", moment), "October 22, 2026 at 3:20 AM")
assert.equal(dayText("es-AR", "1986-01-01"), "1 de enero de 1986")
assert.equal(dayText("en-US", "1986-01-01"), "January 1, 1986")
assert.equal(untilText("es-AR", moment), new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(moment)))

// 4. Estados y avisos por código.
assert.equal(CONSULTATION_PRESENTATION.draft.label, "Por terminar", "campo heredado para Inicio y el tablero")
assert.equal(consultationPresentation("validated", translator("en-US", "consultations")).label, "Confirmed")
assert.equal(microphoneError(Object.assign(new Error("x"), { name: "NotAllowedError" })), "denied")
assert.equal(microphoneError(new Error("x")), "unavailable")

// 5. PDF: rótulos por idioma de la consulta; el español conserva el texto anterior.
const { voicePdfContent, renderVoicePdf } = load("lib/reports/voice-pdf.tsx")
const source = { id: "11111111-1111-4111-8111-111111111111", date: "2026-10-01T15:00:00Z", revision: 2, document: { ...emptyDocument(), reason: "" } }
const snapshot = {
  generation: 1, document: full, sources: [source], confirmedAt: moment, aiState: "failed", revision: 3,
  patient: { full_name: "Paciente Ficticia", dni: null, birth_date: null },
  doctor: { name: "Dra. Ficticia", license_number: null },
}
const spanish = voicePdfContent(snapshot, "es")
assert.deepEqual(spanish.header, [
  "Paciente Ficticia",
  "Documento no informado",
  "Dra. Ficticia · Matrícula No informada",
  `Versión 3 · ${careDateTime(moment, "America/Argentina/Tucuman")}`,
])
assert.equal(spanish.title, "BataGris · Consulta médica")
assert.equal(spanish.aiIncomplete, "Análisis IA no completado; revisión manual.")
assert.equal(spanish.sources[0].text, `${new Date(source.date).toLocaleDateString("es-AR")} · Consulta previa · versión 2 · ${source.id}`)
assert.equal(spanish.footer(1, 2), "Documento confirmado por el profesional · 1 / 2")
assert.deepEqual(spanish.sections.map(({ label, text }) => [label, text]), documentSections(full).filter(([, text]) => text.trim()))
assert.deepEqual(voicePdfContent(snapshot, null).header, spanish.header, "sin idioma guardado, español")

const pdfEn = voicePdfContent({ ...snapshot, patient: { ...snapshot.patient, dni: "30123456" }, doctor: { ...snapshot.doctor, license_number: "MN 1" } }, "en")
assert.deepEqual(pdfEn.header, ["Paciente Ficticia", "ID 30123456", "Dra. Ficticia · License no. MN 1", "Version 3 · Oct 22, 2026, 3:20 AM"])
assert.equal(pdfEn.sources[0].text, `Oct 1, 2026 · Previous consultation · version 2 · ${source.id}`)
assert.equal(pdfEn.sections.find(({ id }) => id === "triage").label, "Suggested priority")
assert.match(pdfEn.disclaimer, /^Five-level suggested priority/)
for (const language of ["es", "en"]) {
  const pdf = await renderVoicePdf(snapshot, language)
  assert.equal(Buffer.from(pdf).subarray(0, 5).toString("latin1"), "%PDF-")
}
console.log("Voice i18n: español igual a voice.v1, inglés del glosario (C-05), fechas por idioma y PDF por idioma de la consulta OK")
