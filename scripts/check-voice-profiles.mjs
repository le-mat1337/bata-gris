import assert from "node:assert/strict"
import fs from "node:fs"
import vm from "node:vm"
import ts from "typescript"
import { load } from "./lib/load-ts.mjs"
import { estimatedCost } from "./lib/voice-evaluation-cost.mjs"

const { generate } = load("lib/voice/processor.ts")
const { emptyDocument } = load("lib/voice/contracts.ts")
const { MODEL, PROMPT_VERSION, ENGLISH_PROMPT_VERSION, TRANSCRIPTION_MODEL, TRANSCRIPTION_PROMPT_VERSION, ENGLISH_TRANSCRIPTION_PROMPT_VERSION, instructions, resolveAnalysisProfile, resolveTranscriptionProfile } = load("lib/voice/prompt.ts")
const legacy = load("supabase/functions/_shared/voice/prompt-v1.ts")
const english = load("supabase/functions/_shared/voice/prompt-en.ts")
const oldJob = { model: legacy.MODEL, prompt_version: legacy.PROMPT_VERSION }
const newJob = { model: MODEL, prompt_version: PROMPT_VERSION }
// ADR-042: English consultations (voice_sessions.language='en') get their own pinned profiles.
const enJob = { model: MODEL, prompt_version: ENGLISH_PROMPT_VERSION }
const esTranscription = { model: TRANSCRIPTION_MODEL, prompt_version: TRANSCRIPTION_PROMPT_VERSION }
const enTranscription = { model: TRANSCRIPTION_MODEL, prompt_version: ENGLISH_TRANSCRIPTION_PROMPT_VERSION }
const input = { document: emptyDocument(), transcript: "Caso ficticio", sources: [], age: 40, missingAudio: false }
const providerBody = { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(emptyDocument()) }] }] }
const requests = []
const originalFetch = globalThis.fetch
try {
  globalThis.fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) })
    return Response.json(providerBody)
  }
  await generate(input, "test-key", oldJob)
  await generate(input, "test-key", newJob)
  await generate(input, "test-key")
  await generate(input, "test-key", enJob)
  assert.equal(requests[0].body.model, "gpt-5.4-mini")
  assert.equal(requests[0].body.instructions, legacy.instructions, "pending v1 jobs retain the exact legacy prompt")
  assert.equal(requests[1].body.model, "gpt-6.1-sol")
  assert.equal(requests[1].body.instructions, instructions)
  assert.deepEqual(requests[1], requests[2], "default generation matches new queued jobs")
  assert.equal(requests[3].body.model, "gpt-6.1-sol")
  assert.equal(requests[3].body.instructions, english.instructions, "English jobs use the English prompt")
  assert.notEqual(english.instructions, instructions)
  assert.deepEqual({ ...requests[3].body, instructions: null }, { ...requests[1].body, instructions: null }, "same model, schema, tools and limits as v2")
  for (const request of requests) {
    assert.equal(request.url, "https://api.openai.com/v1/responses")
    assert.equal(request.body.store, false)
    assert.equal(request.body.reasoning.effort, "low")
    assert.equal(request.body.max_output_tokens, 10000)
    assert.equal(request.body.text.format.strict, true)
    assert.equal(request.body.tools[0].type, "web_search")
    assert.deepEqual(JSON.parse(request.body.input), input)
    assert(!("temperature" in request.body))
  }
  for (const bad of [
    { model: MODEL, prompt_version: legacy.PROMPT_VERSION },
    { model: legacy.MODEL, prompt_version: PROMPT_VERSION },
    { model: MODEL, prompt_version: "voice-consultation.v99" },
    { model: legacy.MODEL, prompt_version: ENGLISH_PROMPT_VERSION },
    { model: MODEL, prompt_version: "voice-consultation.en.v2" },
    { model: MODEL, prompt_version: "__proto__" },
    { model: MODEL, prompt_version: "constructor" },
    { model: MODEL }, {},
  ]) await assert.rejects(generate(input, "test-key", bad), /unknown_analysis_profile/)
  await assert.rejects(generate({ ...input, missingAudio: true }, "test-key"), /missing_audio/)
  assert.equal(requests.length, 4, "invalid jobs never call the provider")
  assert(Object.isFrozen(resolveAnalysisProfile(oldJob)))
  assert(Object.isFrozen(resolveAnalysisProfile(newJob)))
  assert(Object.isFrozen(resolveAnalysisProfile(enJob)))
  assert.deepEqual([oldJob, newJob, enJob].map(j => resolveAnalysisProfile(j).language), ["es", "es", "en"])
  // Transcription registry: Spanish unchanged, English separate, analysis ids are not transcription profiles.
  assert.deepEqual([esTranscription, enTranscription].map(j => resolveTranscriptionProfile(j).language), ["es", "en"])
  assert(Object.isFrozen(resolveTranscriptionProfile(esTranscription)) && Object.isFrozen(resolveTranscriptionProfile(enTranscription)))
  for (const bad of [
    { model: TRANSCRIPTION_MODEL, prompt_version: PROMPT_VERSION },
    { model: "gpt-4o-mini-transcribe", prompt_version: ENGLISH_TRANSCRIPTION_PROMPT_VERSION },
    { model: "unknown", prompt_version: TRANSCRIPTION_PROMPT_VERSION },
    { model: TRANSCRIPTION_MODEL, prompt_version: "__proto__" },
    { model: TRANSCRIPTION_MODEL }, {},
  ]) assert.throws(() => resolveTranscriptionProfile(bad), /unknown_transcription_profile/)

  // Provider failures remain failures, with no retry against a different model.
  let calls = 0
  globalThis.fetch = async () => { calls++; return Response.json({}, { status: 403 }) }
  await assert.rejects(generate(input, "test-key", newJob), /provider_403/)
  assert.equal(calls, 1)
  for (const body of [
    { status: "incomplete", output: [] },
    { status: "completed", output: [{ type: "message", content: [{ type: "refusal" }] }] },
  ]) {
    globalThis.fetch = async () => Response.json(body)
    await assert.rejects(generate(input, "test-key"), /incomplete_response|provider_refusal/)
  }
} finally { globalThis.fetch = originalFetch }

// Exercise the actual Edge worker with a fake database/provider. It must pass job metadata.
const code = ts.transpileModule(fs.readFileSync("supabase/functions/voice-worker/index.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
for (const { metadata, kind, unknown = false } of [
  ...[oldJob, newJob, enJob].map(metadata => ({ metadata, kind: "analyze" })),
  { metadata: { model: "unknown", prompt_version: PROMPT_VERSION }, kind: "analyze", unknown: true },
  { metadata: { model: "unknown", prompt_version: ENGLISH_PROMPT_VERSION }, kind: "analyze", unknown: true },
  { metadata: { model: "gpt-4o-transcribe", prompt_version: "voice-consultation.v1" }, kind: "transcribe" },
  { metadata: { model: "gpt-4o-transcribe", prompt_version: "voice-consultation.en.v1" }, kind: "transcribe" },
  { metadata: { model: "unknown", prompt_version: "voice-consultation.v1" }, kind: "transcribe", unknown: true },
  { metadata: { model: "gpt-4o-transcribe", prompt_version: "voice-consultation.v2" }, kind: "transcribe", unknown: true },
]) {
  let serve, pending, received, transcribedWith, completion, downloaded = false
  const job = { ...metadata, kind, id: "fixture-job", lease: "fixture-lease", input, segment: { path: "fixture.wav", samples: 1, sha256: "fixture-hash" } }
  const db = { rpc: async (name, args) => {
    if (name === "voice_expired_files") return { data: [] }
    if (name === "voice_claim") return { data: job }
    if (name === "voice_complete") { completion = args; return { data: true } }
    throw Error(`Unexpected RPC ${name}`)
  }, storage: { from: () => ({ download: async () => { downloaded = true; return { data: new Blob(["fixture-audio"]) } } }) } }
  const secret = "fixture-worker-secret-with-32-characters"
  const context = {
    exports: {}, Response, AbortSignal, console,
    Deno: { env: { get: name => name === "VOICE_WORKER_SECRET" ? secret : name === "SB_REGION" ? "eu-central-1" : "fixture" }, serve: callback => { serve = callback } },
    EdgeRuntime: { waitUntil: task => { pending = task } },
    fetch: async (_url, options) => {
      assert.equal(options.headers["x-region"], "eu-central-1", "Worker continuation stays in the invocation region")
      return Response.json({})
    },
    require: name => {
      if (name === "@supabase/supabase-js") return { createClient: () => db }
      if (name.endsWith("/prompt.ts")) return load("lib/voice/prompt.ts")
      if (name.endsWith("/processor.ts")) return { transcribe: async (_audio, samples, sha256, _key, profile) => {
        assert.equal(samples, job.segment.samples)
        assert.equal(sha256, job.segment.sha256)
        transcribedWith = profile
        resolveTranscriptionProfile(profile)
        return "Transcripción ficticia"
      }, generate: async (value, _key, profile) => {
        received = profile
        assert.deepEqual(value, input)
        resolveAnalysisProfile(profile)
        return emptyDocument()
      } }
      throw Error(`Unexpected import ${name}`)
    },
  }
  vm.runInNewContext(code, context)
  await serve(new Request("https://fixture.invalid", { method: "POST", headers: { "x-voice-worker-secret": secret } }))
  await pending
  if (kind === "analyze") assert.equal(received, job)
  assert.equal(completion.p_job, job.id)
  assert.equal(completion.p_lease, job.lease)
  if (unknown) {
    assert.equal(completion.p_output, null)
    assert.equal(completion.p_error, "processing_failed")
    assert.equal(downloaded, false)
  } else if (kind === "transcribe") {
    assert.equal(downloaded, true)
    assert.equal(transcribedWith, job, "the worker passes the job profile to transcribe()")
    assert.equal(completion.p_output, "Transcripción ficticia")
  } else assert.deepEqual(completion.p_output, emptyDocument())
}
console.log("Voice profiles: queued v1/v2/en routing, es/en transcription profiles, unknown profiles, worker recovery and provider contract OK")
const cost = estimatedCost({ usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 200, cache_write_tokens: 300 }, output_tokens: 100, output_tokens_details: { reasoning_tokens: 60 } }, output: [{ type: "web_search_call" }] }, "gpt-6.1-sol")
assert.equal(cost.usd, .01277, "cache writes replace base input billing; reasoning is already in output")
assert.equal(estimatedCost({}, "gpt-6.1-sol"), null, "unknown usage is not free usage")
console.log("Evaluation cost accounting: cache writes, reasoning tokens and search fees OK")
