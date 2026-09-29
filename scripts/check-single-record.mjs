import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
import { generateObject } from "ai"
import { createOpenAI } from "@ai-sdk/openai"
const c = load("lib/record/contracts.ts")
const d = structuredClone(c.emptyRecord)
assert(c.recordDraftSchema.safeParse(d).success)
d.text = "Niega fiebre. Alergia histórica no reevaluada. Evaluación abierta."
d.plan.control = { timing: "En dos semanas", date: null, note: "Control según evolución" }
assert.equal(c.recordText(d), d.text + "\n\nControl: En dos semanas\nControl según evolución")
assert.equal(c.incorporationText("Hipótesis", "provisional"), "Diagnóstico médico (provisional): Hipótesis")
assert(!c.recordDraftSchema.safeParse({ ...d, transcript: "No persistir" }).success)
assert(!c.recordDraftSchema.safeParse({ ...d, sources: ["cc"] }).success)
assert(
  !c.quickIdentitySchema.safeParse({
    firstName: "Ana",
    lastName: "Ficticia",
    noLastName: false,
    dni: "",
    documentType: "dni",
    documentCountry: "AR",
    birthDate: "",
  }).success,
)
assert(
  c.quickIdentitySchema.safeParse({
    firstName: "Ana",
    lastName: "Ficticia",
    noLastName: false,
    dni: "",
    documentType: "dni",
    documentCountry: "AR",
    birthDate: "1990-05-20",
  }).success,
)
assert.equal(
  c.recordFingerprint({ text: "t", plan: { b: 2, a: 1 } }),
  c.recordFingerprint({ plan: { a: 1, b: 2 }, text: "t" }),
)
const output = {
  proposals: [],
  alerts: [],
  questions: [],
  limitations: ["Asistencia ficticia; requiere validación médica"],
}
let transport
const model = createOpenAI({
  apiKey: "no-network",
  fetch: async (_url, options) => {
    transport = JSON.parse(options.body)
    return new Response(
      JSON.stringify({
        id: "fixture",
        object: "chat.completion",
        created: 0,
        model: "gpt-5.4-mini",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: JSON.stringify(output) },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }),
      { headers: { "Content-Type": "application/json" } },
    )
  },
})("gpt-5.4-mini", { structuredOutputs: true })
const result = await generateObject({ model, schema: c.recordAnalysisSchema, prompt: "Caso ficticio" })
assert.deepEqual(result.object, output)
assert.equal(transport.response_format.json_schema.strict, true)
const duplicated = {
  ...output,
  alerts: [
    { id: "x", text: "Alerta" },
    { id: "x", text: "Otra" },
  ],
}
assert(!c.recordAnalysisSchema.safeParse(duplicated).success)
console.log(
  "OK: canonical text, explicit diagnosis state, minimum identity, no transcript persistence, stable JSONB equality, strict provider transport, unique observations",
)
