// Paid API evaluation, fixed fictitious cases only. No database access, no retries.
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { load } from "./lib/load-ts.mjs"
import { cases, checksFor } from "./fixtures/voice-analysis.mjs"
import { estimatedCost } from "./lib/voice-evaluation-cost.mjs"

if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local")
if (!process.env.OPENAI_API_KEY) throw Error("OPENAI_API_KEY is required")
const { generate, validatedGeneration } = load("lib/voice/processor.ts")
const { documentSchema } = load("lib/voice/contracts.ts")
const { resolveAnalysisProfile } = load("lib/voice/prompt.ts")
const hash = value => crypto.createHash("sha256").update(value).digest("hex")
const configurations = [
  { id: "mini-v1-low", model: "gpt-5.4-mini", version: "voice-consultation.v1", effort: "low" },
  { id: "mini-v2-low", model: "gpt-5.4-mini", version: "voice-consultation.v2", effort: "low" },
  { id: "sol-v2-low", model: "gpt-6.1-sol", version: "voice-consultation.v2", effort: "low" },
  { id: "sol-v2-medium", model: "gpt-6.1-sol", version: "voice-consultation.v2", effort: "medium" },
]
const directory = process.env.VOICE_EVAL_OUTPUT || "docs/ux/evidence/voice-analysis-v2"
const selected = process.env.VOICE_EVAL_CONFIG
const runConfigurations = selected ? configurations.filter(c => c.id === selected) : configurations
if (!runConfigurations.length) throw Error("Unknown VOICE_EVAL_CONFIG")
fs.mkdirSync(directory, { recursive: true })
const originalFetch = globalThis.fetch
let failed = false
for (const configuration of runConfigurations) {
  const metadata = { model: configuration.version === "voice-consultation.v1" ? "gpt-5.4-mini" : "gpt-6.1-sol", prompt_version: configuration.version }
  const result = { checkedAt: new Date().toISOString(), configuration, promptHash: hash(resolveAnalysisProfile(metadata).instructions), inputHashes: Object.fromEntries(cases.map(c => [c.id, hash(JSON.stringify(c.input))])), clinicalValidation: false, requiresOutputReview: true, pricingSource: "https://developers.openai.com/api/docs/pricing", results: [] }
  for (const fixture of cases) {
    let raw, status, providerErrorCode
    // Evaluation-only overrides keep experimental combinations out of the production registry.
    globalThis.fetch = async (url, options) => {
      if (url !== "https://api.openai.com/v1/responses") throw Error("unexpected_evaluation_endpoint")
      const request = JSON.parse(options.body)
      request.model = configuration.model
      request.reasoning.effort = configuration.effort
      const response = await originalFetch(url, { ...options, body: JSON.stringify(request) })
      status = response.status
      const body = await response.clone().json()
      if (response.ok) raw = body
      else providerErrorCode = body.error?.code ?? body.error?.type ?? "provider_error"
      return response
    }
    const started = Date.now()
    let record
    try {
      const output = await generate(fixture.input, process.env.OPENAI_API_KEY, metadata)
      const rawText = raw.output.filter(x => x.type === "message").flatMap(x => x.content ?? []).filter(x => x.type === "output_text").map(x => x.text).join("")
      const unfiltered = documentSchema.parse(JSON.parse(rawText))
      const checks = checksFor(fixture, unfiltered)
      const filteredChecks = checksFor(fixture, validatedGeneration(raw))
      record = { id: fixture.id, durationMs: Date.now() - started, status, responseModel: raw.model, usage: raw.usage, cost: estimatedCost(raw, configuration.model), checks, filteredChecks, review: fixture.review, unfiltered, output, providerOutput: raw.output }
      record.passed = Object.values(checks).every(Boolean) && Object.values(filteredChecks).every(Boolean) && record.durationMs < 110000
    } catch (error) {
      record = { id: fixture.id, durationMs: Date.now() - started, status, error: error.cause?.code ?? error.message, providerErrorCode, usage: raw?.usage, cost: estimatedCost(raw, configuration.model), providerOutput: raw?.output, passed: false }
    } finally { globalThis.fetch = originalFetch }
    result.results.push(record)
    fs.writeFileSync(path.join(directory, `${configuration.id}.json`), JSON.stringify(result, null, 2) + "\n")
    console.log(JSON.stringify({ configuration: configuration.id, case: fixture.id, passed: record.passed, durationMs: record.durationMs, error: record.error, providerErrorCode, failedChecks: Object.entries(record.checks ?? {}).filter(([, ok]) => !ok).map(([name]) => name) }))
    if (!record.passed) failed = true
    // Authorization/access failures and network errors won't improve with more paid calls.
    if (record.error && (!status || [400, 401, 403, 404, 429].includes(status))) { process.exitCode = 1; break }
  }
  if (process.exitCode) break
}
if (failed) process.exitCode = 1
