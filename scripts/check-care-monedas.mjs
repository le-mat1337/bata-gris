// C4 (minuta UX del 29/10, ADR-040): gastos en la moneda de cada país, con su formato y totales por moneda. Sin
// navegador. Uso: npm run test:care:monedas
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const m = load("lib/care/monedas.ts")
// ADR-042: el resumen recibe { t, locale } primero; estas pruebas siguen en español.
const { translator } = load("lib/i18n/translator.ts")
const expensesTs = load("lib/care/expenses.ts")
const e = { ...expensesTs, resumenGastos: (...a) => expensesTs.resumenGastos({ t: translator("es-AR", "careExpenses"), locale: "es-AR" }, ...a) }
let n = 0
const check = (fn) => { fn(); n++ }

check(() => {
  // Los países de la minuta.
  for (const [pais, codigo] of [["Argentina", "ARS"], ["Panamá", "USD"], ["Costa Rica", "CRC"], ["Perú", "PEN"], ["Uruguay", "UYU"], ["Guatemala", "GTQ"]]) assert.equal(m.monedaDe({ pais }), codigo, pais)
  assert.equal(m.monedaDe({}), "ARS", "sin país")
  assert.equal(m.monedaDe({ pais: "Otro" }), "ARS")
  assert.equal(m.monedaDe({ pais: "Uruguay", moneda: "USD" }), "USD", "la moneda elegida en el perfil manda")
  const PAISES = ["Argentina", "Bolivia", "Brasil", "Chile", "Colombia", "Costa Rica", "Cuba", "Ecuador", "El Salvador", "Guatemala", "Honduras", "México", "Nicaragua", "Panamá", "Paraguay", "Perú", "Puerto Rico", "República Dominicana", "Uruguay", "Venezuela", "España", "Estados Unidos", "Otro"]
  for (const p of PAISES) assert(m.MONEDAS[m.monedaDe({ pais: p })], `${p} tiene una moneda conocida`)
})

check(() => {
  // El formato de pesos argentinos no cambia («$25.800»); el resto, con su país y un símbolo que no se confunda.
  assert.equal(m.formatoMonto(25800, "ARS"), "$25.800")
  assert.equal(m.formatoMonto(1250.5, "ARS"), "$1.250,5")
  assert.equal(m.formatoMonto(15000, "UYU"), "$U 15.000")
  assert.equal(m.formatoMonto(1250.5, "USD"), "US$ 1,250.5")
  assert.equal(m.formatoMonto(1250.5, "PEN"), "S/ 1,250.5")
  assert.equal(m.formatoMonto(15000, "CRC"), "₡15 000")
  assert.equal(m.formatoMonto(15000, "GTQ"), "Q 15,000")
  assert.equal(m.formatoMonto(10, "BRL"), "R$ 10")
  assert.equal(m.MONEDAS.UYU.nombre, "pesos uruguayos")
  assert.equal(m.MONEDAS.USD.nombre, "dólares")
})

const g = (monto, moneda, extra = {}) => ({ data: { monto, ...(moneda ? { moneda } : {}), categoria: "cuidado", descripcion: "x", fecha: "2026-11-01", ...extra } })
check(() => {
  const items = [g(800, null), g(25000, "ARS"), g(50, "USD"), g(10.5, "USD")]
  assert.deepEqual(Object.fromEntries(m.totalesPorMoneda(items)), { ARS: 25800, USD: 60.5 })
  assert.equal(m.textoTotales(m.totalesPorMoneda(items)), "$25.800 + US$ 60.5")
  assert.equal(m.textoTotales(m.totalesPorMoneda([])), "$0")
  assert.equal(m.monedaDeGasto(g(1, null)), "ARS", "un gasto anterior a C4 es en pesos argentinos")
})

check(() => {
  // El resumen para compartir: cada gasto con su moneda y el total por moneda.
  const hoy = "2026-11-05"
  const r = e.resumenGastos([g(25000, "ARS", { descripcion: "Pañales" }), g(50, "USD", { descripcion: "Remedio importado" })], { quien: "Alex", periodo: "todo", hoy })
  assert.match(r, /• Pañales — cuidado — \$25\.000/)
  assert.match(r, /• Remedio importado — cuidado — US\$ 50/)
  assert.match(r, /^\*Total: \$25\.000 \+ US\$ 50\*$/m)
})

check(() => {
  // La voz (C3): balboas y dólares son lo mismo; otra moneda pide elegir.
  assert.equal(m.mismaMoneda("PAB", "USD"), true)
  assert.equal(m.mismaMoneda("USD", "ARS"), false)
  assert.equal(m.mismaMoneda("ARS", "ARS"), true)
})

check(() => {
  // El monto escrito: en pesos argentinos el punto suele separar miles y en dólares o soles, los centavos.
  assert.equal(m.leerMonto("25.800"), 25800)
  assert.equal(m.leerMonto("1.250,50"), 1250.5)
  assert.equal(m.leerMonto("1250.50"), 1250.5)
  assert.equal(m.leerMonto("1,250.50"), 1250.5)
  assert.equal(m.leerMonto("15 000,5"), 15000.5)
  assert.equal(m.leerMonto("15000"), 15000)
  assert(Number.isNaN(m.leerMonto("doce")))
  // Revisión final: el teclado del teléfono pone «,» o «.» según su región, no según el país del perfil. El dinero
  // tiene a lo sumo dos decimales: un separador solo con una o dos cifras detrás son centavos; con tres, miles.
  assert.equal(m.leerMonto("12,50"), 12.5)
  assert.equal(m.leerMonto("0,5"), 0.5)
  assert.equal(m.leerMonto("12,5"), 12.5)
  assert.equal(m.leerMonto("1.500"), 1500)
  assert.equal(m.leerMonto("12.50"), 12.5)
  assert.equal(m.leerMonto("1.000.000"), 1000000)
  assert.equal(m.separadorDecimal("ARS"), ",")
  assert.equal(m.separadorDecimal("USD"), ".")
})

check(() => {
  // ADR-042: el nombre de la moneda sigue el idioma; el formato del monto, el país de la moneda.
  const es = translator("es-AR", "careExpenses"), en = translator("en-US", "careExpenses")
  for (const codigo of Object.keys(m.MONEDAS)) assert.equal(m.nombreMoneda(es, codigo), m.MONEDAS[codigo].nombre, `${codigo}: el español coincide con el nombre de referencia`)
  assert.equal(m.nombreMoneda(en, "UYU"), "Uruguayan pesos")
  assert.equal(m.nombreMoneda(en, "USD"), "US dollars")
  assert.equal(m.nombreMoneda(en, "PAB"), "PAB", "un código sin nombre queda tal cual")
  assert.equal(m.formatoMonto(25800, "ARS"), "$25.800", "el formato no depende del idioma")
})

console.log(`check-care-monedas: ${n} comprobaciones aprobadas`)
