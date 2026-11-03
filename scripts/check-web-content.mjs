// Reglas de contenido del brief web (sección 6) sobre los textos de la landing, sin servidor. Uso: npm run test:web
import fs from "node:fs"
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"

const archivo = "lib/web/contenido.ts"
assert(fs.existsSync(archivo), `falta ${archivo}`)
const { CONTENIDO } = load(archivo)
// Todos los textos, recorriendo el objeto: lo que se muestra en la landing sale de acá.
const textos = []
const juntar = (v) => (typeof v === "string" ? textos.push(v) : Array.isArray(v) ? v.forEach(juntar) : v && typeof v === "object" ? Object.values(v).forEach(juntar) : null)
juntar(CONTENIDO)
const todo = textos.join("\n")
assert(textos.length > 60, `pocos textos (${textos.length}): ¿falta contenido del brief?`)

const prohibido = [
  [/\bapps?\b/i, "decir «plataforma», nunca «app»"],
  [/\$\s?\d|\bUSD\b|\bARS\b|\/\s?mes\b|por mes/i, "sin precios"],
  [/\bprecios?\b|\bplanes\b|gratis|prueba gratuita|sin tarjeta/i, "sin precios, planes ni pruebas gratis"],
  [/no est[aá]s sola|c[ií]rculo de cuidado/i, "sin frases genéricas"],
  [/check-?in|score|puntaje de bienestar/i, "sin el check-in ni el score del cuidador"],
  [/credomatic/i, "sin nombres de clientes"],
]
// Frases del brief que nombran apps ajenas, no la plataforma: se excluyen antes de buscar «app».
const PERMITIDAS = ["App Store", "Hay apps para las familias"]
const limpio = (t) => PERMITIDAS.reduce((s, p) => s.replaceAll(p, ""), t)
for (const [re, regla] of prohibido) {
  const hit = textos.find((t) => re.test(limpio(t)))
  assert(!hit, `${regla}: «${hit}»`)
}
const mails = todo.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []
assert(mails.every((m) => m === "info@labatagris.com"), `mail no permitido: ${mails.join(", ")}`)

// Textos fijados por el brief.
assert.equal(CONTENIDO.HERO.titulo, "Cuidamos a quienes cuidan")
assert.equal(CONTENIDO.HERO.subtitulo, "Una plataforma que cuida a quienes cuidan, poniendo a las personas en el centro de la consulta.")
assert.equal(CONTENIDO.HERO.frase, "Lo que pasa en casa llega a la consulta. Lo que se indica en la consulta se cumple en casa.")
assert.equal(CONTENIDO.VOCES.citas.length, 3)
assert.equal(CONTENIDO.VOCES.cifras.length, 4)
assert(CONTENIDO.VOCES.citas.every((c) => c.texto && c.quien && !/\b[A-Z][a-z]+ [A-Z][a-z]+\b/.test(c.quien)), "citas anónimas: solo el rol")
assert.equal(CONTENIDO.FORMULARIO.gracias.titulo, "¡Gracias!")
assert.equal(CONTENIDO.FORMULARIO.gracias.texto, "Recibimos tu consulta. Te contactamos en menos de 24 horas hábiles.")
assert.equal(CONTENIDO.PIE.pronto, "Próximamente en Google Play y App Store")
console.log(`check-web-content: ok (${textos.length} textos revisados contra las reglas del brief)`)
