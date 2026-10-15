// Opt-in local test preload. NO production import. All non-loopback network is
// rejected, apart from in-memory responses for this exact fake provider key.
import fs from "node:fs"
import assert from "node:assert/strict"
assert.equal(process.env.CARE_ASSIST_TEST_MODE, "1")
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:55321")
assert.equal(process.env.CARE_OPENAI_API_KEY, "cu05-local-double-not-a-key")
const nativeFetch = global.fetch
const scenarioPath = "/tmp/cu05-provider-scenario.json"
const countPath = "/tmp/cu05-provider-count.json"
const defaultContent = {
  kind: "medication", receivedText: "Medicación Ficticia A. Media tableta, dos veces al día. No sé cuándo empezó.",
  source: null, professional: null, indicationDate: null, note: null,
  medication: { name: "Medicación Ficticia A", dose: "media", unit: "tableta", frequency: "twice_daily", customFrequency: null, moment: null, startDate: null, endDate: null, durationDays: null, durationBasis: null },
}
global.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url)
  if (["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return nativeFetch(input, init)
  if (url.origin !== "https://api.openai.com") throw Error("External network blocked by CU05 test fixture")
  const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined))
  assert.equal(headers.get("authorization"), "Bearer cu05-local-double-not-a-key")
  let scenario = {}, count = { responses: 0, transcriptions: 0 }
  if (fs.existsSync(scenarioPath)) scenario = JSON.parse(fs.readFileSync(scenarioPath, "utf8"))
  if (fs.existsSync(countPath)) count = JSON.parse(fs.readFileSync(countPath, "utf8"))
  const transcribe = url.pathname === "/v1/audio/transcriptions"
  assert(transcribe || url.pathname === "/v1/responses")
  count[transcribe ? "transcriptions" : "responses"]++
  fs.writeFileSync(countPath, JSON.stringify(count)) // Counts only, never bodies.
  const signal = init.signal || (input instanceof Request ? input.signal : undefined)
  if (scenario.delay) await new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")) }
    const timer = setTimeout(() => { signal?.removeEventListener("abort", abort); resolve() }, scenario.delay)
    signal?.addEventListener("abort", abort, { once: true })
    if (signal?.aborted) abort()
  })
  if (scenario.error) return Response.json({ error: { message: "Synthetic test failure" } }, { status: scenario.error })
  if (transcribe) return Response.json({ text: scenario.transcript ?? "cero coma cinco" })
  const output = scenario.output ?? {
    text: defaultContent.receivedText + "\nCaminar según la indicación recibida.",
    items: [{ content: defaultContent, warnings: ["Fecha de inicio desconocida. Revisar negaciones y cantidad."] }, {
      content: { kind: "general", receivedText: "Caminar según la indicación recibida.", source: null, professional: null, indicationDate: null, note: null, medication: null }, warnings: [],
    }], warnings: ["Contenido ficticio de prueba. Extracción simulada."], complete: true,
  }
  return Response.json({
    id: "resp_local_cu05", object: "response", created_at: 1, status: "completed", model: "gpt-4.1-mini-2025-04-14",
    output: [{ type: "message", id: "msg_local", status: "completed", role: "assistant", content: [{ type: "output_text", text: scenario.invalid ? "invalid" : JSON.stringify(output), annotations: [] }] }],
  })
}
