// Paid API evaluation, fixed fictitious cases only. No database access, no retries.
// Usage: npm run eval:voice [-- --language es|en] [-- --dry-run]
// --dry-run validates the fixtures, builds the exact requests with the provider blocked and prints an upper-bound
// cost estimate; it never calls OpenAI and needs no key. --language en evaluates the English profile (ADR-042).
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { load } from "./lib/load-ts.mjs"
import { estimatedCost } from "./lib/voice-evaluation-cost.mjs"

const args = process.argv.slice(2)
const option = name => { const i = args.findIndex(a => a === name || a.startsWith(`${name}=`)); return i < 0 ? undefined : args[i].includes("=") ? args[i].split("=")[1] : args[i + 1] }
const language = option("--language") ?? "es"
if (!["es", "en"].includes(language)) throw Error("--language must be es or en")
const dryRun = args.includes("--dry-run")
const { cases, checksFor } = await import(language === "en" ? "./fixtures/voice-analysis.en.mjs" : "./fixtures/voice-analysis.mjs")

if (!dryRun && fs.existsSync(".env.local")) process.loadEnvFile(".env.local")
if (!dryRun && !process.env.OPENAI_API_KEY) throw Error("OPENAI_API_KEY is required")
const { generate, validatedGeneration } = load("lib/voice/processor.ts")
const { documentSchema } = load("lib/voice/contracts.ts")
const { resolveAnalysisProfile } = load("lib/voice/prompt.ts")
const hash = value => crypto.createHash("sha256").update(value).digest("hex")
const configurations = language === "en" ? [
  { id: "sol-en-v1-low", model: "gpt-6.1-sol", version: "voice-consultation.en.v1", effort: "low" },
] : [
  { id: "mini-v1-low", model: "gpt-5.4-mini", version: "voice-consultation.v1", effort: "low" },
  { id: "mini-v2-low", model: "gpt-5.4-mini", version: "voice-consultation.v2", effort: "low" },
  { id: "sol-v2-low", model: "gpt-6.1-sol", version: "voice-consultation.v2", effort: "low" },
  { id: "sol-v2-medium", model: "gpt-6.1-sol", version: "voice-consultation.v2", effort: "medium" },
]
const directory = process.env.VOICE_EVAL_OUTPUT || (language === "en" ? "docs/ux/evidence/voice-analysis-en" : "docs/ux/evidence/voice-analysis-v2")
const selected = process.env.VOICE_EVAL_CONFIG
const runConfigurations = selected ? configurations.filter(c => c.id === selected) : configurations
if (!runConfigurations.length) throw Error("Unknown VOICE_EVAL_CONFIG")
const metadataFor = configuration => ({ model: configuration.version === "voice-consultation.v1" ? "gpt-5.4-mini" : "gpt-6.1-sol", prompt_version: configuration.version })
const originalFetch = globalThis.fetch

if (dryRun) {
  // The provider is unreachable in this mode: any request other than the captured one fails.
  const ids = new Set()
  for (const fixture of cases) {
    assert(!ids.has(fixture.id), `duplicate case ${fixture.id}`); ids.add(fixture.id)
    documentSchema.parse(fixture.input.document)
    for (const source of fixture.input.sources) documentSchema.parse(source.document)
    assert(typeof fixture.input.transcript === "string" && fixture.input.transcript.trim(), `${fixture.id}: transcript`)
    assert(fixture.input.missingAudio === false && fixture.review?.trim(), `${fixture.id}: review note`)
    assert(Object.values(checksFor(fixture, fixture.input.document)).every(v => typeof v === "boolean"), `${fixture.id}: checks`)
  }
  const rows = []
  for (const configuration of runConfigurations) {
    const metadata = metadataFor(configuration)
    const profile = resolveAnalysisProfile(metadata)
    assert.equal(profile.language, language, "the profile writes in the evaluated language")
    for (const fixture of cases) {
      let request
      globalThis.fetch = async (url, options) => {
        if (url !== "https://api.openai.com/v1/responses" || request) throw Error("provider_blocked_in_dry_run")
        request = JSON.parse(options.body)
        return Response.json({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(fixture.input.document) }] }] })
      }
      try { await generate(fixture.input, "dry-run-not-a-key", metadata) } finally { globalThis.fetch = originalFetch }
      assert.equal(request.instructions, profile.instructions)
      assert.equal(request.store, false)
      // Upper bound from docs/ux/evidence/voice-analysis-v2 (Sol/v2 peaked at 10,705 input and 796 output tokens with
      // one search, ~6,300 of them prompt, schema and tool): no cache, one search, 1,000 output tokens, and at least
      // 11,000 input tokens or ~3 characters per token of this request plus 7,000 for tool, schema and search results.
      const input_tokens = Math.max(11000, Math.ceil((request.instructions.length + request.input.length) / 3) + 7000)
      const cost = estimatedCost({ usage: { input_tokens, input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 }, output_tokens: 1000 }, output: [{ type: "web_search_call" }] }, configuration.model)
      rows.push({ configuration: configuration.id, case: fixture.id, inputTokens: input_tokens, usd: Number(cost.usd.toFixed(4)) })
    }
  }
  for (const row of rows) console.log(JSON.stringify(row))
  console.log(JSON.stringify({ dryRun: true, language, cases: cases.length, configurations: runConfigurations.map(c => c.id), requests: rows.length, estimatedUsdUpperBound: Number(rows.reduce((s, r) => s + r.usd, 0).toFixed(3)), providerCalls: 0, output: directory }))
  process.exit(0)
}

fs.mkdirSync(directory, { recursive: true })
let failed = false
for (const configuration of runConfigurations) {
  const metadata = metadataFor(configuration)
  const profile = resolveAnalysisProfile(metadata)
  const result = { checkedAt: new Date().toISOString(), configuration, language, promptHash: hash(profile.instructions), inputHashes: Object.fromEntries(cases.map(c => [c.id, hash(JSON.stringify(c.input))])), clinicalValidation: false, requiresOutputReview: true, pricingSource: "https://developers.openai.com/api/docs/pricing", results: [] }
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
      const filteredChecks = checksFor(fixture, validatedGeneration(raw, profile.language))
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
