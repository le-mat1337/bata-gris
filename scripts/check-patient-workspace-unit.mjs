import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { createRequire } from "node:module"
import ts from "typescript"
const require = createRequire(import.meta.url)
const cache = new Map()
function load(file) {
  file = path.resolve(file)
  if (cache.has(file)) return cache.get(file)
  const mod = { exports: {} }
  cache.set(file, mod.exports)
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText
  vm.runInThisContext(`(function(module,exports,require){${code}\n})`)(mod, mod.exports, (id) =>
    id.startsWith("@/")
      ? load(id.slice(2) + ".ts")
      : id.startsWith(".")
        ? load(path.resolve(path.dirname(file), id) + ".ts")
        : require(id),
  )
  return mod.exports
}

const { detailsInput, validateDetails, detailsUpdate } = load("lib/patients/details.ts")
const { registrationPayload } = load("lib/patients/registration.ts")
const { historyCard } = load("lib/patients/history.ts")
const { emptyMedicalResult } = load("lib/schemas/medical-result.ts")
const { PENDING_STATUSES } = load("lib/home/dates.ts")
const old = {
  full_name: "Nombre histórico indivisible",
  first_name: null,
  last_name: null,
  country: "Argentina",
  nationality: "Histórica",
  birth_date: null,
  dni: null,
  phone: null,
  email: null,
  coverage_status: "unknown",
}
const original = detailsInput(old)
assert.equal(original.firstName, "")
const coverage = { ...original, coverageStatus: "with_coverage", coverage: "Cobertura ficticia" }
assert.deepEqual(validateDetails(coverage, original), {})
const change = detailsUpdate(coverage, original)
assert.equal(change.coverage, "Cobertura ficticia")
assert.equal("full_name" in change, false)
assert.equal("nationality" in change, false)
assert.equal("country" in change, false)
const invalid = { ...original, firstName: "Ada", birthDateUnknown: false, birthDate: "2999-01-01" }
assert(validateDetails(invalid, original).birthDate)
assert(validateDetails(invalid, original).lastName)
assert(validateDetails({ ...original, noContact: false, email: "mal" }, original).email)
assert(
  validateDetails(
    { ...original, noContact: false, email: "a@example.test", contactOwner: "responsible" },
    original,
  ).responsibleName,
)
assert(validateDetails({ ...original, coverageStatus: "with_coverage" }, original).coverage)
const noContact = registrationPayload({
  ...original,
  noContact: true,
  phone: "recuperable",
  email: "recuperable",
})
assert.equal(noContact.phone, "")
const c = {
  id: "test",
  status: "ai_generated",
  created_at: "2026-09-25T12:00:00Z",
  clinical_summary: "Resumen confirmado guardado",
  structured_data: { motivoConsulta: { estado: "no_informado" } },
  doctor_validated_output: null,
  follow_up_required: null,
  interconsultation_decision: null,
}
const medical = emptyMedicalResult()
medical.motivo = { estado: "informado", valor: "Motivo registrado" }
medical.hallazgos = { estado: "negado_explicitamente" }
medical.diagnosticos = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    descripcion: "Diagnóstico ficticio",
    estado: "provisional",
    codificacion: null,
  },
]
const card = historyCard(c, {
  schemaVersion: "partial-review.v2",
  medicalResult: medical,
  sections: [],
  validationNotes: "",
})
assert.equal(card.reason, "Motivo registrado")
assert.equal(card.diagnoses[0].label, "Presuntivo")
assert(card.source.includes("pendiente"))
assert.equal(
  card.summary.find((s) => s.label === "Hallazgos relevantes").text,
  "Negado explícitamente",
)
assert.equal(card.summary.find((s) => s.label === "Indicaciones médicas").text, "No registrado")
assert.equal(
  historyCard(
    { ...c, status: "validated" },
    {
      schemaVersion: "partial-review.v2",
      medicalResult: medical,
      sections: [],
      validationNotes: "",
    },
  ).diagnoses.length,
  0,
)
assert(historyCard({ ...c, status: "validated" }).source.includes("histórico"))
assert.deepEqual(PENDING_STATUSES, ["draft", "summarized", "ai_generated", "transcribed"])
console.log(
  "OK: edición de campos actuales, preservación histórica, validaciones por grupo, excepciones, procedencia clínica y estados pendientes",
)
const { REQUIRED_SECTION_KEYS, clinicalValidationSchema } = load(
  "lib/schemas/clinical-validation.ts",
)
const validation = {
  validationVersion: "clinical-validation.v2",
  sourceAiMetadata: { promptVersion: "test", modelUsed: "test" },
  validatedByDoctorAt: "2026-09-25T13:00:00Z",
  sections: REQUIRED_SECTION_KEYS.map((sectionKey) => ({
    sectionKey,
    label: sectionKey,
    action: "rejected",
    original: null,
    final: null,
    note: "No corresponde",
  })),
  medicalResult: {
    ...medical,
    triage: { origen: "sin_clasificacion", fundamento: "Sin clasificación médica" },
  },
}
assert(clinicalValidationSchema.safeParse(validation).success)
const validated = historyCard({ ...c, status: "validated", doctor_validated_output: validation })
assert.equal(validated.source, "Resultado médico validado")
assert.equal(validated.diagnoses[0].label, "Presuntivo")
validation.medicalResult.diagnosticos[0].estado = "confirmado"
assert.equal(
  historyCard({ ...c, status: "validated", doctor_validated_output: validation }).diagnoses[0]
    .label,
  "Confirmado",
)
const legacy = { ...validation, validationVersion: "clinical-validation.v1" }
delete legacy.medicalResult
legacy.sections[0] = { ...legacy.sections[0], action: "edited", final: "Texto histórico guardado" }
assert(
  historyCard({ ...c, status: "validated", doctor_validated_output: legacy }).summary.some(
    (s) => s.text === "Texto histórico guardado",
  ),
)
assert(
  !historyCard({ ...c, status: "validated", doctor_validated_output: legacy }).summary.some(
    (s) => s.text === "No corresponde",
  ),
)
console.log(
  "OK: resultados médicos validados, diagnósticos confirmados/presuntivos, secciones históricas editadas y exclusión de rechazos",
)
const historical = detailsInput({
  ...old,
  first_name: "Ana",
  last_name: "Pérez",
  nationality: "Dato histórico",
})
const renamed = detailsUpdate({ ...historical, firstName: "Ana María" }, historical)
assert.equal(renamed.full_name, "Ana María Pérez")
assert.equal("nationality" in renamed, false)
assert.equal("country" in renamed, false)
assert.equal(
  "phone" in detailsUpdate({ ...original, email: "a@example.test", noContact: false }, original),
  false,
)
console.log("OK: editar un campo no borra metadatos históricos de su misma pestaña")
const unknownDocument = detailsInput({ ...old, document_country: "AR" })
const unknownEdited = registrationPayload({
  ...unknownDocument,
  coverageStatus: "without_coverage",
})
assert.deepEqual(validateDetails(unknownEdited, unknownDocument), {})
assert.deepEqual(detailsUpdate(unknownEdited, unknownDocument), {
  coverage_status: "without_coverage",
})
console.log("OK: la edición no obliga a completar la identidad histórica por valores desactivados")
