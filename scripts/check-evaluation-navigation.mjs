import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
import { fixture } from "./fixtures/ux04b.mjs"
const { EVALUATION_ORDER, medicalPendingTargets, nextReviewTarget } = load(
  "lib/consultations/evaluation-navigation.ts",
)
const { INITIAL_SECTION_STATE, reviewRequest } = load("lib/consultations/review.ts")
const { REQUIRED_SECTION_KEYS } = load("lib/schemas/clinical-validation.ts")
const { emptyMedicalResult } = load("lib/schemas/medical-result.ts")
const { emptyCarePlan } = load("lib/schemas/care-plan.ts")
assert.deepEqual([...EVALUATION_ORDER].sort(), [...REQUIRED_SECTION_KEYS].sort())
const states = Object.fromEntries(REQUIRED_SECTION_KEYS.map((key) => [key, { ...INITIAL_SECTION_STATE }]))
let active = null
for (const expected of EVALUATION_ORDER) {
  active = nextReviewTarget(states, [], active)
  assert.equal(active, expected)
  states[active].action = "accepted"
}
assert.equal(nextReviewTarget(states, [], active), undefined)
assert(reviewRequest(fixture, states, ""), "legacy: the same nine decisions still produce a valid signature")
states.resumenClinico = { action: "edited", editedText: "  ", note: "" }
assert.equal(nextReviewTarget(states, [], "disclaimer"), "resumenClinico")
assert.equal(reviewRequest(fixture, states, ""), null)
states.resumenClinico = { action: "rejected", editedText: "Texto conservado", note: "" }
assert.equal(nextReviewTarget(states, [], "disclaimer"), "resumenClinico")
states.resumenClinico.note = "No corresponde al registro"
const result = { ...emptyMedicalResult(), carePlan: emptyCarePlan() }
assert.deepEqual(medicalPendingTargets(result, fixture, states), ["triage", "followup"])
assert.equal(result.diagnosticos.length, 0, "accepting the differential does not add diagnoses")
result.triage.fundamento = "Sin clasificación en este caso ficticio."
assert.equal(
  nextReviewTarget(states, medicalPendingTargets(result, fixture, states), "pautasAlarma"),
  "followup",
)
result.carePlan.followUpRequired = false
result.carePlan.referralDecision = "not_applicable"
assert(reviewRequest(fixture, states, "", result))
result.indicaciones = { estado: "informado", valor: "" }
assert.deepEqual(medicalPendingTargets(result, fixture, states), ["sugerenciasMedicas"])
result.indicaciones.valor = "Indicación ficticia."
result.observaciones = [
  {
    id: "26000000-0000-4000-8000-000000000001",
    evolucion: "persistente",
    texto: "Observación ficticia",
    referenciaConsulta: null,
    referenciaObservacion: null,
  },
]
assert.deepEqual(medicalPendingTargets(result, fixture, states), ["datosClinicosEstructurados"])
assert.equal(reviewRequest(fixture, states, "", result), null)
console.log(
  "OK: las nueve decisiones se conservan; pendientes reales de edición, rechazo, clasificación, indicaciones, referencias y seguimiento tienen destino; v1/v2 mantienen su contrato de firma",
)
