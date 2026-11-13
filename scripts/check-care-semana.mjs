// C2 (minuta UX del 29/10, ADR-038): reglas del check-in semanal «¿Cómo fue tu semana?»: puntaje de bienestar de
// 0 a 100, tendencia contra la semana anterior y un consejo corto. Sin navegador. Uso: npm run test:care:semana
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const s = load("lib/care/semana.ts")
// ADR-042: los textos salen de messages/*/careWellbeing.json; el español no cambia.
const { translator } = load("lib/i18n/translator.ts")
const t = translator("es-AR", "careWellbeing"), en = translator("en-US", "careWellbeing")
let n = 0
const check = (fn) => { fn(); n++ }
const sem = (sueno, cansancio, animo, tiempo, ayuda) => ({ sueno, cansancio, animo, tiempo, ayuda })

check(() => {
  // La semana de la maqueta: menos de 5 h, cansancio 4, ánimo 2, nada de tiempo, sin ayuda.
  assert.equal(s.puntaje(sem(0, 4, 2, 0, false)), 10)
  assert.equal(s.puntaje(sem(0, 5, 1, 0, false)), 0)
  assert.equal(s.puntaje(sem(2, 1, 5, 2, true)), 100)
  assert.equal(s.puntaje(sem(1, 3, 3, 1, true)), 60)
})

check(() => {
  assert.equal(s.tendencia(60, null), null)
  assert.equal(s.tendencia(65, 60), "subio")
  assert.equal(s.tendencia(55, 60), "bajo")
  assert.equal(s.tendencia(64, 60), "igual")
  assert.equal(s.tendencia(56, 60), "igual")
})

check(() => {
  const c = (x, tr = t) => s.consejo(x, s.puntaje(x), tr)
  assert.equal(c(sem(2, 1, 1, 2, true)).clave, "apoyo", "ánimo 1")
  assert.equal(c(sem(2, 5, 5, 2, true)).clave, "apoyo", "cansancio 5")
  assert.equal(s.consejo(sem(2, 1, 5, 2, true), 30, t).clave, "apoyo", "puntaje 30")
  assert.equal(c(sem(0, 4, 2, 0, false)).clave, "apoyo", "la semana de la maqueta (10)")
  assert.equal(c(sem(2, 2, 4, 2, false)).clave, "ayuda")
  assert.equal(c(sem(2, 2, 4, 0, true)).clave, "tiempo")
  assert.equal(c(sem(0, 2, 4, 2, true)).clave, "sueno")
  assert.equal(c(sem(2, 2, 4, 2, true)).clave, "sosten")
  assert.equal(c(sem(2, 2, 4, 2, false)).recursos, false)
  assert.equal(c(sem(2, 1, 1, 2, true)).recursos, true)
  for (const x of [sem(2, 1, 1, 2, true), sem(2, 2, 4, 2, false), sem(2, 2, 4, 0, true), sem(0, 2, 4, 2, true), sem(2, 2, 4, 2, true)]) {
    const k = c(x)
    assert(k.texto.length > 20 && !/score|puntaje bajo|riesgo|diagn/i.test(k.texto), `consejo ${k.clave}: ${k.texto}`)
    // En inglés, el mismo consejo sin puntajes, riesgo ni culpa (C-08, tono de CU-15).
    const e = c(x, en)
    assert.equal(e.clave, k.clave)
    assert(e.texto.length > 20 && !/score|risk|diagnos|you failed|your fault|you should have/i.test(e.texto), `advice ${e.clave}: ${e.texto}`)
    assert.equal(Boolean(e.enlace), Boolean(k.enlace))
    if (k.enlace) assert.equal(e.enlace.href, k.enlace.href)
  }
  assert.equal(c(sem(2, 2, 4, 0, true)).texto, "Buscá 10 minutos para vos esta semana: una caminata corta, una llamada o un mate tranquilo.")
  assert.deepEqual(c(sem(2, 1, 1, 2, true)).enlace, { href: "/cuidado/bienestar/sobrecarga", texto: "Hacer la escala de sobrecarga" })
})

check(() => {
  const PREGUNTAS = s.preguntas(t)
  assert.equal(PREGUNTAS.length, 5)
  assert.deepEqual(PREGUNTAS.map((p) => p.campo), ["sueno", "cansancio", "animo", "tiempo", "ayuda"])
  assert.deepEqual(PREGUNTAS[0].opciones.map((o) => o.etiqueta), ["Menos de 5 h", "5 a 6 h", "7 h o más"])
  assert.deepEqual(PREGUNTAS[4].opciones.map((o) => o.etiqueta), ["Sí", "No"])
  assert.deepEqual(PREGUNTAS[1].extremos, ["1 es nada", "5 es muchísimo"])
  // En inglés: mismas preguntas, mismos valores, otros textos.
  const QUESTIONS = s.preguntas(en)
  assert.deepEqual(QUESTIONS.map((p) => p.opciones.map((o) => o.valor)), PREGUNTAS.map((p) => p.opciones.map((o) => o.valor)))
  assert.deepEqual(QUESTIONS[0].opciones.map((o) => o.etiqueta), ["Under 5 hours", "5 to 6 hours", "7 hours or more"])
  assert.equal(s.weeklyWriteSchema.safeParse({ id: "11111111-1111-4111-8111-111111111111", zona: "America/Argentina/Buenos_Aires", sueno: 0, cansancio: 4, animo: 2, tiempo: 0, ayuda: false, consentimiento: true }).success, true)
  assert.equal(s.weeklyWriteSchema.safeParse({ id: "11111111-1111-4111-8111-111111111111", zona: "UTC", sueno: 3, cansancio: 4, animo: 2, tiempo: 0, ayuda: false, consentimiento: true }).success, false)
  assert.equal(s.weeklyWriteSchema.safeParse({ id: "11111111-1111-4111-8111-111111111111", zona: "UTC", sueno: 0, cansancio: 4, animo: 2, tiempo: 0, ayuda: false, consentimiento: false }).success, false)
})

check(() => {
  // «Semana del 27 de octubre» con el nombre del mes del idioma (lib/i18n/format.ts).
  assert.equal(s.semanaDel("2026-10-26", t, "es-AR"), "Semana del 26 de octubre")
  assert.equal(s.semanaDel("2026-09-07", t, "es-AR"), "Semana del 7 de septiembre")
  assert.equal(s.semanaDel("2026-10-26", en, "en-US"), "Week of October 26")
  assert.equal(t("weekly.lastWeek", s.partesSemana("2026-10-26", "es-AR")), "Tu última semana: semana del 26 de octubre.")
  assert.equal(t(`weekly.trend.subio`), "Tu bienestar subió esta semana.")
  // Los códigos del SQL se traducen como claves en el borde (careFailure).
  for (const [code, key] of Object.entries(s.weeklyMessages)) assert.match(key, /^careWellbeing\./, code)
})

console.log(`check-care-semana: ${n} comprobaciones aprobadas`)
