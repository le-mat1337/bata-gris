// C2b (minuta UX del 29/10, ADR-041): aviso de la mañana «Tenés N cosas para hoy» y recordatorio del check-in semanal.
// Conteo con las reglas de «Tu día de hoy», rutas de vuelta después del ingreso y contratos. Sin red ni base.
// Uso: npm run test:care:avisos
import assert from "node:assert/strict"
import fs from "node:fs"
import vm from "node:vm"
import { load } from "./lib/load-ts.mjs"
const h = load("lib/care/hoy.ts")
const c = load("lib/care/contracts.ts")
const a = load("lib/care/avisos.ts")
const disp = load("lib/care/reminder-dispatch.ts")
const { translator } = load("lib/i18n/translator.ts")
const es = translator("es-AR", "careReminders"), en = translator("en-US", "careReminders")
let n = 0
const check = async (fn) => { await fn(); n++ }
const hoy = "2026-11-08"

await check(() => {
  // Lo mismo que cuenta «Tu día de hoy»: total menos lo hecho, con lo que quedó sin confirmar.
  const items = [
    { kind: "turno", data: { especialidad: "Cardiología", fecha: hoy, hora: "10:00" } },
    { kind: "turno", data: { especialidad: "Clínica", fecha: "2026-11-06", hora: "09:00" } },
    { kind: "turno", data: { especialidad: "Kinesiología", fecha: hoy, hora: "15:00", realizado: true } },
    { kind: "tramite", data: { nombre: "Renovar receta", frecuencia: "unico", fecha: "2026-11-10", marcas: [] } },
    { kind: "tramite", data: { nombre: "Autorización", frecuencia: "unico", fecha: null, marcas: [] } },
    { kind: "tramite", data: { nombre: "Pedir orden", frecuencia: "unico", fecha: null, marcas: [hoy] } },
  ]
  const ocasiones = { total: 3, hechas: 1 }
  const fila = (x) => ({ item: {}, data: x.data })
  const turnos = items.filter((x) => x.kind === "turno").map(fila), tramites = items.filter((x) => x.kind === "tramite").map(fila)
  const conteo = h.conteoDia({ ocasiones, turnosHoy: h.turnosDeHoy(turnos, hoy), sinConfirmar: h.turnosSinConfirmar(turnos, hoy), vence: h.porVencer(tramites, hoy), pendientes: h.tramitesSinFecha(tramites, hoy) })
  assert.equal(h.pendientesDelDia({ hoy, items, ocasiones }), conteo.total - conteo.hechas)
  assert.equal(h.pendientesDelDia({ hoy, items, ocasiones }), 6)
  assert.equal(h.pendientesDelDia({ hoy, items: [], ocasiones: { total: 0, hechas: 0 } }), 0)
})

await check(() => {
  // Un aviso abierto sin sesión vuelve a su pantalla después de ingresar; nada más se acepta como destino.
  assert.equal(c.careNoticeReturn("/cuidado/hoy"), "/cuidado/hoy")
  assert.equal(c.careNoticeReturn("/cuidado/bienestar/semana"), "/cuidado/bienestar/semana")
  assert.equal(c.careNoticeReturn("/cuidado/avisos/3f1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c"), "/cuidado/avisos/3f1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c")
  for (const malo of ["/cuidado/hoy?x=1", "/cuidado/hoyx", "//evil", "/cuidado/bienestar", "https://evil.test/cuidado/hoy", null])
    assert.equal(c.careNoticeReturn(malo), null, String(malo))
})

await check(() => {
  const dev = "3f1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c", otro = "4a1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c"
  const pref = { action: "preferences", operationId: "5b1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c", expectedVersion: 0, dia: true, diaHora: "08:00", semana: true, semanaDia: 0, semanaHora: "20:00", zona: "America/Argentina/Buenos_Aires", devices: [dev] }
  assert.equal(a.noticeCommandSchema.safeParse(pref).success, true)
  assert.deepEqual(a.AVISO_DEFECTO, { diaHora: "08:00", semanaDia: 0, semanaHora: "20:00" })
  for (const malo of [{ diaHora: "8:00" }, { semanaHora: "24:00" }, { semanaDia: 7 }, { devices: [dev, dev] }, { devices: [dev, otro, "6c1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c", "7d1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c", "8e1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c", "9f1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c"] }, { zona: "" }, { extra: 1 }])
    assert.equal(a.noticeCommandSchema.safeParse({ ...pref, ...malo }).success, false, JSON.stringify(malo))
  assert.equal(a.noticeCommandSchema.safeParse({ action: "account", operationId: pref.operationId, expectedVersion: 1, enabled: true }).success, true)
  assert.equal(a.noticeCommandSchema.safeParse({ action: "remove_device", operationId: pref.operationId, expectedVersion: 1, deviceId: dev }).success, true)
  assert.equal(a.noticeCommandSchema.safeParse({ action: "selection", operationId: pref.operationId }).success, false)
  // ADR-042: los motivos son códigos; el texto sale de careReminders.reasons en el idioma de quien mira.
  assert(a.isNoticeReason("nothing_today") && a.isNoticeReason("already_done") && a.isNoticeReason("quota") && !a.isNoticeReason("otro"))
  assert.equal(es("reasons.nothing_today"), "No había nada pendiente")
  assert.equal(es("reasons.already_done"), "Ya hiciste el check-in")
  assert.equal(en("reasons.nothing_today"), "Nothing was pending")
  for (const code of a.NOTICE_REASONS) assert(es.has(`reasons.${code}`) && en.has(`reasons.${code}`), code)
})

const ID = "3f1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c", D = "4a1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c", E = "6c1c2b9a-1d2e-4f3a-8b4c-5d6e7f8a9b0c"
const work = (kind) => ({ id: ID, deviceId: D, expiresAt: "2026-11-08T11:15:00Z", ttl: 600, locale: "es-AR", subscription: { endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "x", auth: "y" } }, kind })

await check(() => {
  // El payload cifrado lleva solo lo que el teléfono necesita: ni nombres ni contenido del día.
  assert.deepEqual(Object.keys(JSON.parse(disp.noticePayload(work("dia"), 4))).sort(), ["device", "expires", "id", "kind", "locale", "n", "v"])
  assert.deepEqual(JSON.parse(disp.noticePayload(work("dia"), 4)), { v: 2, id: ID, device: D, expires: "2026-11-08T11:15:00Z", locale: "es-AR", kind: "dia", n: 4 })
  assert.deepEqual(Object.keys(JSON.parse(disp.noticePayload(work("semana"), null))).sort(), ["device", "expires", "id", "kind", "locale", "v"])
})

// El service worker de verdad, en un vm con un `self` falso y el dispositivo activo D guardado.
function serviceWorker(device = D) {
  const handlers = {}, shown = [], opened = []
  const store = { get: () => { const op = {}; return op }, put: () => ({}) }
  const indexedDB = {
    open() {
      const req = {}
      setTimeout(() => {
        req.result = {
          transaction() {
            const tx = {}, op = {}
            setTimeout(() => { op.result = device; tx.oncomplete() })
            return Object.assign(tx, { objectStore: () => ({ ...store, get: () => op, put: () => op }) })
          },
          close() {},
        }
        req.onsuccess()
      })
      return req
    },
  }
  const self = {
    addEventListener: (t, fn) => { handlers[t] = fn },
    registration: { showNotification: async (title, opts) => { shown.push({ title, ...opts }) }, getNotifications: async () => [] },
    clients: { openWindow: async (u) => { opened.push(u) }, claim: async () => {} },
    skipWaiting() {},
    location: { origin: "https://labatagris.com" },
  }
  vm.runInNewContext(fs.readFileSync("public/care-sw.js", "utf8"), { self, indexedDB, setTimeout, Date, JSON, Number, URL, Promise, Error })
  const event = (extra) => { let done; return { ...extra, waitUntil: (p) => { done = p }, get done() { return done } } }
  return {
    shown, opened,
    async push(payload) { const e = event({ data: { json: () => payload } }); handlers.push(e); await e.done },
    async click(data) { const e = event({ notification: { close() {}, data } }); handlers.notificationclick(e); await e.done },
  }
}
const futuro = new Date(Date.now() + 600000).toISOString(), pasado = new Date(Date.now() - 1000).toISOString()
const v2 = (extra) => ({ v: 2, id: ID, device: D, expires: futuro, locale: "es-AR", kind: "dia", n: 4, ...extra })

await check(async () => {
  const casos = [
    [v2(), "Tenés 4 cosas para hoy."],
    [v2({ n: 1 }), "Tenés 1 cosa para hoy."],
    [v2({ locale: "es-MX" }), "Tienes 4 cosas para hoy."],
    [v2({ locale: "es-ES", n: 1 }), "Tienes 1 cosa para hoy."],
    [v2({ kind: "semana", n: undefined }), "¿Cómo fue tu semana? Hacé el check-in en BataGris."],
    [v2({ kind: "semana", n: undefined, locale: "es-MX" }), "¿Cómo fue tu semana? Haz el check-in en BataGris."],
    // ADR-042: con la interfaz en inglés el idioma efectivo es en-US.
    [v2({ locale: "en-US" }), "You have 4 things for today."],
    [v2({ locale: "en-US", n: 1 }), "You have 1 thing for today."],
    [v2({ kind: "semana", n: undefined, locale: "en-US" }), "How was your week? Open BataGris for your weekly check-in."],
  ]
  for (const [payload, texto] of casos) {
    const sw = serviceWorker()
    await sw.push(payload)
    assert.equal(sw.shown.length, 1, JSON.stringify(payload))
    assert.equal(sw.shown[0].title, "BataGris")
    assert.equal(sw.shown[0].body, texto)
    assert.equal(sw.shown[0].tag, `care-${ID}`)
    assert.deepEqual({ ...sw.shown[0].data }, { id: ID, kind: payload.kind })
  }
})

await check(async () => {
  // Lo que no corresponde no se muestra: un número fuera de 1–99 o no entero, vencido, otro dispositivo, otro tipo.
  for (const payload of [v2({ n: 0 }), v2({ n: undefined }), v2({ n: 2.5 }), v2({ n: 100 }), v2({ n: "4" }), v2({ expires: pasado }), v2({ device: E }), v2({ kind: "otro" }), v2({ v: 3 }), v2({ kind: "semana", n: 4 })]) {
    const sw = serviceWorker()
    await sw.push(payload)
    assert.equal(sw.shown.length, 0, JSON.stringify(payload))
  }
})

await check(async () => {
  // Al tocarlo: «Tu día de hoy» o el check-in; el recordatorio de CU-06 (v1) sigue igual.
  const sw = serviceWorker()
  await sw.click({ id: ID, kind: "dia" })
  await sw.click({ id: ID, kind: "semana" })
  await sw.click({ id: ID })
  await sw.click({ id: "no-es-un-id", kind: "dia" })
  assert.deepEqual(sw.opened, ["/cuidado/hoy", "/cuidado/bienestar/semana", `/cuidado/avisos/${ID}`])
  const v1 = serviceWorker()
  await v1.push({ v: 1, id: ID, device: D, expires: futuro, locale: "es-AR" })
  assert.equal(v1.shown[0].body, "Tenés un recordatorio en BataGris. Abrí la app para verlo.")
  assert.deepEqual({ ...v1.shown[0].data }, { id: ID })
  for (const [locale, body] of [["es-MX", "Tienes un recordatorio en BataGris. Abre la app para verlo."], ["en-US", "You have a reminder in BataGris. Open the app to see it."]]) {
    const sw = serviceWorker()
    await sw.push({ v: 1, id: ID, device: D, expires: futuro, locale })
    assert.equal(sw.shown[0].title, "BataGris")
    assert.equal(sw.shown[0].body, body)
  }
})

console.log(`check-care-avisos: ${n} comprobaciones aprobadas`)
