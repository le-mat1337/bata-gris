// CU-10 (audio de la CEO del 20/10): Red y Para vos se relacionan con dónde vive la persona, y los
// recursos de apoyo dependen del país. Contenido configurable en lib/care/content/.
import assert from "node:assert/strict"
import fs from "node:fs"
import { load } from "./lib/load-ts.mjs"
const l = load("lib/care/location.ts")
assert.equal(l.normalizarLugar("  Ciudad de México "), "ciudad de mexico")
assert.equal(l.normalizarLugar("CABA"), "buenos aires", "CABA y Capital Federal son Buenos Aires")
assert.equal(l.normalizarLugar("Capital Federal"), "buenos aires")
assert.equal(l.normalizarLugar("CDMX"), "ciudad de mexico")
const ba = { pais: "Argentina", ciudad: "Buenos Aires" }
assert(l.coincideLugar({ pais: "Argentina", ciudad: "Buenos Aires" }, ba))
assert(l.coincideLugar({ pais: "Argentina", ciudad: "CABA" }, ba))
assert(!l.coincideLugar({ pais: "Argentina", ciudad: "Córdoba" }, ba), "Otra ciudad del mismo país no es «cerca»")
assert(l.coincideLugar({ pais: "Argentina" }, ba), "Algo de todo el país vale para cualquier ciudad")
assert(l.coincideLugar({ pais: "*" }, ba), "Lo online es para todos")
assert(!l.coincideLugar({ pais: "México", ciudad: "Ciudad de México" }, ba))
assert(l.coincideLugar({ pais: "Argentina", ciudad: "Córdoba" }, { pais: "Argentina", ciudad: "" }), "Sin ciudad, todo el país")
assert(!l.coincideLugar({ pais: "Argentina" }, { pais: "", ciudad: "" }), "Sin país no hay coincidencias")
// Orden: misma ciudad, mismo país, el resto.
const items = [{ id: "mx", pais: "México", ciudad: "Ciudad de México" }, { id: "cba", pais: "Argentina", ciudad: "Córdoba" }, { id: "ba", pais: "Argentina", ciudad: "Buenos Aires" }]
assert.deepEqual(l.porCercania(items, ba).map((i) => i.id), ["ba", "cba", "mx"])
assert.equal(l.lugarTexto(ba), "Buenos Aires, Argentina")
assert.equal(l.lugarTexto({ pais: "México", ciudad: "" }), "México")
assert.equal(l.lugarTexto({ pais: "", ciudad: "" }), "")

// Recursos de apoyo por país: emergencia siempre; solo líneas verificadas a la vista.
const r = l.recursosDe("argentina")
assert.equal(r.pais, "Argentina"); assert.equal(r.emergencia.numero, "911")
assert(r.lineas.length >= 1 && r.lineas.every((x) => x.verificado), "Solo verificadas")
assert.equal(l.recursosDe("México").lineas[0].numero, "800 911 2000")
assert.equal(l.recursosDe("España").emergencia.numero, "112")
assert(l.recursosDe("Costa Rica").lineas.every((x) => x.verificado), "La línea sin confirmar no se muestra")
const otro = l.recursosDe("Bolivia")
assert.equal(otro.pais, null, "País sin datos: texto general"); assert.equal(otro.emergencia, null)
const raw = JSON.parse(fs.readFileSync("lib/care/content/recursos_apoyo.json", "utf8"))
for (const [pais, data] of Object.entries(raw.paises)) {
  assert(data.emergencia?.numero, `${pais}: falta emergencia`)
  for (const linea of data.lineas) assert(linea.fuente && typeof linea.verificado === "boolean", `${pais}: ${linea.nombre} sin fuente o estado`)
}
// Contenido de ejemplo de la Red etiquetado por lugar.
const red = JSON.parse(fs.readFileSync("lib/care/content/red_ejemplo.json", "utf8"))
for (const lista of ["publicaciones", "encuentros", "eventos"]) assert(red[lista].every((x) => x.pais), `${lista} con país`)
assert(red.encuentros.some((x) => l.coincideLugar(x, ba)) && red.encuentros.some((x) => l.coincideLugar(x, { pais: "México", ciudad: "Ciudad de México" })), "Ejemplos en Buenos Aires y en México")
console.log("check-care-location: ok")
