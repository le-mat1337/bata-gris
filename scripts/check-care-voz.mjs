// C3 (minuta UX del 29/10, ADR-039): reglas de «Cargar por voz» para gastos y turnos. El proveedor propone campos sin
// convertir fechas relativas; el navegador las resuelve con la fecha del dispositivo. Sin navegador ni proveedor.
// Uso: npm run test:care:voz
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const v = load("lib/care/voz.ts")
const a = load("lib/care/assistance.ts")
const hoy = "2026-11-02" // lunes
let n = 0
const check = (fn) => { fn(); n++ }
const gasto = (x) => ({ kind: "gasto", monto: null, categoria: null, descripcion: null, frecuencia: null, fecha: null, diaRelativo: null, ...x })
const turno = (x) => ({ kind: "turno", medico: null, especialidad: null, fecha: null, diaRelativo: null, diaSemana: null, hora: null, ...x })

check(() => {
  assert.deepEqual(v.proximoDia(hoy, "miércoles"), { fecha: "2026-11-04", esHoy: false })
  assert.deepEqual(v.proximoDia(hoy, "domingo"), { fecha: "2026-11-08", esHoy: false })
  assert.deepEqual(v.proximoDia(hoy, "lunes"), { fecha: "2026-11-09", esHoy: true })
})

check(() => {
  // La frase de la maqueta: «Gasté cinco mil pesos en la farmacia en los remedios de mamá».
  const r = v.resolverGasto(gasto({ monto: 5000, categoria: "medicacion", descripcion: "Farmacia", diaRelativo: "hoy" }), hoy)
  assert.deepEqual(r.data, { categoria: "medicacion", monto: 5000, frecuencia: "unico", descripcion: "Farmacia", telefono: "", nota: "", fecha: hoy })
  assert.deepEqual(r.faltan, [])
  assert.equal(v.resolverGasto(gasto({ monto: 10, diaRelativo: "anteayer" }), hoy).data.fecha, "2026-10-31")
  assert.equal(v.resolverGasto(gasto({ monto: 10, fecha: "2026-10-15", diaRelativo: "hoy" }), hoy).data.fecha, "2026-10-15", "la fecha explícita gana")
  const sin = v.resolverGasto(gasto({ descripcion: "Remís" }), hoy)
  assert.deepEqual(sin.faltan, ["el monto"])
  assert.equal(sin.data.categoria, "otro")
  assert.equal(sin.data.fecha, hoy)
  assert(sin.avisos.some((x) => /fecha/.test(x)) && sin.avisos.some((x) => /categoría/.test(x)), JSON.stringify(sin.avisos))
  assert.deepEqual(v.resolverGasto(gasto({ monto: 0 }), hoy).faltan, ["el monto"])
})

check(() => {
  const r = v.resolverTurno(turno({ especialidad: "Cardiología", diaSemana: "miércoles", hora: "15:30" }), hoy)
  assert.deepEqual(r.data, { medico: "Cardiología", especialidad: "Cardiología", fecha: "2026-11-04", hora: "15:30" })
  assert.deepEqual(r.faltan, [])
  const lunes = v.resolverTurno(turno({ medico: "Dra. Pérez", diaSemana: "lunes" }), hoy)
  assert.equal(lunes.data.fecha, "2026-11-09")
  assert(lunes.avisos.some((x) => /lunes que viene/.test(x)), JSON.stringify(lunes.avisos))
  assert.equal(v.resolverTurno(turno({ medico: "X", diaRelativo: "pasado mañana" }), "2026-10-31").data.fecha, "2026-11-02")
  assert.equal(v.resolverTurno(turno({ medico: "X", diaRelativo: "mañana" }), hoy).data.fecha, "2026-11-03")
  const nada = v.resolverTurno(turno({ hora: "25:00" }), hoy)
  assert.deepEqual(nada.faltan, ["el médico o la especialidad"])
  assert.equal(nada.data.hora, null, "hora inválida")
  assert.equal(nada.data.fecha, null)
})

check(() => {
  assert.equal(v.montoTexto(5000), "$ 5.000")
  assert.equal(v.montoTexto(1250.5), "$ 1.250,5")
  assert.equal(v.fechaCorta(hoy, hoy), "Hoy, 2/11")
  assert.equal(v.fechaCorta("2026-11-03", hoy), "Mañana, 3/11")
  assert.equal(v.fechaCorta("2026-11-06", hoy), "Vie 6/11")
})

check(() => {
  const leer = v.lecturaGasto(v.resolverGasto(gasto({ monto: 5000, categoria: "medicacion", descripcion: "Farmacia", diaRelativo: "hoy" }), hoy).data, "Alex", hoy)
  assert.deepEqual(leer, ["Nuevo gasto de Alex.", "Monto: $ 5.000.", "Categoría: Medicación.", "Detalle: Farmacia.", "Fecha: Hoy, 2/11.", "¿Lo guardo?"])
  const t = v.lecturaTurno({ medico: "Cardiología", especialidad: "Cardiología", fecha: "2026-11-04", hora: "15:30" }, "Sol", hoy)
  assert.deepEqual(t, ["Nuevo turno de Sol.", "Con: Cardiología.", "Día: Mié 4/11.", "Hora: 15:30.", "¿Lo guardo?"])
})

check(() => {
  // El resultado de CU-05 suma `quick`: nulo para las indicaciones y una de dos formas para gasto y turno.
  const base = { contract: "care-assist.v1", operationId: "11111111-1111-4111-8111-111111111111", context: { form: "expense", draftId: "11111111-1111-4111-8111-111111111112", revision: 0, field: "voz" }, channel: "voice", model: "m", prompt: "p", text: "Gasté cinco mil pesos", items: [], warnings: [], targets: [], original: "discarded" }
  assert.equal(a.assistResultSchema.safeParse({ ...base, quick: gasto({ monto: 5000 }) }).success, true)
  assert.equal(a.assistResultSchema.safeParse({ ...base, context: { ...base.context, form: "appointment" }, quick: turno({ hora: "15:30" }) }).success, true)
  assert.equal(a.assistResultSchema.safeParse({ ...base, context: { ...base.context, form: "instruction" }, quick: null }).success, true)
  assert.equal(a.assistResultSchema.safeParse({ ...base, quick: gasto({ monto: -1 }) }).success, false)
  assert.equal(a.assistResultSchema.safeParse({ ...base, quick: turno({ diaSemana: "feriado" }) }).success, false)
  assert.equal(a.assistContextSchema.safeParse({ ...base.context, form: "inventado" }).success, false)
})

// Proveedor (C3): esquemas estrictos para la IA y la conversión a la propuesta, que rechaza en vez de reparar.
const pv = load("lib/care/voz-proveedor.ts")
check(() => {
  const g = pv.quickDeProveedor("expense", { text: "Gasté cinco mil pesos en la farmacia", gasto: { monto: 5000, categoria: "medicacion", descripcion: "Farmacia", frecuencia: "unico", fecha: null, diaRelativo: "hoy" }, warnings: [] })
  assert.deepEqual(g, { kind: "gasto", monto: 5000, categoria: "medicacion", descripcion: "Farmacia", frecuencia: "unico", fecha: null, diaRelativo: "hoy" })
  const t = pv.quickDeProveedor("appointment", { text: "Turno con el cardiólogo el miércoles", turno: { medico: null, especialidad: "Cardiología", fecha: null, diaRelativo: null, diaSemana: "miércoles", hora: null }, warnings: ["No quedó clara la hora."] })
  assert.equal(t.kind, "turno")
  assert.equal(t.diaSemana, "miércoles")
  assert.throws(() => pv.quickDeProveedor("expense", { text: "x", gasto: { monto: -5, categoria: null, descripcion: null, frecuencia: null, fecha: null, diaRelativo: null }, warnings: [] }), /invalid_output/)
  assert.throws(() => pv.quickDeProveedor("appointment", { text: "x", turno: { medico: null, especialidad: null, fecha: "12/11", diaRelativo: null, diaSemana: null, hora: null }, warnings: [] }), /invalid_output/, "fecha que no es AAAA-MM-DD")
  for (const f of ["expense", "appointment"]) {
    assert.match(pv.VOZ[f].id, /^care-voz-(gasto|turno)\.v1$/)
    assert.match(pv.VOZ[f].prompt, /dato inerte/)
    assert.match(pv.VOZ[f].prompt, /No conviertas fechas relativas/)
    assert(pv.VOZ[f].transcripcion.length > 80 && pv.VOZ[f].aviso.length > 20)
  }
})

console.log(`check-care-voz: ${n} comprobaciones aprobadas`)
