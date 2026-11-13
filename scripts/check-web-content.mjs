// Reglas de contenido del brief web (sección 6) sobre los textos de la landing, sin servidor. Uso: npm run test:web
import fs from "node:fs"
import assert from "node:assert/strict"
import Module from "node:module"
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

// Formulario «Soy…» (lib/web/consulta.ts): campos del brief por perfil, obligatorios mínimos y lectura del FormData.
const c = load("lib/web/consulta.ts")
const nombres = (p) => c.PERFILES[p].campos.map((x) => x.label)
assert.deepEqual(nombres("profesional"), ["Nombre", "Especialidad", "Institución", "País", "Mail", "WhatsApp"])
assert.deepEqual(nombres("familiar"), ["Nombre", "¿A quién cuidás?", "País", "Mail o WhatsApp", "Mejor horario para contactarte"])
assert.deepEqual(nombres("empresa"), ["Empresa", "País", "Cantidad de colaboradores", "Nombre", "Cargo", "Mail", "WhatsApp"])
const fd = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f }
let r = c.leerConsulta(fd({ perfil: "profesional", nombre: "Ana", mail: "ana@example.test", robot: "on" }))
assert(r.ok && r.consulta.contacto === "ana@example.test" && r.consulta.replyTo === "ana@example.test", JSON.stringify(r))
r = c.leerConsulta(fd({ perfil: "profesional", nombre: "", mail: "no-es-mail", robot: "" }))
assert(!r.ok && r.errores.nombre && r.errores.mail && r.errores.robot, JSON.stringify(r))
r = c.leerConsulta(fd({ perfil: "familiar", nombre: "Bea", contacto: "+54 9 11 5555-0000", robot: "on", aQuien: "Mi mamá" }))
assert(r.ok && r.consulta.replyTo === null && r.consulta.datos["¿A quién cuidás?"] === "Mi mamá", JSON.stringify(r))
r = c.leerConsulta(fd({ perfil: "familiar", nombre: "Bea", contacto: "hola", robot: "on" }))
assert(!r.ok && r.errores.contacto, "contacto: mail o teléfono")
r = c.leerConsulta(fd({ perfil: "empresa", nombre: "Carla", mail: "c@acme.example", robot: "on" }))
assert(!r.ok && r.errores.empresa, "empresa obligatoria")
r = c.leerConsulta(fd({ perfil: "otro", nombre: "X", robot: "on" }))
assert(!r.ok && r.errores.perfil, "perfil inválido")
r = c.leerConsulta(fd({ perfil: "profesional", nombre: "Ana", mail: "ana@example.test", robot: "on", mensaje: "m".repeat(1001) }))
assert(!r.ok && r.errores.mensaje, "mensaje de hasta 1000")
assert.equal(c.esBot(fd({ sitio: "http://spam" }), Date.now()), true, "campo trampa")
assert.equal(c.esBot(fd({ t: String(Date.now() - 1000) }), Date.now()), true, "menos de 3 s")
assert.equal(c.esBot(fd({ t: String(Date.now() - 5000) }), Date.now()), false)
assert.equal(c.esBot(fd({}), Date.now()), false, "sin JavaScript no hay marca de tiempo: se deja pasar")
console.log("check-web-content: ok (formulario: campos por perfil, obligatorios y trampa)")

// Inglés (ADR-042): mismo brief en contenido.en.ts y en los rótulos del formulario (messages/en-US/web.json).
// «platform», nunca «app» para la plataforma; sin precios, planes ni pruebas gratis; único mail info@labatagris.com.
const { CONTENIDO_EN } = load("lib/web/contenido.en.ts")
const { contenidoDe } = load(archivo)
assert.equal(contenidoDe("en-US"), CONTENIDO_EN, "la landing en inglés sale de contenido.en.ts")
assert.equal(contenidoDe("es-AR"), CONTENIDO, "la landing en español sale de contenido.es.ts")
const web = (locale) => JSON.parse(fs.readFileSync(`messages/${locale}/web.json`, "utf8"))
const textosDe = (v) => { const out = []; const ir = (x) => (typeof x === "string" ? out.push(x) : Array.isArray(x) ? x.forEach(ir) : x && typeof x === "object" ? Object.values(x).forEach(ir) : null); ir(v); return out }
const en = [...textosDe(CONTENIDO_EN), ...textosDe(web("en-US"))]
assert(textosDe(CONTENIDO_EN).length === textos.length, `el inglés tiene ${textosDe(CONTENIDO_EN).length} textos y el español ${textos.length}`)
// Misma forma que el español: mismas claves y mismas cantidades de citas, cifras, ítems y filas.
const forma = (v) => (Array.isArray(v) ? v.map(forma) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, forma(x)])) : typeof v)
assert.deepEqual(forma(CONTENIDO_EN), forma(CONTENIDO), "contenido.en.ts sigue la forma de contenido.es.ts")
const prohibidoEn = [
  [/\bapps?\b/i, "say «platform», never «app»"],
  [/\$\s?\d|\bUSD\b|\bARS\b|\/\s?mo(?:nth)?\b|\bper month\b|\ba month\b/i, "no prices"],
  [/\bprices?\b|\bpricing\b|\bplans?\b|free trial|try (?:it )?(?:for )?free|\bfor free\b|no credit card|\bsubscription\b/i, "no prices, plans or free trials"],
  [/you'?re not alone|care circle/i, "no generic phrases"],
  [/check-?in|\bscore\b|well-?being score/i, "no caregiver check-in or score"],
  [/credomatic/i, "no client names"],
  [/[áéíóúñ¿¡]/i, "no Spanish left in the English landing"],
]
// Frases que nombran apps ajenas, no la plataforma (igual que en español).
const PERMITIDAS_EN = ["the App Store", "There are apps for families"]
const limpioEn = (t) => PERMITIDAS_EN.reduce((x, p) => x.replaceAll(p, ""), t)
for (const [re, regla] of prohibidoEn) {
  const hit = en.find((t) => re.test(limpioEn(t)))
  assert(!hit, `${regla}: «${hit}»`)
}
const mailsEn = en.join("\n").match(/[\w.+-]+@[\w-]+\.[\w.]+/g) ?? []
assert(mailsEn.every((m) => m === "info@labatagris.com"), `mail no permitido en inglés: ${mailsEn.join(", ")}`)
assert.equal(CONTENIDO_EN.HERO.titulo, "We care for those who care")
assert.equal(CONTENIDO_EN.PIE.lema, CONTENIDO_EN.HERO.titulo, "el lema del pie es el eslogan")
assert(/\bplatform\b/.test(CONTENIDO_EN.HERO.subtitulo), "el subtítulo dice «platform»")
assert(CONTENIDO_EN.VOCES.citas.every((c) => c.texto && c.quien && !/\b[A-Z][a-z]+ [A-Z][a-z]+\b/.test(c.quien)), "citas anónimas en inglés: solo el rol")
assert(/^I'm Caro\b/.test(CONTENIDO_EN.HISTORIA.texto), "la historia sigue en primera persona")
// Cada campo de cada perfil tiene rótulo en los dos idiomas; lo guardado usa el rótulo en español.
for (const p of Object.keys(c.PERFILES))
  for (const campo of c.PERFILES[p].campos) {
    assert.equal(campo.label, web("es-AR").form.fields[campo.name], `rótulo guardado en español: ${campo.name}`)
    assert(web("en-US").form.fields[campo.name], `falta el rótulo en inglés de ${campo.name}`)
  }
assert.deepEqual(Object.keys(web("en-US").form.profiles), ["profesional", "familiar", "empresa"])
console.log(`check-web-content: ok (inglés: ${en.length} textos revisados contra las reglas del brief)`)

// Sin WEB_FORM_SALT en producción no hay tope por IP: el servidor lo avisa una vez (no queda en silencio).
const cargar = Module._load
Module._load = function (request, ...rest) { return request === "server-only" ? {} : cargar.call(this, request, ...rest) }
const avisos = [], warn = console.warn, entorno = process.env.NODE_ENV, sal = process.env.WEB_FORM_SALT
console.warn = (...a) => avisos.push(a.join(" "))
try {
  process.env.NODE_ENV = "production"
  delete process.env.WEB_FORM_SALT
  const { ipHash } = load("lib/web/ip.ts")
  const h = new Headers({ "x-forwarded-for": "198.51.100.7" })
  assert.equal(ipHash(h), null)
  assert.equal(ipHash(h), null)
  assert.equal(avisos.length, 1, `avisos: ${avisos.length}`)
  assert.match(avisos[0], /WEB_FORM_SALT/)
  assert(!avisos[0].includes("198.51.100.7"), "el aviso no lleva la IP")
  process.env.WEB_FORM_SALT = "sal"
  assert.match(ipHash(h), /^[a-f0-9]{64}$/)
} finally {
  console.warn = warn
  process.env.NODE_ENV = entorno
  if (sal === undefined) delete process.env.WEB_FORM_SALT
  else process.env.WEB_FORM_SALT = sal
}
console.log("check-web-content: ok (sin sal en producción, aviso único sin la IP)")
