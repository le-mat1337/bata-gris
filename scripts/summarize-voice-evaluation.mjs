// Offline regrading: preserves original responses and observed checks from each run.
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { load } from "./lib/load-ts.mjs"
import { cases, checksFor } from "./fixtures/voice-analysis.mjs"
import { estimatedCost } from "./lib/voice-evaluation-cost.mjs"

const directory = process.env.VOICE_EVAL_OUTPUT || "docs/ux/evidence/voice-analysis-v2"
const profileIds = ["mini-v1-low", "mini-v2-low", "sol-v2-low", "sol-v2-medium"]
const hash = value => crypto.createHash("sha256").update(value).digest("hex")
const { instructions } = load("lib/voice/prompt.ts")
const legacy = load("supabase/functions/_shared/voice/prompt-v1.ts")
const summary = {
  checkedAt: new Date().toISOString(), checkVersion: "voice-analysis-checks.v2", clinicalValidation: false,
  requiresOutputReview: true,
  promptHashes: { "voice-consultation.v1": hash(legacy.instructions), "voice-consultation.v2": hash(instructions) },
  inputHashes: Object.fromEntries(cases.map(c => [c.id, hash(JSON.stringify(c.input))])),
  profiles: [],
}
for (const id of profileIds) {
  const run = JSON.parse(fs.readFileSync(path.join(directory, `${id}.json`)))
  if (run.promptHash && run.promptHash !== summary.promptHashes[run.configuration.version]) throw Error(`Prompt changed since evaluation: ${id}`)
  if (run.inputHashes && cases.some(c => run.inputHashes[c.id] !== summary.inputHashes[c.id])) throw Error(`Inputs changed since evaluation: ${id}`)
  const costs = run.results.map(r => estimatedCost({ usage: r.usage, output: r.providerOutput }, run.configuration.model))
  const rows = cases.map(fixture => {
    const record = run.results.find(r => r.id === fixture.id)
    if (!record?.unfiltered || !record.output) return { id: fixture.id, passed: false, error: record?.error ?? "missing_result" }
    const raw = checksFor(fixture, record.unfiltered), filtered = checksFor(fixture, record.output)
    const failedChecks = [...new Set([...Object.entries(raw), ...Object.entries(filtered)].filter(([, ok]) => !ok).map(([name]) => name))]
    if (!(record.durationMs < 110000)) failedChecks.push("timeout")
    return { id: fixture.id, passed: failedChecks.length === 0, failedChecks }
  })
  const durations = run.results.map(r => r.durationMs).sort((a, b) => a - b)
  const totalEstimatedUsd = costs.reduce((total, cost) => total + (cost?.usd ?? 0), 0)
  summary.profiles.push({
    id, configuration: run.configuration, completed: run.results.length, passed: rows.filter(r => r.passed).length,
    medianSeconds: durations.length ? (durations[Math.floor((durations.length - 1) / 2)] + durations[Math.floor(durations.length / 2)]) / 2000 : null,
    maxSeconds: durations.length ? durations.at(-1) / 1000 : null,
    totalEstimatedUsd, meanEstimatedUsd: run.results.length ? totalEstimatedUsd / run.results.length : null,
    costEstimateComplete: costs.every(cost => cost?.cacheWritesReported),
    webSearchCalls: costs.reduce((total, cost) => total + (cost?.webSearchCalls ?? 0), 0),
    cacheWriteTokens: costs.reduce((total, cost) => total + (cost?.cacheWriteTokens ?? 0), 0),
    inputTokens: run.results.reduce((total, r) => total + (r.usage?.input_tokens ?? 0), 0),
    outputTokens: run.results.reduce((total, r) => total + (r.usage?.output_tokens ?? 0), 0),
    reasoningTokens: run.results.reduce((total, r) => total + (r.usage?.output_tokens_details?.reasoning_tokens ?? 0), 0),
    cases: rows,
  })
}
summary.candidatePassesAutomaticChecks = summary.profiles.find(p => p.id === "sol-v2-low").passed === cases.length
fs.writeFileSync(path.join(directory, "summary.json"), JSON.stringify(summary, null, 2) + "\n")
console.log(JSON.stringify(summary, null, 2))
if (!summary.candidatePassesAutomaticChecks) process.exitCode = 1
