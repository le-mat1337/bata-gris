// C1 (minuta UX del 29/10, ADR-037): reglas del día del cuidado (lo que vence, turnos, conteo) y un color fijo por
// persona: violeta para la cuidadora, azules para la familia. Sin navegador. Uso: npm run test:care:hoy
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const h = load("lib/care/hoy.ts")
const p = load("lib/care/personas.ts")
// ADR-042: los textos reciben el traductor de «careToday» y el idioma.
const { translator } = load("lib/i18n/translator.ts")
const es = translator("es-AR", "careToday")
const en = translator("en-US", "careToday")
const hoy = "2026-11-03"
let n = 0
const check = (fn) => { fn(); n++ }

check(() => {
  assert.equal(h.sumarDias("2026-10-30", 3), "2026-11-02")
  assert.equal(h.sumarDias("2026-03-01", -1), "2026-02-28")
  assert.equal(h.diasEntre(hoy, "2026-11-10"), 7)
  assert.equal(h.diasEntre(hoy, "2026-11-01"), -2)
  assert.equal(h.fechaLarga(hoy, es, "es-AR"), "Martes 3 de noviembre")
  assert.equal(h.fechaLarga("2026-09-16", es, "es-AR"), "Miércoles 16 de septiembre")
  assert.equal(h.fechaLarga(hoy, en, "en-US"), "Tuesday, November 3")
})

const tramite = (nombre, extra) => ({ nombre, data: { nombre, frecuencia: "unico", fecha: null, marcas: [], ...extra } })
check(() => {
  const xs = [
    tramite("En 3 días", { fecha: "2026-11-06" }),
    tramite("Vencido", { fecha: "2026-11-01" }),
    tramite("Lejos", { fecha: "2026-11-11" }),
    tramite("Sin fecha", {}),
    tramite("Terminado ayer", { fecha: "2026-11-02", marcas: ["2026-11-02"] }),
    tramite("Hecho hoy", { fecha: "2026-11-03", marcas: [hoy] }),
    tramite("Mensual", { frecuencia: "mensual", fecha: "2026-09-10", marcas: ["2026-10-10"] }),
  ]
  const v = h.porVencer(xs, hoy)
  assert.deepEqual(v.map((x) => [x.nombre, x.faltan, x.hechoHoy]), [
    ["Vencido", -2, false],
    ["Hecho hoy", 0, true],
    ["En 3 días", 3, false],
    ["Mensual", 6, false],
  ])
  assert.deepEqual(h.estadoTramite(xs[4].data, hoy), { prox: "2026-11-02", terminado: true, hechoHoy: false, plazo: "2026-11-02" })
  assert.deepEqual(h.tramitesSinFecha(xs, hoy).map((x) => x.nombre), ["Sin fecha"])
  // Revisión final: un trámite que se repite y se marca hoy no desaparece (su próxima fecha salta un mes); se muestra
  // tildado con el plazo que tenía antes de la marca, para poder quitarla.
  const recurrentes = [
    tramite("Mensual marcado hoy", { frecuencia: "mensual", fecha: "2026-09-10", marcas: ["2026-10-04", hoy] }),
    tramite("Anual primera marca hoy", { frecuencia: "anual", fecha: "2026-11-01", marcas: [hoy] }),
  ]
  assert.deepEqual(h.porVencer(recurrentes, hoy).map((x) => [x.nombre, x.faltan, x.hechoHoy]), [
    ["Anual primera marca hoy", -2, true],
    ["Mensual marcado hoy", 0, true],
  ])
  assert.deepEqual(h.tramitesSinFecha([tramite("Sin fecha hecho", { marcas: [hoy] })], hoy).map((x) => x.hechoHoy), [true])
  assert.deepEqual(h.tramitesSinFecha([tramite("Sin fecha terminado", { marcas: ["2026-10-01"] })], hoy), [])
})

check(() => {
  assert.equal(h.etiquetaVence(0, es), "vence hoy")
  assert.equal(h.etiquetaVence(1, es), "vence mañana")
  assert.equal(h.etiquetaVence(3, es), "en 3 días")
  assert.equal(h.etiquetaVence(-1, es), "venció ayer")
  assert.equal(h.etiquetaVence(-4, es), "venció hace 4 días")
  assert.equal(h.etiquetaVence(0, en), "due today")
  assert.equal(h.etiquetaVence(3, en), "due in 3 days")
  assert.equal(h.etiquetaVence(-1, en), "was due yesterday")
  assert.equal(h.etiquetaVence(-4, en), "4 days overdue")
})

const turno = (id, fecha, hora = null, extra = {}) => ({ id, data: { medico: id, fecha, hora, ...extra } })
check(() => {
  const xs = [
    turno("lejos", "2026-11-11", "09:00"),
    turno("semana", "2026-11-10", "08:00"),
    turno("hoy-tarde", hoy, "23:30"),
    turno("hoy-temprano", hoy, "10:00"),
    turno("ayer", "2026-11-02", "10:00"),
    turno("ayer-hecho", "2026-11-02", "11:00", { realizado: true }),
    turno("no-fue", "2026-10-30", "11:00", { realizado: false }),
    turno("hace-7", "2026-10-27", "11:00"),
    turno("hace-8", "2026-10-26", "11:00"),
    turno("sin-fecha", null),
  ]
  assert.deepEqual(h.turnosProximos(xs, hoy).map((x) => x.id), ["hoy-temprano", "hoy-tarde", "semana"])
  assert.deepEqual(h.turnosDeHoy(xs, hoy).map((x) => x.id), ["hoy-temprano", "hoy-tarde"])
  assert.deepEqual(h.turnosSinConfirmar(xs, hoy).map((x) => x.id), ["hace-7", "ayer"])
})

check(() => {
  assert.equal(h.cuandoTurno(hoy, "10:00", hoy, es, "es-AR"), "Hoy 10:00")
  assert.equal(h.cuandoTurno("2026-11-04", "09:30", hoy, es, "es-AR"), "Mañana 9:30")
  assert.equal(h.cuandoTurno("2026-11-09", "15:30", hoy, es, "es-AR"), "Lun 15:30")
  assert.equal(h.cuandoTurno("2026-11-10", "15:30", hoy, es, "es-AR"), "Mar 10/11 15:30")
  assert.equal(h.cuandoTurno("2026-11-02", "10:00", hoy, es, "es-AR"), "Ayer 10:00")
  assert.equal(h.cuandoTurno(hoy, null, hoy, es, "es-AR"), "Hoy")
  assert.equal(h.cuandoTurno("2026-11-11", "09:00", hoy, es, "es-AR"), "Mié 11/11 9:00")
  assert.equal(h.cuandoTurno("2026-11-07", "09:00", hoy, es, "es-AR"), "Sáb 9:00")
  // Inglés: 12 h con AM/PM y la fecha mes/día.
  assert.equal(h.cuandoTurno(hoy, "10:00", hoy, en, "en-US"), "Today 10:00 AM")
  assert.equal(h.cuandoTurno("2026-11-04", "09:30", hoy, en, "en-US"), "Tomorrow 9:30 AM")
  assert.equal(h.cuandoTurno("2026-11-09", "15:30", hoy, en, "en-US"), "Mon 3:30 PM")
  assert.equal(h.cuandoTurno("2026-11-10", "15:30", hoy, en, "en-US"), "Tue 11/10 3:30 PM")
  assert.equal(h.horaTexto("es-AR", "09:30", false), "09:30")
  assert.equal(h.horaTexto("en-US", "00:05"), "12:05 AM")
})

check(() => {
  assert.deepEqual(h.alternarMarca({ marcas: ["2026-10-01"] }, hoy), ["2026-10-01", hoy])
  assert.deepEqual(h.alternarMarca({ marcas: ["2026-10-01", hoy] }, hoy), ["2026-10-01"])
  assert.deepEqual(h.alternarMarca({}, hoy), [hoy])
})

check(() => {
  const c = h.conteoDia({
    ocasiones: { total: 2, hechas: 1 },
    turnosHoy: [turno("a", hoy, "10:00"), turno("b", hoy, "12:00", { realizado: true })],
    sinConfirmar: [turno("c", "2026-11-02")],
    vence: [{ hechoHoy: true }, { hechoHoy: false }],
    pendientes: [{ hechoHoy: false }],
  })
  assert.deepEqual(c, { total: 8, hechas: 3 })
  // Revisión final: un turno propio del perfil (`item: null`) no se puede tildar, así que no cuenta como cosa para hoy.
  const propio = { item: null, data: { medico: "Dentista", fecha: hoy, hora: "09:00" } }
  assert.deepEqual(h.conteoDia({ ocasiones: { total: 0, hechas: 0 }, turnosHoy: [propio, { item: {}, ...turno("x", hoy)}], sinConfirmar: [], vence: [], pendientes: [] }), { total: 1, hechas: 0 })
})

// Tonos por persona (minuta, punto 1): AA en texto, el color fuerte visible sobre blanco.
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contraste = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, k) => k - m)
  return (x + 0.05) / (y + 0.05)
}
check(() => {
  assert.deepEqual({ ...p.tonoPersona(null) }, { ink: "#5a40ae", soft: "#ecebfa", strong: "#6a4fc0", line: "#cfc7f0" })
  assert.equal(p.tonoPersona(0).strong, "#4a6c9e")
  assert.equal(p.tonoPersona(1).strong, "#5980b8")
  assert.equal(p.TONOS_FAMILIA.length, 4)
  assert.deepEqual(p.tonoPersona(4), p.tonoPersona(0))
  for (const t of [p.TONO_VOS, ...p.TONOS_FAMILIA]) {
    for (const k of ["ink", "soft", "strong", "line"]) assert.match(t[k], /^#[0-9a-f]{6}$/)
    assert(contraste(t.ink, "#ffffff") >= 4.5, `${t.ink} sobre blanco`)
    assert(contraste(t.ink, t.soft) >= 4.5, `${t.ink} sobre ${t.soft}`)
    assert(contraste(t.strong, "#ffffff") >= 3, `${t.strong} visible sobre blanco`)
  }
  assert.equal(new Set(p.TONOS_FAMILIA.map((t) => t.strong)).size, 4, "cuatro azules distintos")
})

console.log(`check-care-hoy: ${n} comprobaciones aprobadas`)
