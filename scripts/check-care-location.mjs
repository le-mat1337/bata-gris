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
// ADR-042: los textos en inglés de recursos y de la Red van aparte (*.en.json) y nunca traen teléfonos ni fuentes;
// los números, la verificación y los lugares salen siempre del archivo en español.
const c = load("lib/care/content/localized.ts")
const rawEn = JSON.parse(fs.readFileSync("lib/care/content/recursos_apoyo.en.json", "utf8"))
assert.deepEqual(Object.keys(rawEn.paises).sort(), Object.keys(raw.paises).sort(), "Mismos países en los dos idiomas")
for (const [pais, data] of Object.entries(rawEn.paises)) {
  assert.equal(data.lineas.length, raw.paises[pais].lineas.length, `${pais}: una traducción por línea`)
  assert.doesNotMatch(JSON.stringify(data), /numero|fuente|verificado/, `${pais}: sin números ni fuentes en la traducción`)
  const digitos = (t) => t.match(/\d+/g) ?? []
  data.lineas.forEach((linea, i) => {
    assert(linea.nombre && linea.detalle, `${pais}: línea sin texto en inglés`)
    const original = raw.paises[pais].lineas[i]
    for (const d of digitos(linea.nombre + " " + linea.detalle)) assert(digitos(original.nombre + " " + original.detalle).includes(d), `${pais}: «${d}» no está en el texto en español (los teléfonos van solo en «numero»)`)
  })
}
const enAr = c.recursosApoyo("argentina", "en-US"), esAr = c.recursosApoyo("argentina", "es-AR")
assert.deepEqual(enAr.lineas.map((x) => x.numero), esAr.lineas.map((x) => x.numero), "El idioma no cambia los teléfonos")
assert.equal(enAr.emergencia.numero, "911"); assert.equal(enAr.emergencia.nombre, "Emergency services"); assert.equal(enAr.paisNombre, "Argentina")
assert.equal(c.recursosApoyo("México", "en-US").paisNombre, "Mexico")
assert.equal(c.recursosApoyo("España", "en-US").lineas[0].numero, "024")
assert.deepEqual({ ...esAr, paisNombre: undefined }, { ...l.recursosDe("argentina"), paisNombre: undefined }, "En español, lo mismo que recursosDe")
assert(c.recursosApoyo("Costa Rica", "en-US").lineas.every((x) => x.verificado), "La línea sin confirmar tampoco se muestra en inglés")
assert.equal(c.recursosApoyo("Bolivia", "en-US").emergencia, null, "País sin datos: texto general, sin inventar teléfonos")
const redEn = JSON.parse(fs.readFileSync("lib/care/content/red_ejemplo.en.json", "utf8"))
for (const lista of ["publicaciones", "encuentros", "eventos"]) {
  assert.deepEqual(Object.keys(redEn[lista]).sort(), red[lista].map((x) => x.id).sort(), `${lista}: una traducción por elemento`)
  for (const [id, campos] of Object.entries(redEn[lista])) for (const campo of Object.keys(campos)) assert(!["id", "pais", "ciudad", "likes", "tono", "modo", "autor", "inicial"].includes(campo), `${lista}.${id}: ${campo} no se traduce`)
}
const redIngles = c.redDeEjemplo("en-US")
assert.equal(redIngles.encuentros.find((x) => x.id === "online").pais, "*", "Los lugares no cambian")
assert.equal(redIngles.publicaciones.find((x) => x.id === "marcela").likes, red.publicaciones[0].likes)
assert.equal(c.redDeEjemplo("es-AR").eventos[0].titulo, red.eventos[0].titulo)
console.log("check-care-location: ok")
