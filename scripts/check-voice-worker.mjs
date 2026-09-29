// Integración local real: voz sintética ficticia → Storage → worker → IA → cierre → purga.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local")
const settings = localTestSettings(), { wav } = load("lib/voice/audio.ts"), { documentSchema } = load("lib/voice/contracts.ts")
const secret = fs.readFileSync("/tmp/batagris-voice-worker.env", "utf8").match(/^VOICE_WORKER_SECRET=(.+)$/m)?.[1]
assert(secret && process.env.OPENAI_API_KEY, "Start npm run voice:worker first")
const sql = q => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
assert.equal(sql("select count(*) from voice_sessions;"), "0", "Isolated local clinical fixtures required")
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const endpoint = settings.API_URL + "/functions/v1/voice-worker", cid = randomUUID(), cap = randomUUID(), files = []
const kicked = () => fetch(endpoint, { method: "POST", headers: { "x-voice-worker-secret": secret }, body: "{}" })
async function rpc(name, args) { const r = await client.rpc(name, args); assert.ifError(r.error); assert.equal(r.data.status, 200, JSON.stringify(r.data)); return r.data }
const checks = [], started = Date.now(); let doctor
try {
  assert.equal((await fetch(endpoint, { method: "POST" })).status, 403)
  checks.push("Worker rechaza invocación sin secreto")
  const speech = await fetch("https://api.openai.com/v1/audio/speech", { method: "POST", headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "tts-1", voice: "alloy", response_format: "wav", input: "Prueba ficticia. Paciente de cuarenta años. Niega fiebre. Alergias no informadas. El médico propone completar la evaluación. No indica medicación." }), signal: AbortSignal.timeout(60000) })
  assert.equal(speech.status, 200, "synthetic fixture speech provider")
  const pcm = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-ar", "16000", "-ac", "1", "-f", "s16le", "pipe:1"], { input: Buffer.from(await speech.arrayBuffer()), maxBuffer: 10000000 })
  const samples = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength))
  const email = `voice-worker-${randomUUID()}@example.test`, password = randomBytes(20).toString("hex")
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(user.error); doctor = user.data.user.id
  assert.ifError((await admin.from("doctors").insert({ id: doctor, email, name: "Profesional ficticio", license_number: "TEST" })).error)
  assert.ifError((await client.auth.signInWithPassword({ email, password })).error)
  await rpc("voice_start", { p_operation: cid, p_identity: { first_name: "Caso", last_name: "Ficticio", full_name: "Caso Ficticio", no_last_name: false, dni: "32123456", document_type: "dni", document_country: "AR", birth_date: null } })
  await rpc("voice_command", { p_id: cid, p_request: { kind: "capture", operationId: randomUUID(), version: 0, captureId: cap, consent: true } })
  // No cron starts provider work until all segments are ready.
  sql("delete from voice_worker_config;")
  let count = 0
  for (let offset = 0; offset < samples.length; offset += 240000) {
    const part = samples.subarray(offset, offset + 240000), bytes = wav(part)
    const request = { captureId: cap, index: count++, samples: part.length, sha256: createHash("sha256").update(Buffer.from(bytes)).digest("hex") }
    const reserved = await rpc("voice_segment", { p_id: cid, p_request: request }); files.push(reserved.path)
    assert.ifError((await client.storage.from("consultation-audio").upload(reserved.path, bytes, { contentType: "audio/wav" })).error)
    await rpc("voice_segment", { p_id: cid, p_request: request, p_commit: true })
  }
  await rpc("voice_command", { p_id: cid, p_request: { kind: "generate", operationId: randomUUID(), version: 1, segmentCount: count } })
  assert.equal((await kicked()).status, 202)
  let record
  for (let i = 0; i < 90; i++) {
    record = (await rpc("voice_read", { p_id: cid })).record
    if (record.ai_state === "completed") break
    if (record.ai_state === "failed") throw Error(`Worker failed: ${record.error_code}`)
    if (i % 10 === 9) await kicked()
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  assert.equal(record.ai_state, "completed", "background job completion")
  const doc = documentSchema.parse(record.document); assert(doc.summary.trim()); assert(doc.diagnoses.every(d => d.status === "provisional")); assert.equal(doc.medicationOptions.length, 0)
  const transcript = sql(`select string_agg(transcript,' ' order by index) from voice_segments where consultation_id='${cid}';`)
  assert.match(transcript.toLowerCase(), /niega fiebre/); assert.match(transcript.toLowerCase(), /alergias no informadas/)
  checks.push("Audio sintético ficticio transcripto realmente; conserva negación y alergias no informadas")
  checks.push("Worker completa documento estructurado con OpenAI y sin posología sugerida")
  const unprivileged = await client.rpc("voice_claim"); assert(unprivileged.error)
  const anonymous = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
  assert((await anonymous.storage.from("consultation-audio").download(files[0])).error)
  checks.push("Cola privada y audio inaccesibles sin autorización")
  await rpc("voice_command", { p_id: cid, p_request: { kind: "finalize", operationId: randomUUID(), version: record.version, reviewed: true } })
  assert((await client.storage.from("consultation-audio").download(files[0])).error)
  assert.equal(sql(`select count(*) from voice_segments where consultation_id='${cid}' and transcript is not null;`), "0")
  await kicked()
  for (let i = 0; i < 15 && sql(`select count(*) from storage.objects where bucket_id='consultation-audio' and name like '%/${cid}/%';`) !== "0"; i++) await new Promise(resolve => setTimeout(resolve, 1000))
  assert.equal(sql(`select count(*) from storage.objects where bucket_id='consultation-audio' and name like '%/${cid}/%';`), "0")
  checks.push("Confirmación revoca lectura y elimina transcripción y objetos de audio")
  const result = { checkedAt: new Date().toISOString(), durationMs: Date.now() - started, segments: count, audioSeconds: samples.length / 16000, checks, clinicalValidation: false }
  fs.writeFileSync("docs/ux/evidence/voice/worker.json", JSON.stringify(result, null, 2)); console.log(JSON.stringify(result))
} finally {
  if (files.length) await admin.storage.from("consultation-audio").remove(files)
  if (doctor) {
    sql(`begin; select set_config('request.jwt.claim.sub','${doctor}',true); delete from consultations where doctor_id='${doctor}'; delete from patient_registration_attempts where doctor_id='${doctor}'; delete from patients where doctor_id='${doctor}'; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`)
    await admin.auth.admin.deleteUser(doctor)
  }
  // Keep the local development worker configured after the fixture.
  assert(/^[a-f0-9]{64}$/.test(secret))
  sql(`insert into voice_worker_config(singleton,url,secret) values(true,'http://kong:8000/functions/v1/voice-worker','${secret}') on conflict(singleton) do update set url=excluded.url,secret=excluded.secret;`)
  await client.auth.signOut()
}
