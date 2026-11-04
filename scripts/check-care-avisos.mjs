// C2b (minuta UX del 29/10, ADR-041): aviso de la mañana «Tenés N cosas para hoy» y recordatorio del check-in semanal.
// Conteo con las reglas de «Tu día de hoy», rutas de vuelta después del ingreso y contratos. Sin red ni base.
// Uso: npm run test:care:avisos
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const h = load("lib/care/hoy.ts")
const c = load("lib/care/contracts.ts")
const a = load("lib/care/avisos.ts")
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
  assert.equal(a.noticeReasons.nothing_today, "No había nada pendiente")
  assert.equal(a.noticeReasons.already_done, "Ya hiciste el check-in")
})

console.log(`check-care-avisos: ${n} comprobaciones aprobadas`)
