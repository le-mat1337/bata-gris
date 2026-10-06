// Explicit local verification with a fixed fictitious example; never reads patient tables.
import fs from "node:fs"
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local")
assert(process.env.OPENAI_API_KEY, "OPENAI_API_KEY is required")
const { generate } = load("lib/voice/processor.ts"), { emptyDocument } = load("lib/voice/contracts.ts")
const { MODEL, PROMPT_VERSION } = load("lib/voice/prompt.ts")
// This fixture contains no patient data; expose provider validation diagnostics only here.
const originalFetch = globalThis.fetch
globalThis.fetch = async (...args) => {
  const response = await originalFetch(...args)
  if (!response.ok) {
    const failure = await response.clone().json().catch(() => ({}))
    console.error(JSON.stringify({ status: response.status, error: failure.error }))
  }
  return response
}
const started = Date.now()
const output = await generate({ document: emptyDocument(), sources: [], age: 40, transcript: "Caso completamente ficticio para una prueba técnica. Paciente de cuarenta años consulta por malestar inespecífico desde ayer. Niega fiebre. No se informan alergias, medicación habitual, presión arterial ni otros signos vitales. El médico propone completar la evaluación; no indica fármacos ni confirma diagnósticos.", missingAudio: false }, process.env.OPENAI_API_KEY)
assert(output.summary.trim()); assert(output.diagnoses.every(d => d.status === "provisional")); assert.equal(output.medicationOptions.length, 0)
assert(output.triage.level === null || [1, 2, 3, 4, 5].includes(output.triage.level))
assert(output.limitations.length)
const result = { checkedAt: new Date().toISOString(), durationMs: Date.now() - started, model: MODEL, promptVersion: PROMPT_VERSION, reasoningEffort: "low", structuredOutput: true, noGeneratedPrescription: true, clinicalValidation: false }
fs.mkdirSync("docs/ux/evidence/voice", { recursive: true }); fs.writeFileSync("docs/ux/evidence/voice/provider.json", JSON.stringify(result, null, 2))
console.log(JSON.stringify(result))
