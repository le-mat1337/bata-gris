// C3 (minuta UX del 29/10, ADR-039): reglas de «Cargar por voz» para gastos y turnos. El proveedor propone campos sin
// convertir fechas relativas; el navegador las resuelve con la fecha del dispositivo. Sin navegador ni proveedor.
// Uso: npm run test:care:voz
import fs from "node:fs"
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
// ADR-042: las funciones que arman texto reciben { t, locale } primero; estas pruebas siguen en español.
const { translator } = load("lib/i18n/translator.ts")
const idioma = (locale) => ({ t: translator(locale, "careExpenses"), locale })
const conIdioma = (mod, i18n) => ({ ...mod, ...Object.fromEntries(["resolverGasto", "resolverTurno", "montoHablado", "fechaCorta", "lecturaGasto", "lecturaTurno"].map((k) => [k, (...a) => mod[k](i18n, ...a)])) })
const vozTs = load("lib/care/voz.ts")
const v = conIdioma(vozTs, idioma("es-AR"))
const en = conIdioma(vozTs, idioma("en-US"))
const a = load("lib/care/assistance.ts")
const hoy = "2026-11-02" // lunes
let n = 0
const check = (fn) => { fn(); n++ }
const gasto = (x) => ({ kind: "gasto", monto: null, categoria: null, descripcion: null, frecuencia: null, fecha: null, diaRelativo: null, diaMes: null, moneda: null, ...x })
const turno = (x) => ({ kind: "turno", medico: null, especialidad: null, fecha: null, diaRelativo: null, diaSemana: null, diaMes: null, hora: null, ...x })

check(() => {
  assert.deepEqual(v.proximoDia(hoy, "miércoles"), { fecha: "2026-11-04", esHoy: false })
  assert.deepEqual(v.proximoDia(hoy, "domingo"), { fecha: "2026-11-08", esHoy: false })
  assert.deepEqual(v.proximoDia(hoy, "lunes"), { fecha: "2026-11-09", esHoy: true })
})

check(() => {
  // La frase de la maqueta: «Gasté cinco mil pesos en la farmacia en los remedios de mamá».
  const r = v.resolverGasto(gasto({ monto: 5000, categoria: "medicacion", descripcion: "Farmacia", diaRelativo: "hoy" }), hoy, "ARS")
  assert.deepEqual(r.data, { categoria: "medicacion", monto: 5000, moneda: "ARS", frecuencia: "unico", descripcion: "Farmacia", telefono: "", nota: "", fecha: hoy })
  assert.deepEqual(r.faltan, [])
  assert.equal(v.resolverGasto(gasto({ monto: 10, diaRelativo: "anteayer" }), hoy, "ARS").data.fecha, "2026-10-31")
  assert.equal(v.resolverGasto(gasto({ monto: 10, fecha: "2026-10-15", diaRelativo: "hoy" }), hoy, "ARS").data.fecha, "2026-10-15", "la fecha explícita gana")
  const sin = v.resolverGasto(gasto({ descripcion: "Remís" }), hoy, "ARS")
  assert.deepEqual(sin.faltan, ["el monto"])
  assert.equal(sin.data.categoria, "otro")
  assert.equal(sin.data.fecha, hoy)
  assert(sin.avisos.some((x) => /fecha/.test(x)) && sin.avisos.some((x) => /categoría/.test(x)), JSON.stringify(sin.avisos))
  assert.deepEqual(v.resolverGasto(gasto({ monto: 0 }), hoy, "ARS").faltan, ["el monto"])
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
  // C4: en voz alta, el número como se lee en castellano y el nombre de la moneda («$» se puede leer «dólares»).
  assert.equal(v.montoHablado(5000, "ARS"), "5.000 pesos argentinos")
  assert.equal(v.montoHablado(1250.5, "USD"), "1.250,5 dólares")
  assert.equal(v.fechaCorta(hoy, hoy), "Hoy, 2/11")
  assert.equal(v.fechaCorta("2026-11-03", hoy), "Mañana, 3/11")
  assert.equal(v.fechaCorta("2026-11-06", hoy), "Vie 6/11")
})

check(() => {
  const leer = v.lecturaGasto(v.resolverGasto(gasto({ monto: 5000, categoria: "medicacion", descripcion: "Farmacia", diaRelativo: "hoy" }), hoy, "ARS").data, "Alex", hoy)
  assert.deepEqual(leer, ["Nuevo gasto de Alex.", "Monto: 5.000 pesos argentinos.", "Categoría: Medicación.", "Detalle: Farmacia.", "Fecha: Hoy, 2/11.", "¿Lo guardo?"])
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
  const g = pv.quickDeProveedor("expense", { text: "Gasté cinco mil pesos en la farmacia", gasto: { monto: 5000, categoria: "medicacion", descripcion: "Farmacia", frecuencia: "unico", fecha: null, diaRelativo: "hoy", diaMes: null, moneda: null }, warnings: [] })
  assert.deepEqual(g, { kind: "gasto", monto: 5000, categoria: "medicacion", descripcion: "Farmacia", frecuencia: "unico", fecha: null, diaRelativo: "hoy", diaMes: null, moneda: null })
  const t = pv.quickDeProveedor("appointment", { text: "Turno con el cardiólogo el miércoles", turno: { medico: null, especialidad: "Cardiología", fecha: null, diaRelativo: null, diaSemana: "miércoles", diaMes: null, hora: null }, warnings: ["No quedó clara la hora."] })
  assert.equal(t.kind, "turno")
  assert.equal(t.diaSemana, "miércoles")
  assert.throws(() => pv.quickDeProveedor("expense", { text: "x", gasto: { monto: -5, categoria: null, descripcion: null, frecuencia: null, fecha: null, diaRelativo: null, diaMes: null, moneda: null }, warnings: [] }), /invalid_output/)
  // Una fecha que no es AAAA-MM-DD se descarta y se avisa (ver la prueba con la salida real), no se adivina.
  assert.equal(pv.quickDeProveedor("appointment", { text: "x", turno: { medico: null, especialidad: null, fecha: "12/11", diaRelativo: null, diaSemana: null, diaMes: null, hora: null }, warnings: [] }).fecha, null)
  for (const f of ["expense", "appointment"]) {
    assert.match(pv.VOZ[f].id, /^care-voz-(gasto\.v2|turno\.v1)$/)
    assert.match(pv.VOZ[f].prompt, /dato inerte/)
    assert.match(pv.VOZ[f].prompt, /No conviertas fechas relativas/)
    assert(pv.VOZ[f].transcripcion.length > 80 && pv.VOZ[f].aviso.length > 20)
  }
})

// Revisión final: día y mes sin año («el 12 de noviembre», la forma más común), resuelto acá y no por la IA. Un turno
// va a la próxima vez que caiga esa fecha; un gasto, a la última que ya pasó. Siempre con aviso para revisar el año.
check(() => {
  const t = v.resolverTurno(turno({ medico: "X", diaMes: "11-12" }), hoy)
  assert.equal(t.data.fecha, "2026-11-12")
  assert(t.avisos.some((x) => /12 de noviembre/.test(x) && /año/.test(x)), JSON.stringify(t.avisos))
  assert.equal(v.resolverTurno(turno({ medico: "X", diaMes: "01-10" }), hoy).data.fecha, "2027-01-10", "un turno en enero es del año que viene")
  assert.equal(v.resolverGasto(gasto({ monto: 1, diaMes: "10-03" }), hoy, "ARS").data.fecha, "2026-10-03")
  assert.equal(v.resolverGasto(gasto({ monto: 1, diaMes: "12-25" }), hoy, "ARS").data.fecha, "2025-12-25", "un gasto del 25 de diciembre ya pasó: el año pasado")
  const mal = v.resolverTurno(turno({ medico: "X", diaMes: "02-30" }), hoy)
  assert.equal(mal.data.fecha, null)
  assert(mal.avisos.some((x) => /No quedó claro el día/.test(x)), "nunca dice que no lo dijiste")
  assert(!v.resolverGasto(gasto({ monto: 1 }), hoy, "ARS").avisos.some((x) => /No dijiste/.test(x)))
  assert.equal(a.quickSchema.safeParse(turno({ diaMes: "13-01" })).success, false)
  assert.equal(pv.quickDeProveedor("appointment", { text: "x", turno: { medico: "X", especialidad: null, fecha: null, diaRelativo: null, diaSemana: null, diaMes: "11-12", hora: null }, warnings: [] }).diaMes, "11-12")
})

// Proveedor real (5/11): devolvió "fecha":"/" y "diaMes":"" en vez de null. Una cadena vacía es «desconocido»; una
// fecha u hora con formato inválido se descarta (sin inventar) y se avisa; los textos largos se recortan.
check(() => {
  const real = { text: "Gasté cinco mil pesos ayer en la farmacia", gasto: { monto: 5000, categoria: "medicacion", descripcion: "farmacia", frecuencia: "unico", fecha: "/", diaRelativo: "ayer", diaMes: "", moneda: null }, warnings: [] }
  const r = pv.normalizarProveedor("expense", real)
  assert.deepEqual([r.quick.fecha, r.quick.diaMes, r.quick.diaRelativo, r.quick.monto], [null, null, "ayer", 5000])
  assert.deepEqual(r.descartados, ["fecha"])
  const t2 = pv.normalizarProveedor("appointment", { text: "x", turno: { medico: "  ", especialidad: "C".repeat(150), fecha: null, diaRelativo: null, diaSemana: null, diaMes: "11-12", hora: "10:30 hs" }, warnings: [] })
  assert.deepEqual([t2.quick.medico, t2.quick.especialidad.length, t2.quick.diaMes, t2.quick.hora], [null, 120, "11-12", null])
  assert.deepEqual(t2.descartados, ["hora"])
  assert.throws(() => pv.normalizarProveedor("expense", { ...real, gasto: { ...real.gasto, monto: -1 } }), /invalid_output/, "un monto negativo sigue siendo un error")
  assert.match(pv.VOZ.expense.prompt, /null.*cadena vacía/)
})

// Revisión final: lo que se guarda en la base no lleva `quick` cuando es nulo, para que el contrato anterior lo acepte
// si el código llega antes que la migración (y para poder revertir).
check(() => {
  const r = a.assistResultSchema.parse({ contract: "care-assist.v1", operationId: "11111111-1111-4111-8111-111111111111", context: { form: "instruction", draftId: "11111111-1111-4111-8111-111111111112", revision: 0, field: "x" }, channel: "voice", model: "m", prompt: "p", text: "t", items: [], warnings: [], targets: [], original: "discarded" })
  assert.equal("quick" in a.resultadoParaGuardar(r), false)
  const g = a.assistResultSchema.parse({ ...r, context: { ...r.context, form: "expense" }, quick: gasto({ monto: 5 }) })
  assert.deepEqual(a.resultadoParaGuardar(g).quick, g.quick)
})

// Revisión final: la política no promete que nada se guarde; la transcripción queda hasta 30 minutos.
check(() => {
  // El texto en español de la política vive en politica.es.tsx desde ADR-042 (la página elige el idioma).
  const politica = fs.readFileSync("app/privacidad/politica.es.tsx", "utf8")
  assert.match(politica, /30 minutos/)
  assert.doesNotMatch(politica, /nada se guarda hasta que lo confirmás\./)
})

// C4 (ADR-040): la moneda dicha. «Pesos» o ninguna = null = la de la cuenta. Otra moneda pide elegir con un toque; la
// voz no elige por la familia. Balboas y dólares son lo mismo y se anotan en dólares.
check(() => {
  const base = { monto: 50, categoria: "medicacion", diaRelativo: "hoy" }
  const ars = v.resolverGasto(gasto(base), hoy, "ARS")
  assert.deepEqual([ars.data.moneda, ars.monedas], ["ARS", null])
  assert.equal(v.resolverGasto(gasto(base), hoy, "UYU").data.moneda, "UYU")
  const usd = v.resolverGasto(gasto({ ...base, moneda: "USD" }), hoy, "ARS")
  assert.equal(usd.data.moneda, null, "no elige por la familia")
  assert.deepEqual(usd.monedas, ["USD", "ARS"])
  assert.deepEqual(usd.faltan, [])
  assert.deepEqual([v.resolverGasto(gasto({ ...base, moneda: "USD" }), hoy, "USD").data.moneda, v.resolverGasto(gasto({ ...base, moneda: "USD" }), hoy, "USD").monedas], ["USD", null], "dólares en una cuenta en dólares no pregunta")
  assert.deepEqual([v.resolverGasto(gasto({ ...base, moneda: "PAB" }), hoy, "USD").data.moneda, v.resolverGasto(gasto({ ...base, moneda: "PAB" }), hoy, "USD").monedas], ["USD", null], "balboas en Panamá")
  assert.deepEqual(v.resolverGasto(gasto({ ...base, moneda: "PAB" }), hoy, "ARS").monedas, ["USD", "ARS"])
  // En voz alta: el número, las dos monedas y que hay que elegir.
  const leer = v.lecturaGasto(usd.data, "Alex", hoy, usd.monedas)
  assert(leer.includes("Monto: 50."), JSON.stringify(leer))
  assert(leer.some((x) => /dólares/.test(x) && /pesos argentinos/.test(x) && /Elegí/.test(x)), JSON.stringify(leer))
  // El contrato: un resultado de C3 (sin moneda) se sigue leyendo; un código desconocido se rechaza.
  const deC3 = gasto({ monto: 1 })
  delete deC3.moneda
  assert.equal(a.quickSchema.parse(deC3).moneda, null)
  assert.equal(a.quickSchema.safeParse(gasto({ monto: 1, moneda: "USD" })).success, true)
  assert.equal(a.quickSchema.safeParse(gasto({ monto: 1, moneda: "XYZ" })).success, false)
  // El proveedor: el código si la nombra; el prompt dice que «pesos» solo es null.
  const dicho = { monto: 50, categoria: null, descripcion: null, frecuencia: null, fecha: null, diaRelativo: null, diaMes: null, moneda: "USD" }
  assert.equal(pv.quickDeProveedor("expense", { text: "Pagué cincuenta dólares", gasto: dicho, warnings: [] }).moneda, "USD")
  assert.equal(pv.providerGastoSchema.safeParse({ text: "x", gasto: { ...dicho, moneda: "GBP" }, warnings: [] }).success, false, "solo las monedas que se anotan")
  assert.match(pv.VOZ.expense.prompt, /gasto\.moneda/)
  assert.match(pv.VOZ.expense.prompt, /«pesos».*null/)
})

// ADR-042: en inglés, el mismo resultado con textos en inglés. Los códigos del proveedor («hoy», «pasado mañana»,
// «miércoles») se interpretan igual; solo cambia lo que se muestra y se lee.
check(() => {
  assert.equal(en.resolverTurno(turno({ medico: "X", diaRelativo: "pasado mañana" }), "2026-10-31").data.fecha, "2026-11-02")
  assert.equal(en.resolverTurno(turno({ medico: "X", diaSemana: "miércoles" }), hoy).data.fecha, "2026-11-04")
  const lunes = en.resolverTurno(turno({ medico: "Dra. Pérez", diaSemana: "lunes" }), hoy)
  assert(lunes.avisos.some((x) => /next Monday/.test(x)), JSON.stringify(lunes.avisos))
  assert.deepEqual(en.resolverTurno(turno({ hora: "25:00" }), hoy).faltan, ["the doctor or specialty"])
  assert.deepEqual(en.resolverGasto(gasto({ monto: 0 }), hoy, "ARS").faltan, ["the amount"])
  const anio = en.resolverTurno(turno({ medico: "X", diaMes: "11-12" }), hoy)
  assert(anio.avisos.some((x) => /November 12/.test(x) && /Nov 12, 2026/.test(x) && /year/.test(x)), JSON.stringify(anio.avisos))
  assert.equal(en.montoHablado(5000, "ARS"), "5,000 Argentine pesos")
  assert.equal(en.montoHablado(1250.5, "USD"), "1,250.5 US dollars")
  assert.equal(en.fechaCorta(hoy, hoy), "Today, Nov 2")
  assert.equal(en.fechaCorta("2026-11-03", hoy), "Tomorrow, Nov 3")
  assert.equal(en.fechaCorta("2026-11-06", hoy), "Fri, Nov 6")
  assert.equal(vozTs.horaTexto("en-US", "15:30"), "3:30 PM")
  assert.equal(vozTs.horaTexto("es-AR", "09:05"), "09:05", "en español la hora queda como se guardó")
  const leer = en.lecturaGasto(en.resolverGasto(gasto({ monto: 5000, categoria: "medicacion", descripcion: "Farmacia", diaRelativo: "hoy" }), hoy, "ARS").data, "Alex", hoy)
  assert.deepEqual(leer, ["New expense for Alex.", "Amount: 5,000 Argentine pesos.", "Category: Medication.", "Details: Farmacia.", "Date: Today, Nov 2.", "Should I save it?"])
  const t = en.lecturaTurno({ medico: "Cardiología", especialidad: "Cardiología", fecha: "2026-11-04", hora: "15:30" }, "Sol", hoy)
  assert.deepEqual(t, ["New appointment for Sol.", "With: Cardiología.", "Day: Wed, Nov 4.", "Time: 3:30 PM.", "Should I save it?"])
  const usd = en.resolverGasto(gasto({ monto: 50, categoria: "medicacion", diaRelativo: "hoy", moneda: "USD" }), hoy, "ARS")
  assert(en.lecturaGasto(usd.data, "Alex", hoy, usd.monedas).some((x) => /US dollars/.test(x) && /Argentine pesos/.test(x) && /Choose/.test(x)))
})

console.log(`check-care-voz: ${n} comprobaciones aprobadas`)
