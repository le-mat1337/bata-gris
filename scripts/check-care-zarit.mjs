// Escala de sobrecarga del cuidador (Zarit, 22 ítems de 0 a 4; total 0–88). CU-10.
// Los cortes viven en lib/care/content/zarit_scoring.json: dos perfiles y uno activo.
import assert from "node:assert/strict"
import fs from "node:fs"
import { load } from "./lib/load-ts.mjs"
const z = load("lib/care/zarit.ts")
const todas = (v) => Array(22).fill(v)
const conTotal = (n) => Array.from({ length: 22 }, (_, i) => Math.max(0, Math.min(4, n - i * 4)))
for (const n of [0, 1, 24, 25, 33, 34, 88]) assert.equal(conTotal(n).reduce((a, b) => a + b, 0), n)

assert.equal(z.PERFIL_ACTIVO, "es_martin_1996", "El perfil por defecto es la validación española")
assert.deepEqual(z.calcularZarit(todas(0)), { total: 0, nivel: "sin_sobrecarga", color: "verde", mensajeClave: "sin_sobrecarga" })
assert.deepEqual(z.calcularZarit(todas(4)), { total: 88, nivel: "intensa", color: "rojo", mensajeClave: "intensa" })
// Ejemplo de la CEO: «A veces» en 10, «Rara vez» en 8 y «Nunca» en 4 → 28, sobrecarga leve.
assert.deepEqual(z.calcularZarit([...Array(10).fill(2), ...Array(8).fill(1), ...Array(4).fill(0)]), { total: 28, nivel: "leve", color: "amarillo", mensajeClave: "leve" })
const borde = (n, perfil, nivel) => assert.equal(z.calcularZarit(conTotal(n), perfil).nivel, nivel, `${perfil} ${n}`)
borde(24, "es_martin_1996", "sin_sobrecarga"); borde(25, "es_martin_1996", "leve")
borde(33, "es_martin_1996", "leve"); borde(34, "es_martin_1996", "intensa")
borde(20, "zarit_original", "poca"); borde(21, "zarit_original", "leve_moderada")
borde(40, "zarit_original", "leve_moderada"); borde(41, "zarit_original", "moderada_severa")
borde(60, "zarit_original", "moderada_severa"); borde(61, "zarit_original", "severa")
assert.equal(z.calcularZarit(conTotal(61), "zarit_original").mensajeClave, "intensa")
// Entradas inválidas: siempre error, nunca un resultado.
for (const [bad, label] of [[todas(0).slice(1), "21 respuestas"], [[...todas(0), 0], "23 respuestas"], [[...todas(0).slice(1), 5], "valor 5"], [[...todas(0).slice(1), -1], "valor -1"], [[...todas(0).slice(1), 1.5], "valor 1.5"], [[...todas(0).slice(1), null], "sin responder"], [[...todas(0).slice(1), "2"], "texto"], [null, "nada"]])
  assert.throws(() => z.calcularZarit(bad), /22 respuestas enteras entre 0 y 4/, label)
assert.throws(() => z.calcularZarit(todas(0), "inventado"), /perfil/)
// Cada perfil cubre 0–88 sin huecos ni solapes y tiene sus textos.
const scoring = JSON.parse(fs.readFileSync("lib/care/content/zarit_scoring.json", "utf8"))
const textos = JSON.parse(fs.readFileSync("lib/care/content/zarit.es.json", "utf8"))
for (const [id, p] of Object.entries(scoring.perfiles)) {
  let esperado = 0
  for (const b of p.bandas) { assert.equal(b.desde, esperado, `${id}: hueco en ${esperado}`); esperado = b.hasta + 1; assert(textos.mensajes[b.mensaje], `${id}: falta mensaje ${b.mensaje}`); assert(["verde", "amarillo", "naranja", "rojo"].includes(b.color)) }
  assert.equal(esperado, 89, `${id} termina en 88`)
  assert(p.cita, `${id}: falta la cita de los cortes`)
}
const items = JSON.parse(fs.readFileSync("lib/care/content/zarit_items.es.json", "utf8"))
assert.equal(items.items.length, 22); assert.deepEqual(items.items.map((i) => i.id), Array.from({ length: 22 }, (_, i) => i + 1))
for (const i of items.items) assert(["salud", "vida_social", "economia", "relacion", "autoeficacia"].includes(i.area), `ítem ${i.id}: área`)
assert.deepEqual(textos.opciones.map((o) => o.valor), [0, 1, 2, 3, 4])
assert.deepEqual(textos.opciones.map((o) => o.texto), ["Nunca", "Rara vez", "Algunas veces", "Bastantes veces", "Casi siempre"], "Opciones de la versión española")
// CU-11: texto oficial (versión española de Martín et al., 1996), con licencia. Nada de textos provisorios.
assert.notEqual(items.licencia, "pendiente")
assert.doesNotMatch(JSON.stringify(items), /pendiente|provisori|Pregunta \d+ –/i, "Sin textos provisorios")
for (const i of items.items) assert.match(i.texto, /^(¿|Globalmente, ¿).+\?$/, `ítem ${i.id}: pregunta completa`)
assert.equal(new Set(items.items.map((i) => i.texto)).size, 22, "22 preguntas distintas")
assert.match(items.items[0].texto, /^¿Piensa que su familiar le pide más ayuda de la que realmente necesita\?$/)
assert.match(items.items[14].texto, /ingresos económicos/)
assert.equal(items.items[14].area, "economia")
assert.match(items.items[21].texto, /^Globalmente, ¿qué grado de «carga» experimenta/)
// Lenguaje cálido: sin culpas ni alarma.
assert.doesNotMatch(JSON.stringify(textos), /fallaste|grave|culpa tuya|deberías haber/i)
assert(textos.intro.aviso.includes("Este cuestionario es orientativo y no reemplaza una evaluación profesional."))
// Contrato de guardado: consentimiento explícito y 22 respuestas.
const id = "97000000-0000-4000-8000-000000000001"
assert(z.burdenWriteSchema.safeParse({ id, respuestas: todas(2), perfil: "es_martin_1996", consentimiento: true }).success)
assert(!z.burdenWriteSchema.safeParse({ id, respuestas: todas(2), perfil: "es_martin_1996", consentimiento: false }).success, "Sin consentimiento no se guarda")
assert(!z.burdenWriteSchema.safeParse({ id, respuestas: todas(2), perfil: "es_martin_1996", consentimiento: true, total: 3 }).success, "El total lo calcula el servidor")
// Recordatorio: N meses después de la última evaluación, por fecha de calendario.
assert.equal(z.proximaEvaluacion("2026-10-26T15:00:00Z", 1, "America/Argentina/Buenos_Aires"), "2026-11-26")
assert.equal(z.proximaEvaluacion("2026-01-31T15:00:00Z", 1, "America/Argentina/Buenos_Aires"), "2026-02-28", "Fin de mes sin desbordar")
assert.equal(z.proximaEvaluacion("2026-10-26T15:00:00Z", 3, "America/Argentina/Buenos_Aires"), "2027-01-26")
console.log("check-care-zarit: ok")
