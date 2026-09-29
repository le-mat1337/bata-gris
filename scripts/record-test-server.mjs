// Local browser-test host. Provider simulation exists only in this test process.
import fs from "node:fs"
import { fileURLToPath } from "node:url"
import next from "next"
import http from "node:http"
import path from "node:path"
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const settings = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
if (settings.API_URL !== "http://127.0.0.1:55321") throw Error("Local fixtures only")
process.env.NEXT_PUBLIC_SUPABASE_URL = settings.API_URL
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = settings.ANON_KEY
process.env.OPENAI_API_KEY = "simulated-no-network"
process.env.CLINICAL_VERIFICATION_SECRET = "record-test-secret-at-least-32-characters"
const originalFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  const target = typeof url === "string" ? url : url instanceof URL ? url.href : url.url
  if (!target.startsWith("https://api.openai.com/")) return originalFetch(url, options)
  const body = JSON.parse(options.body)
  const input = JSON.parse(body.messages.at(-1).content)
  if (input.text.includes("FALLO_SIMULADO")) return new Response("{}", { status: 503 })
  await new Promise((resolve) => setTimeout(resolve, 2500))
  const output = input.text.includes("ALERTA_SIMULADA")
    ? {
        proposals: [
          { id: "p1", kind: "differential", text: "Hipótesis ficticia", reason: "Solo prueba del flujo" },
          { id: "p2", kind: "plan", text: "Sugerencia no elegida", reason: "Solo prueba" },
        ],
        alerts: [{ id: "a1", text: "Aclarar alergia registrada anteriormente" }],
        questions: ["Pregunta orientativa sin respuesta obligatoria"],
        limitations: ["Caso ficticio simulado"],
      }
    : { proposals: [], alerts: [], questions: [], limitations: ["Caso ficticio simulado"] }
  return new Response(
    JSON.stringify({
      id: "record-fixture",
      object: "chat.completion",
      created: 0,
      model: "gpt-5.4-mini",
      choices: [
        { index: 0, message: { role: "assistant", content: JSON.stringify(output) }, finish_reason: "stop" },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    }),
    { headers: { "Content-Type": "application/json" } },
  )
}
const app = next({ dev: false, dir: path.resolve(__dirname, ".."), hostname: "127.0.0.1", port: 3118 })
app.prepare().then(() => http.createServer(app.getRequestHandler()).listen(3118, "127.0.0.1"))
