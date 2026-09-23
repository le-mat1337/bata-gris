// Sin red. Ejecuta schemas y rutas con Auth/DB simulados; no acredita RLS.
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"
import Module, { createRequire } from "node:module"
import assert from "node:assert/strict"
import { fixture } from "./fixtures/ux04b.mjs"
const require = createRequire(import.meta.url)
const cache = new Map()
const mocks = new Map()
export function load(file) {
  file = path.resolve(file)
  if (cache.has(file)) return cache.get(file)
  const mod = new Module(file)
  mod.filename = file; mod.paths = Module._nodeModulePaths(process.cwd())
  mod.require = id => {
    if (mocks.has(id)) return mocks.get(id)
    if (id === "server-only") return {}
    if (id.startsWith("@/")) return load(id.replace("@/", "") + ".ts")
    if (id.startsWith(".")) return load(path.resolve(path.dirname(file), id) + ".ts")
    return require(id)
  }
  mod._compile(ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, file)
  cache.set(file, mod.exports); return mod.exports
}
const schema = load("lib/schemas/partial-review.ts")
const clinical = load("lib/schemas/clinical-validation.ts")
const review = load("lib/consultations/review.ts")
const packing = load("lib/consultations/partial-review.ts")
const text = load("lib/consultations/section-text.ts")
const results = []
const content = { schemaVersion: "partial-review.v1", sections: [], validationNotes: "" }
assert(schema.partialReviewSchema.safeParse(content).success)
for (const bad of [{ ...content, transcript: "x" }, { ...content, validationNotes: "a".repeat(5001) }, { ...content, sections: [{ sectionKey: "extra", action: null, editedText: { kind: "text", value: "" }, note: "" }] }]) assert(!schema.partialReviewSchema.safeParse(bad).success)
const states = Object.fromEntries(clinical.REQUIRED_SECTION_KEYS.map(key => [key, { action: "edited", editedText: text.sectionOriginalToText(key, fixture), note: "" }]))
const packed = packing.packReview(fixture, states, "")
assert(packed.sections.every(s => s.editedText.kind === "original" || s.editedText.value === ""))
const originals = Object.fromEntries(clinical.REQUIRED_SECTION_KEYS.map(key => [key, text.sectionOriginalToText(key, fixture)]))
assert.deepEqual(packing.unpackReview(packed, originals).sections, states)
assert(!schema.partialReviewSchema.safeParse({ ...packed, sections: [packed.sections[0], packed.sections[0]] }).success)
assert(!schema.partialReviewSchema.safeParse({ ...packed, sections: [{ ...packed.sections[0], editedText: { kind: "text", value: "x".repeat(20001) } }] }).success)
assert.equal(review.reviewRequest(fixture, Object.fromEntries(clinical.REQUIRED_SECTION_KEYS.map(key => [key, review.INITIAL_SECTION_STATE])), ""), null)
results.push("Schema separado estricto, límites, duplicados, precarga por referencia y reconstrucción; incompletas no validan")
let user = true, active = true, own = true, available = true, rpcFailure = false, rpcStatus = 200, calls = 0
const id = "040b0000-0000-4000-8000-000000000003"
const response = { status: 200, state: "active", generation: id, version: 1, originalRef: "a".repeat(64), operationId: id, expiresAt: "2026-09-25T00:00:00Z", savedAt: "2026-09-18T00:00:00Z", serverNow: "2026-09-18T00:00:00Z", content: packed, analysis: fixture }
const fake = {
  auth: { getUser: async () => ({ data: { user: user ? { id } : null }, error: null }) },
  from(table) { const q = { select() { return q }, eq() { return q }, maybeSingle: async () => ({ data: table === "doctors" ? { deactivated_at: active ? null : "2026-09-18" } : own ? { id, status: "ai_generated", ai_output: fixture } : null, error: null }) }; return q },
  rpc: async (name) => {
    if (name === "ux04b_available") return { data: available, error: null }
    calls++; return { data: rpcStatus === 200 ? response : { status: rpcStatus }, error: rpcFailure ? { code: "simulado" } : null }
  },
}
mocks.set("@/lib/supabase/server", { createClient: async () => fake })
const routes = load("app/api/consultations/[id]/review/route.ts")
async function invoke(payload) {
  const req = new Request(`http://localhost/api/consultations/${id}/review`, { method: payload ? "POST" : "GET", ...(payload ? { body: JSON.stringify(payload) } : {}) })
  const r = await routes[payload ? "POST" : "GET"](req, { params: Promise.resolve({ id }) })
  assert.match(r.headers.get("cache-control"), /no-store/)
  return r
}
assert.equal((await invoke()).status, 200)
const body = await (await invoke()).json()
assert(!("analysis" in body)); assert.deepEqual(body.originalTexts, originals)
user = false; assert.equal((await invoke()).status, 401); user = true
active = false; assert.equal((await invoke()).status, 403); active = true
own = false; assert.equal((await invoke()).status, 404); own = true
available = false; assert.equal((await invoke()).status, 503); available = true
assert.equal((await invoke({ kind: "save", extra: true })).status, 400)
rpcStatus = 409; assert.equal((await invoke()).status, 409); rpcStatus = 200
rpcFailure = true; assert.equal((await invoke()).status, 503)
assert(calls > 0)
results.push("API con DB/Auth simulados: 200/400/401/403/404/409/503, no-store, original reconstruido sin ai_output duplicado en respuesta")
rpcFailure = false
const decisions = Object.fromEntries(clinical.REQUIRED_SECTION_KEYS.map(key => [key, { action: "accepted", editedText: "", note: "" }]))
decisions.resumenClinico = { action: "edited", editedText: "Edición ficticia", note: "" }
response.content = packing.packReview(fixture, decisions, "")
const validation = review.reviewRequest(fixture, decisions, "")
let metrics = null
mocks.set("@/lib/metrics/usage-events", { recordUsageEvent: async (_client, input) => { metrics=input; return true } })
const validateRoute = load("app/api/consultations/[id]/validate/route.ts")
const envelope = { reviewToken: { generation:id, version:1, originalRef:"a".repeat(64) }, validation }
async function validate(payload=envelope) {
  return validateRoute.PATCH(new Request("http://localhost/api/consultations/"+id+"/validate", {method:"PATCH",body:JSON.stringify(payload)}),{params:Promise.resolve({id})})
}
assert.equal((await validate()).status,200)
assert.equal(metrics.metadata.validationActionCounts.edited,1)
assert.equal((await validate({...envelope,extra:true})).status,400)
assert.equal((await validate({...envelope,validation:{...validation,sections:validation.sections.slice(1)}})).status,400)
assert.equal((await validate({...envelope,validation:{...validation,sections:validation.sections.map((s,i)=>i ? s : {...s,original:"inventado"})}})).status,400)
response.content.validationNotes="Cambio remoto ficticio"
assert.equal((await validate()).status,409)
response.content.validationNotes=""
active=false; assert.equal((await validate()).status,403); active=true
rpcFailure=true; assert.equal((await validate()).status,503); rpcFailure=false
results.push("Validación extendida con DB simulada: nueve decisiones, original server-side, previa contra parcial guardado, cambio remoto 409, cuenta inactiva 403, servicio 503 y métricas intactas")
mocks.set("@/lib/supabase/proxy", { updateSession: async () => new Response("{}", {status:401}) })
const proxy = load("proxy.ts")
for (const endpoint of ["review","validate"]) {
  const r=await proxy.proxy({ nextUrl:new URL(`http://localhost/api/consultations/${id}/${endpoint}`) })
  assert.equal(r.status,401); assert.equal(r.headers.get("cache-control"),"private, no-store")
}
results.push("Proxy con sesión simulada: 401 de revisión/validación también privado y no-store antes del handler")
const out = process.env.UX04B_OUTPUT || "docs/ux/evidence/ux-04b/implementacion"
fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(`${out}/contrato.json`, JSON.stringify(results, null, 2) + "\n")
// Artefacto SQL temporal para probar paridad, sin ejecutar ni aplicar migraciones.
const q = v => "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb"
const variants = [fixture, { ...fixture, structuredData: { ...fixture.structuredData,
  motivoConsulta: { estado: "informado", valor: "Ficticio" }, sintomas: { estado: "informado", valor: ["Uno", "Dos"] }, alergias: { estado: "negado_explicitamente" },
  signosVitales: { estado: "informado", valor: { temperatura: "Ficticia", frecuenciaCardiaca: "Ficticia", presionArterial: "Ficticia", saturacionOxigeno: "Ficticia" } },
  datosContextuales: { edadMencionada: "30", generoMencionado: "Ficticio", embarazoMencionado: "negado_explicitamente" } } }]
const sql = variants.flatMap(ai => clinical.REQUIRED_SECTION_KEYS.map(k => `select pg_temp.check(public.ux04b_original_text('${k}',${q(ai)}) = ${"'" + text.sectionOriginalToText(k, ai).replaceAll("'", "''") + "'"}, 'paridad ${k}');`)).join("\n")
fs.writeFileSync("/tmp/ux04b-parity.sql", sql + "\n")
console.log(`${results.length} grupos de contrato correctos; paridad SQL preparada, no ejecutada`)
