declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void }
import { createClient } from "@supabase/supabase-js"
import { generate, transcribe } from "../_shared/voice/processor.ts"
import { TRANSCRIPTION_MODEL, TRANSCRIPTION_PROMPT_VERSION } from "../_shared/voice/prompt.ts"

const url = Deno.env.get("SUPABASE_URL")!, serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
// This private worker is the only clinical service-role client. It cannot be invoked by a doctor JWT.
const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
async function run() {
  const files = await db.rpc("voice_expired_files")
  if (!files.error && files.data?.length) await db.storage.from("consultation-audio").remove(files.data.map((f: { path: string }) => f.path))
  const result = await db.rpc("voice_claim")
  if (result.error || !result.data) return
  const job = result.data
  try {
    const key = Deno.env.get("OPENAI_API_KEY")
    if (!key) throw Error("provider_unavailable")
    let output: unknown
    if (job.kind === "transcribe") {
      if (job.model !== TRANSCRIPTION_MODEL || job.prompt_version !== TRANSCRIPTION_PROMPT_VERSION) throw Error("unknown_transcription_profile")
      const audio = await db.storage.from("consultation-audio").download(job.segment.path)
      if (audio.error || !audio.data) throw Error("audio_unavailable")
      output = await transcribe(await audio.data.arrayBuffer(), job.segment.samples, job.segment.sha256, key)
    } else output = await generate(job.input, key, job)
    const saved = await db.rpc("voice_complete", { p_job: job.id, p_lease: job.lease, p_output: output })
    if (saved.error) throw Error("completion_unavailable")
  } catch {
    await db.rpc("voice_complete", { p_job: job.id, p_lease: job.lease, p_output: null, p_error: "processing_failed" })
  }
  // Durable cron also wakes the queue if this best-effort continuation is interrupted.
  const secret = Deno.env.get("VOICE_WORKER_SECRET")!
  const region = Deno.env.get("SB_REGION")
  await fetch(`${url}/functions/v1/voice-worker`, { method: "POST", headers: { "x-voice-worker-secret": secret, ...(region ? { "x-region": region } : {}) }, body: "{}", signal: AbortSignal.timeout(5000) }).catch(() => {})
}
Deno.serve(async (request: Request) => {
  const secret = Deno.env.get("VOICE_WORKER_SECRET")
  if (request.method !== "POST" || !secret || secret.length < 32 || request.headers.get("x-voice-worker-secret") !== secret) return new Response(null, { status: 403 })
  EdgeRuntime.waitUntil(run().catch(() => { console.error("voice_worker_failed") }))
  return Response.json({ accepted: true }, { status: 202 })
})
