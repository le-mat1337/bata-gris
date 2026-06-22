/**
 * Arnés de prueba end-to-end del flujo clínico con un audio real (dev helper,
 * NO se ejecuta en prod ni se importa desde la app).
 *
 * Recorre la máquina de estados completa contra el dev server local:
 *   draft → summarized → ai_generated → validated
 * usando los endpoints reales (sesión + RLS), subiendo un .mp4 real a
 * /api/transcriptions (gpt-4o-transcribe) y generando el análisis
 * (gpt-5.4-mini). No usa service role: se autentica como un médico común,
 * exactamente como lo haría el navegador.
 *
 * Las cookies de sesión se generan con @supabase/ssr (mismo formato/chunking
 * que consume el server), así no hay que reconstruirlas a mano.
 *
 * Uso:
 *   node --env-file=.env.local scripts/e2e-audio.mjs
 * Variables (con defaults): TEST_EMAIL, TEST_PASSWORD, AUDIO_PATH, BASE_URL.
 */
import { createServerClient } from "@supabase/ssr"
import { readFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { resolve, join, basename, extname } from "node:path"
import { execFileSync } from "node:child_process"

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000"
const EMAIL = process.env.TEST_EMAIL ?? "e2e@batagris.test"
const PASSWORD = process.env.TEST_PASSWORD ?? "Prueba1234!"
const AUDIO = process.env.AUDIO_PATH ?? resolve(homedir(), "Downloads/audio-consulta-1.mp4")

// Las 9 secciones que validate exige resolver (lib/schemas/clinical-validation.ts).
const REQUIRED_SECTION_KEYS = [
  "resumenClinico",
  "datosClinicosEstructurados",
  "triage",
  "diagnosticosDiferenciales",
  "pautasAlarma",
  "preguntasFaltantes",
  "sugerenciasMedicas",
  "limitaciones",
  "disclaimer",
]

if (!SUPABASE_URL || !ANON) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (¿corriste con --env-file=.env.local?)")
  process.exit(1)
}

// --- Sesión: cookie jar en memoria poblado por @supabase/ssr ---
const jar = new Map()
const supabase = createServerClient(SUPABASE_URL, ANON, {
  cookies: {
    getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
    setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)),
  },
})

const cookieHeader = () => [...jar.entries()].map(([n, v]) => `${n}=${v}`).join("; ")

async function api(path, { method = "GET", body, json } = {}) {
  const headers = { Cookie: cookieHeader() }
  let payload = body
  if (json !== undefined) {
    headers["Content-Type"] = "application/json"
    payload = JSON.stringify(json)
  }
  const res = await fetch(BASE + path, { method, headers, body: payload })
  const text = await res.text()
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = text
  }
  return { status: res.status, body: parsed }
}

function step(n, title) {
  console.log(`\n${"─".repeat(60)}\n[${n}] ${title}\n${"─".repeat(60)}`)
}

function fail(msg, detail) {
  console.error(`\n❌ ${msg}`)
  if (detail !== undefined) console.error(JSON.stringify(detail, null, 2))
  process.exit(1)
}

// --- 0. Login ---
step(0, "Login como médico (sin service role)")
const { error: loginError } = await supabase.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })
if (loginError) fail(`Login falló: ${loginError.message}`)
console.log(`✓ Sesión iniciada como ${EMAIL} (${jar.size} cookies)`)

// --- 1. Crear consulta (draft) ---
step(1, "POST /api/consultations → draft")
const created = await api("/api/consultations", {
  method: "POST",
  json: { patient: { fullName: "Paciente Prueba E2E", age: 40, sex: "M" } },
})
if (created.status !== 200 || !created.body?.consultationId) fail("No se creó la consulta", created)
const consultationId = created.body.consultationId
console.log(`✓ Consulta ${consultationId} en estado draft`)

// --- 2. Transcribir el audio real ---
// El endpoint reetiqueta el archivo como audio/webm (la app solo graba WebM
// desde el navegador). Si el origen no es WebM, lo convertimos con ffmpeg a
// WebM/opus para reproducir fielmente lo que subiría el navegador.
step(2, "POST /api/transcriptions (gpt-4o-transcribe) — sube el audio real")
let audioFile = AUDIO
if (extname(AUDIO).toLowerCase() !== ".webm") {
  audioFile = join(tmpdir(), basename(AUDIO, extname(AUDIO)) + ".webm")
  console.log(`Convirtiendo a WebM/opus → ${audioFile}`)
  execFileSync("ffmpeg", ["-y", "-i", AUDIO, "-vn", "-c:a", "libopus", "-b:a", "32k", audioFile], { stdio: "ignore" })
}
console.log(`Audio: ${audioFile}`)
const buffer = readFileSync(audioFile)
const fd = new FormData()
fd.append("audio", new Blob([buffer], { type: "audio/webm" }), "audio-consulta.webm")
const transcribed = await api("/api/transcriptions", { method: "POST", body: fd })
if (transcribed.status !== 200 || !transcribed.body?.transcription) {
  fail(`Transcripción falló (status ${transcribed.status})`, transcribed.body)
}
const transcription = transcribed.body.transcription
console.log(`✓ Transcripción recibida (${transcription.length} caracteres)\n`)
console.log("TRANSCRIPCIÓN:\n" + transcription)

// --- 3. Resumen clínico asistido (efímero) + confirmación (summarized) ---
// Minimización legal (Sesión 8): la transcripción NO se persiste. Se genera un
// resumen clínico no literal y se confirma; recién eso se guarda.
step(3, "POST /api/clinical-summary (efímero) + PATCH /api/consultations/:id/summary → summarized")
let clinicalSummary
const summarized = await api("/api/clinical-summary", { method: "POST", json: { transcript: transcription } })
if (summarized.status === 200 && summarized.body?.clinicalSummary) {
  clinicalSummary = summarized.body.clinicalSummary
  console.log(`✓ Resumen clínico generado por IA (${clinicalSummary.length} caracteres)`)
} else {
  // Sin OPENAI_API_KEY (503) u otro error: en el flujo real el médico redacta
  // el resumen a mano. Para el harness usamos la transcripción como insumo.
  clinicalSummary = transcription
  console.log(`⚠ Resumen asistido no disponible (status ${summarized.status}); se usa texto manual`)
}
const confirmed = await api(`/api/consultations/${consultationId}/summary`, {
  method: "PATCH",
  json: { clinicalSummary },
})
if (confirmed.status !== 200) fail("No se confirmó el resumen clínico", confirmed)
console.log(`✓ Estado: ${confirmed.body.status}`)

// --- 4. Análisis clínico orientativo (ai_generated) ---
step(4, "POST /api/clinical-analysis (gpt-5.4-mini) → ai_generated")
const analyzed = await api("/api/clinical-analysis", { method: "POST", json: { consultationId } })
if (analyzed.status !== 200) {
  fail(`Análisis falló (status ${analyzed.status}). Si es 502, revisá el modelo gpt-5.4-mini.`, analyzed.body)
}
console.log(`✓ Estado: ${analyzed.body.status}`)

// Leer el ai_output guardado para mostrarlo (GET de la consulta).
const detail = await api(`/api/consultations/${consultationId}`)
if (detail.status === 200) {
  const out = detail.body?.consultation?.ai_output ?? detail.body?.ai_output ?? detail.body
  console.log("\nANÁLISIS IA (ai_output):\n" + JSON.stringify(out, null, 2))
}

// --- 5. Validación médica: aceptar las 9 secciones (validated) ---
step(5, "PATCH /api/consultations/:id/validate → validated (acepta todas las secciones)")
const validatePayload = {
  sourceAiMetadata: { promptVersion: "clinical-analysis.v2", modelUsed: "gpt-5.4-mini" },
  sections: REQUIRED_SECTION_KEYS.map((sectionKey) => ({ sectionKey, action: "accepted" })),
}
const validated = await api(`/api/consultations/${consultationId}/validate`, { method: "PATCH", json: validatePayload })
if (validated.status !== 200) fail("Validación falló", validated)
console.log(`✓ Estado final: ${validated.body.status}`)

console.log(`\n✅ Flujo completo OK — consulta ${consultationId}: draft → summarized → ai_generated → validated`)
