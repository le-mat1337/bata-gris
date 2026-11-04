// Error intermitente «No se pudo comprobar la cuenta» después de ingresar: el ingreso ya abrió la sesión, pero una de las
// consultas que eligen el panel falló. Sin red ni base: un cliente simulado. Uso: node scripts/check-ingreso-destino.mjs
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const d = load("lib/care/destination.ts")
let n = 0
const check = async (fn) => { await fn(); n++ }

const user = { id: "11111111-1111-4111-8111-111111111111", email: "persona@example.com" }
// Respuestas por tabla: { data, error, status }.
const cliente = (respuestas) => ({
  from: (tabla) => {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => respuestas[tabla] ?? { data: null, error: null, status: 200 } }
    return q
  },
})
const ok = (data) => ({ data, error: null, status: 200 })
const falla = { data: null, error: { code: "PGRST301", message: "JWT expired", details: "detalle largo", hint: null }, status: 401 }
const capturar = async (fn) => {
  const original = console.error, lineas = []
  console.error = (...a) => lineas.push(a.map(String).join(" "))
  try { return { valor: await fn(), lineas } } finally { console.error = original }
}

await check(async () => {
  // La falla dice qué consulta falló y por qué (estado, código y mensaje), sin datos de la persona.
  const e = await d.accountDestinations(cliente({ care_profiles: falla }), user).then(() => null, (x) => x)
  assert.equal(e?.message, "No se pudo comprobar la cuenta")
  assert.deepEqual(e.cause, { staff: null, admin: null, care: { status: 401, code: "PGRST301", message: "JWT expired" } })
})

await check(async () => {
  // Después de un ingreso correcto, una falla al elegir el panel no rompe el ingreso: vuelve a /login con la sesión
  // abierta (el proxy elige el panel de nuevo) y queda registrada.
  const { valor, lineas } = await capturar(() => d.destinoTrasIngreso(cliente({ care_profiles: falla }), user, null, "/login?care=1"))
  assert.equal(valor, "/login?care=1")
  assert.equal(lineas.length, 1)
  assert.match(lineas[0], /\[ingreso\]/)
  assert.match(lineas[0], /PGRST301/)
  assert.doesNotMatch(lineas[0], /persona@example\.com|11111111-1111/)
})

await check(async () => {
  const { valor, lineas } = await capturar(() => d.destinoTrasIngreso(cliente({ care_profiles: ok({ user_id: user.id }) }), user, null, "/login?care=1"))
  assert.deepEqual([valor, lineas], ["/cuidado", []])
})

console.log(`check-ingreso-destino: ${n} comprobaciones aprobadas`)
