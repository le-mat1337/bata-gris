// Resumen de gastos para compartir (CU-10): respeta el período elegido y lo dice; varios contactos.
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
// ADR-042: el resumen recibe { t, locale } primero; estas pruebas siguen en español.
const { translator } = load("lib/i18n/translator.ts")
const idioma = (locale) => ({ t: translator(locale, "careExpenses"), locale })
const expensesTs = load("lib/care/expenses.ts")
const e = { ...expensesTs, resumenGastos: (...a) => expensesTs.resumenGastos(idioma("es-AR"), ...a) }
const g = (fecha, monto, categoria = "traslados", descripcion = "Remis", nota = "") => ({ data: { fecha, monto, categoria, descripcion, nota } })
const items = [g("2026-10-25", 800), g("2026-10-02", 25000, "cuidado", "Pañales", "los de siempre"), g("2026-06-10", 1000, "estudios", "Análisis")]
const hoy = "2026-10-26"
assert.equal(e.periodoDesde("mes", hoy), "2026-10-01")
assert.equal(e.periodoDesde("tres", hoy), "2026-07-26")
assert.equal(e.periodoDesde("todo", hoy), "")
assert.equal(e.enPeriodo(items, "mes", hoy).length, 2)
assert.equal(e.enPeriodo(items, "todo", hoy).length, 3)
const r = e.resumenGastos(items, { quien: "Samanta Demo", periodo: "mes", hoy })
assert.match(r, /^\*Resumen de gastos · Samanta Demo\*$/m)
assert.match(r, /^Este mes \(desde el 1 de octubre\)$/m, "El resumen dice qué período cubre")
assert.match(r, /• Remis — traslados — \$800/)
assert.match(r, /• Pañales — cuidado — \$25\.000 \(los de siempre\)/)
assert.doesNotMatch(r, /Análisis/, "Lo de fuera del período no entra")
assert.match(r, /^\*Total: \$25\.800\*$/m, "El total es el del período")
assert.match(r, /Preparado con Bata Gris$/)
assert.match(e.resumenGastos(items, { quien: "vos", periodo: "todo", hoy }), /^Todos los gastos cargados$/m)
assert.match(e.resumenGastos(items, { quien: "vos", periodo: "tres", hoy }), /\*Total: \$25\.800\*/, "Junio queda fuera de los últimos 3 meses")
assert.match(e.resumenGastos(items, { quien: "vos", periodo: "todo", hoy }), /\*Total: \$26\.800\*/)
// Contactos: la lista nueva; el contacto único anterior a CU-10 se lee como lista de uno.
const id = "96000000-0000-4000-8000-000000000002"
assert.deepEqual(e.contactosGastos({}), [])
assert.deepEqual(e.contactosGastos({ compartirGastos: { nombre: "Paula", telefono: "11 4567", frecuencia: "mensual" } }).map((c) => c.nombre), ["Paula"])
const lista = [{ id, nombre: "Tía Marta", telefono: "11", frecuencia: "semanal" }]
assert.deepEqual(e.contactosGastos({ compartirGastos: { nombre: "Paula", telefono: "", frecuencia: "mensual" }, compartirGastosCon: lista }), lista, "La lista manda sobre el contacto viejo")
assert.equal(e.whatsappGastos("11 4567-8900", "hola"), "https://wa.me/1145678900?text=hola")
assert.equal(e.whatsappGastos("", "hola"), "https://wa.me/?text=hola", "Sin teléfono, WhatsApp elige el contacto")
// En inglés: el mismo resumen, con el texto en inglés y los montos con el formato del país de la moneda (ADR-040).
const rEn = expensesTs.resumenGastos(idioma("en-US"), items, { quien: "Samanta Demo", periodo: "mes", hoy })
assert.match(rEn, /^\*Expense summary · Samanta Demo\*$/m)
assert.match(rEn, /^This month \(since October 1\)$/m)
assert.match(rEn, /• Remis — transportation — \$800/)
assert.match(rEn, /^\*Total: \$25\.800\*$/m, "El monto sigue el formato de pesos argentinos")
assert.match(rEn, /Prepared with Bata Gris$/)
assert.equal(expensesTs.periodoTexto(idioma("en-US"), "tres", hoy, true), "the last 3 months (since July 26)")
assert.equal(expensesTs.periodoTexto(idioma("es-AR"), "todo", hoy, true), "todos los gastos cargados")
assert.equal(e.contactosGastos({ compartirGastos: { nombre: "", telefono: "1", frecuencia: "mensual" } }, "Contact")[0].nombre, "Contact")
console.log("check-care-expenses: ok")
