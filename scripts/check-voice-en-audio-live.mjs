// ADR-042: prueba con el proveedor REAL de la transcripción en inglés, con audio ficticio sintetizado. NO es parte
// de las suites: hace llamadas pagas y exige autorización explícita del usuario. Sin argumentos imprime el manifiesto
// y no usa la red. Textos ficticios, sin personas reales; no guarda nada en la base.
//   1. Sintetiza dos dictados en inglés (OpenAI TTS) y los pasa a WAV mono 16 kHz con ffmpeg (formato de la app).
//   2. Transcribe el de la consulta con el perfil voice-consultation.en.v1 (gpt-4o-transcribe, language "en").
// El dictado del cuidado queda como fixture para check-care-assistance-live --language en --fictional-audio=….
// Uso, con autorización:
// I18N_AUDIO_LIVE_AUTHORIZED=1 node scripts/check-voice-en-audio-live.mjs --send-and-use-paid-api
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { load } from "./lib/load-ts.mjs"

const english = load("supabase/functions/_shared/voice/prompt-en.ts")
const CONSULTATION_WAV = "docs/ux/evidence/voice-analysis-en/fictional-consultation-en.wav"
const CARE_WAV = "docs/cuidador/evidence/cu-05/fixtures/fictional-dictation-en.wav"
const scripts = {
  consultation:
    "This is a fictional case. The patient reports a cough for three days. No fever. No chest pain. Heart rate one hundred and four. No known allergies.",
  care: "Fictional Medication A. Half a tablet, twice a day. I don't know when it started. This is a test recording with no real people.",
}
const manifest = {
  paid: false,
  provider: "OpenAI",
  calls: [
    { purpose: "TTS consultation dictation", model: "gpt-4o-mini-tts", text: scripts.consultation },
    { purpose: "TTS care dictation", model: "gpt-4o-mini-tts", text: scripts.care },
    { purpose: "transcription", model: "gpt-4o-transcribe", language: "en", profile: english.PROMPT_VERSION },
  ],
  outputs: [CONSULTATION_WAV, CARE_WAV, "docs/ux/evidence/voice-analysis-en/transcription-en.json"],
  automaticRetries: 0,
}
if (!process.argv.includes("--send-and-use-paid-api")) {
  console.log(JSON.stringify(manifest, null, 2))
  process.exit(0)
}
assert.equal(process.env.I18N_AUDIO_LIVE_AUTHORIZED, "1", "Hace falta la autorización explícita del usuario para las llamadas pagas")
if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local")
assert(process.env.OPENAI_API_KEY, "No hay credencial de OpenAI configurada")
const { default: OpenAI } = await import("openai")
const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 60000 })

async function synthesize(text, target) {
  const response = await client.audio.speech.create({ model: "gpt-4o-mini-tts", voice: "alloy", input: text, response_format: "wav" })
  const raw = `${target}.raw.wav`
  fs.mkdirSync(target.slice(0, target.lastIndexOf("/")), { recursive: true })
  fs.writeFileSync(raw, Buffer.from(await response.arrayBuffer()))
  // Cabecera WAV canónica de 44 bytes (sin LIST ni metadatos): la exige validateDictation.
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", target])
  fs.unlinkSync(raw)
}
await synthesize(scripts.consultation, CONSULTATION_WAV)
await synthesize(scripts.care, CARE_WAV)

const started = Date.now()
const transcription = await client.audio.transcriptions.create({
  model: "gpt-4o-transcribe",
  file: fs.createReadStream(CONSULTATION_WAV),
  language: "en",
  prompt: english.transcriptionPrompt,
  response_format: "json",
})
const text = transcription.text ?? ""
const checks = {
  cough: /cough/i.test(text),
  threeDays: /(three|3) days/i.test(text),
  noFever: /no fever/i.test(text),
  noChestPain: /no chest pain/i.test(text),
  heartRate: /(104|one hundred (and )?four)/i.test(text),
  noAllergies: /no known allergies/i.test(text),
}
const result = { checkedAt: new Date().toISOString(), fictional: true, profile: english.PROMPT_VERSION, model: "gpt-4o-transcribe", language: "en", ms: Date.now() - started, script: scripts.consultation, transcript: text, checks }
fs.writeFileSync("docs/ux/evidence/voice-analysis-en/transcription-en.json", JSON.stringify(result, null, 2) + "\n")
assert(Object.values(checks).every(Boolean), `La transcripción no conservó todo: ${JSON.stringify(checks)}`)
console.log(`check-voice-en-audio-live: 2 audios sintetizados (WAV mono 16 kHz) y transcripción en inglés que conserva negaciones y cifras: «${text}»`)
