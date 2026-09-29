// Explicit real-provider smoke test with one synthetic case; never reads patient data.
import assert from "node:assert/strict"
import fs from "node:fs"
import { generateObject } from "ai"
import { openai } from "@ai-sdk/openai"
import { load } from "./lib/load-ts.mjs"
process.loadEnvFile(".env.local")
if (!process.env.OPENAI_API_KEY) throw Error("OPENAI_API_KEY is required")
const { recordAnalysisSchema } = load("lib/record/contracts.ts")
const { recordReviewPrompt, RECORD_REVIEW_VERSION } = load("lib/prompts/record-review.v1.ts")
const { CLINICAL_ANALYSIS_MODEL } = load("lib/prompts/clinical-analysis.v2.ts")
const input = {
  text: "Caso ficticio de prueba de software. Consulta por molestia leve de rodilla de un día. Niega fiebre y traumatismo. Se registra evaluación médica abierta y control según evolución. Alergias y medicación no informadas.",
  sources: [],
  captureVersion: 0,
  age: null,
  ageSource: null,
}
const result = await generateObject({
  model: openai(CLINICAL_ANALYSIS_MODEL, { structuredOutputs: true }),
  schema: recordAnalysisSchema,
  ...recordReviewPrompt(input),
  temperature: 0.2,
  maxRetries: 0,
  abortSignal: AbortSignal.timeout(150000),
})
assert(recordAnalysisSchema.safeParse(result.object).success)
fs.mkdirSync("docs/ux/evidence/single-record", { recursive: true })
fs.writeFileSync(
  "docs/ux/evidence/single-record/provider.json",
  JSON.stringify(
    {
      model: CLINICAL_ANALYSIS_MODEL,
      promptVersion: RECORD_REVIEW_VERSION,
      input: "Caso ficticio sin identificadores ni datos de la base",
      counts: {
        proposals: result.object.proposals.length,
        alerts: result.object.alerts.length,
        questions: result.object.questions.length,
      },
      valid: true,
      tokens: result.usage,
      at: new Date().toISOString(),
    },
    null,
    2,
  ),
)
console.log(
  "OK: real provider returned a valid record-review.v1 response for one fictitious case; no clinical validation claimed",
)
