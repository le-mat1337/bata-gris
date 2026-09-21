// Contrato ejecutado con Supabase/OpenAI simulados. Sin red ni contenido en disco/logs.
import ts from "typescript"
import fs from "node:fs"
import assert from "node:assert/strict"
import Module, { createRequire } from "node:module"
const dependency = createRequire(import.meta.url)
function load(path, mocks = {}) {
  const mod = new Module(path)
  mod.filename = path
  mod.paths = Module._nodeModulePaths(process.cwd())
  mod.require = (id) => (id in mocks ? mocks[id] : dependency(id))
  mod._compile(
    ts.transpileModule(fs.readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    path,
  )
  return mod.exports
}
const audio = load("lib/audio.ts")
let sent,
  calls = 0,
  authenticated = true
class FakeOpenAI {
  static APIError = class extends Error {}
  audio = {
    transcriptions: {
      create: async (payload) => {
        sent = payload
        calls++
        return { text: "Texto ficticio" }
      },
    },
  }
}
const route = load("app/api/transcriptions/route.ts", {
  openai: { default: FakeOpenAI },
  "@/lib/audio": audio,
  "@/lib/supabase/server": {
    createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: authenticated ? { id: "local" } : null } }) },
    }),
  },
})
const client = load("lib/transcription.ts", { "./audio": audio })
const results = []
async function run() {
  process.env.OPENAI_API_KEY = "simulado-sin-red"
  const invoke = (file, extra = {}) => {
    const body = new FormData()
    if (file) body.append("audio", file)
    return route.POST(new Request("http://localhost/api/transcriptions", { method: "POST", body, ...extra }))
  }
  for (const mime of ["audio/webm;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/wav", "audio/mpeg"]) {
    const extension = audio.audioExtension(mime)
    global.fetch = async (_url, options) => {
      const file = options.body.get("audio")
      assert.equal(file.type, mime)
      assert.equal(file.name, `consulta.${extension}`)
      assert.equal(options.cache, "no-store")
      return invoke(file)
    }
    assert.equal(await client.transcribeAudio(new Blob(["sintético"], { type: mime })), "Texto ficticio")
    assert.equal(sent.file.type, mime.split(";", 1)[0])
    assert.equal(sent.file.name, `audio.${extension}`)
    assert.equal(await sent.file.text(), "sintético")
  }
  results.push(
    "MIME/Blob/multipart/extensión/proveedor coherentes: WebM Opus, MP4/AAC, MP4, WAV y MP3 (proveedor simulado)",
  )
  const before = calls
  for (const [file, status] of [
    [null, 400],
    [new File([], "audio.webm", { type: "audio/webm" }), 400],
    [new File(["x"], "audio.mp4", { type: "audio/webm" }), 415],
    [new File(["x"], "audio.bin", { type: "application/octet-stream" }), 415],
    [new File([new Uint8Array(4_000_001)], "audio.webm", { type: "audio/webm" }), 413],
  ]) {
    const r = await invoke(file)
    assert.equal(r.status, status)
    assert.equal(r.headers.get("cache-control"), "no-store")
  }
  const malformed = await route.POST(
    new Request("http://localhost", {
      method: "POST",
      body: "incompleto",
      headers: { "content-type": "multipart/form-data; boundary=missing" },
    }),
  )
  assert.equal(malformed.status, 400)
  const oversized = await route.POST(
    new Request("http://localhost", { method: "POST", body: new Uint8Array(4_100_001) }),
  )
  assert.equal(oversized.status, 413)
  assert.equal(calls, before)
  results.push(
    "Endpoint rechaza vacío, multipart inválido, MIME/extensión incompatible y límites sin invocar proveedor; no-store",
  )
  const exact = new File([new Uint8Array(4_000_000)], "audio.webm", { type: "audio/webm" })
  assert.equal((await invoke(exact)).status, 200)
  authenticated = false
  assert.equal((await invoke(exact)).status, 401)
  authenticated = true
  process.env.OPENAI_API_KEY = ""
  const unavailable = await invoke(exact)
  assert.equal(unavailable.status, 503)
  assert(!JSON.stringify(await unavailable.json()).includes("OPENAI"))
  results.push("Límite exacto aceptado, auth 401 y servicio 503 sin configuración interna (mocks)")
  global.fetch = async () => new Response("<html>interno</html>", { status: 502 })
  await assert.rejects(
    client.transcribeAudio(new Blob(["x"], { type: "audio/webm" })),
    /servicio de transcripción/,
  )
  global.fetch = async () => Response.json({ transcription: "" })
  await assert.rejects(
    client.transcribeAudio(new Blob(["x"], { type: "audio/webm" })),
    /No se reconoció texto/,
  )
  results.push("Cliente maneja error no JSON y respuesta vacía sin descartar audio ni exponer cuerpos")
  const output = process.env.UX03_OUTPUT || "docs/ux/evidence/ux-03"
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(output + "/contrato.json", JSON.stringify(results, null, 2) + "\n")
  console.log(results.join("\n"))
}
run().catch(() => {
  console.error("Falló comprobación del contrato de audio")
  process.exitCode = 1
})
