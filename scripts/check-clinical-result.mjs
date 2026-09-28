import assert from "node:assert/strict"
import fs from "node:fs"
import { load, contract } from "./lib/load-ts.mjs"
import { fixture } from "./fixtures/ux04b.mjs"
const { medicalResultSchema, emptyMedicalResult } = load("lib/schemas/medical-result.ts")
const { partialMedicalResultSchema, partialReviewSchema } = load("lib/schemas/partial-review.ts")
const { clinicalValidationSchema, buildSectionOriginals, SECTION_LABELS } = load(
  "lib/schemas/clinical-validation.ts",
)
const { reviewRequest } = load("lib/consultations/review.ts")
const { packReview, unpackReview } = load("lib/consultations/partial-review.ts")
const result = {
  ...emptyMedicalResult(),
  triage: { origen: "sin_clasificacion", fundamento: "Sin clasificación final en este fixture" },
}
assert(medicalResultSchema.safeParse(result).success)
assert(!medicalResultSchema.safeParse({ ...result, extra: true }).success)
assert(!medicalResultSchema.safeParse(emptyMedicalResult()).success)
assert(partialMedicalResultSchema.safeParse(emptyMedicalResult()).success)
const sections = Object.entries(buildSectionOriginals(fixture)).map(([sectionKey, original]) => ({
  sectionKey,
  label: SECTION_LABELS[sectionKey],
  original,
  final: original,
  action: "accepted",
}))
const output = {
  validationVersion: "clinical-validation.v2",
  sourceAiMetadata: fixture.metadata,
  sections,
  medicalResult: result,
  validatedByDoctorAt: "2026-09-23T12:00:00Z",
}
assert(clinicalValidationSchema.safeParse(output).success)
assert(
  !clinicalValidationSchema.safeParse({ ...output, validationVersion: "clinical-validation.v1" }).success,
)
const states = Object.fromEntries(
  sections.map((s) => [s.sectionKey, { action: "accepted", editedText: "", note: "" }]),
)
assert.deepEqual(reviewRequest(fixture, states, "", result).medicalResult.diagnosticos, [])
const recovered = unpackReview(packReview(fixture, states, "", result), {})
assert.deepEqual(recovered.medicalResult, result)
const iaTriage = {
  ...result,
  triage: {
    origen: "ia_aceptada",
    nivel: fixture.analysis.triage.nivel,
    fundamento: fixture.analysis.triage.fundamento,
  },
}
assert(reviewRequest(fixture, states, "", iaTriage))
assert.equal(
  reviewRequest(
    fixture,
    { ...states, triage: { action: "rejected", note: "Rechazado", editedText: "" } },
    "",
    iaTriage,
  ),
  null,
)
assert.equal(
  reviewRequest(fixture, states, "", { ...iaTriage, triage: { ...iaTriage.triage, nivel: "emergencia" } }),
  null,
)
assert(
  !partialReviewSchema.safeParse({
    ...packReview(fixture, states, "", result),
    medicalResult: { ...result, extra: true },
  }).success,
)
const sql = fs.readFileSync("supabase/migrations/202609260002_consultation_care_plan.sql", "utf8")
const contracts = sql.match(/case when pending then '([^']+)'::jsonb else '([^']+)'::jsonb end/)
assert.deepEqual(JSON.parse(contracts[1]), contract(partialMedicalResultSchema))
assert.deepEqual(JSON.parse(contracts[2]), contract(medicalResultSchema))
console.log(
  "OK: v1/v2, resultado explícito, triage, diagnóstico vacío, parcial incompleto, recuperación y paridad SQL estructural",
)
