// CU-11 (feedback de la CEO del 26/10): «que resalten un poco más los colores entre páginas». Cada sección del
// cuidado tiene su color; los textos sobre esos colores cumplen AA y el menú no repite color entre vecinos.
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const s = load("lib/care/secciones.ts")

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contraste = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m)
  return (x + 0.05) / (y + 0.05)
}
for (const [nombre, t] of Object.entries(s.TONOS)) {
  for (const k of ["ink", "soft", "strong", "line"]) assert.match(t[k], /^#[0-9a-f]{6}$/, `${nombre}.${k}`)
  assert(contraste(t.ink, t.soft) >= 4.5, `${nombre}: texto sobre su fondo suave ${contraste(t.ink, t.soft).toFixed(2)}`)
  assert(contraste(t.ink, "#ffffff") >= 4.5, `${nombre}: texto sobre blanco`)
  assert(contraste(t.strong, "#ffffff") >= 3, `${nombre}: color fuerte visible sobre blanco ${contraste(t.strong, "#ffffff").toFixed(2)}`)
}
assert(Object.keys(s.TONOS).length >= 6, "Al menos seis colores")
// L9 (29/10/2026, ADR-033): los colores salen de la paleta «Bandada al amanecer» (docs/ux/rework/mockups/25).
assert.deepEqual(Object.keys(s.TONOS).sort(), ["azul", "ciruela", "cobalto", "indigo", "lila", "orquidea", "pervinca", "violeta"])
// C1 (ADR-037): «azul» es el primer azul de la familia (minuta del 29/10), para «Tu día de hoy».
assert.deepEqual({ ...s.TONOS.azul }, { ...load("lib/care/personas.ts").TONOS_FAMILIA[0] })
assert.deepEqual({ ...s.SECCIONES }, { inicio: "violeta", hoy: "azul", diario: "lila", gastos: "indigo", bienestar: "orquidea", paravos: "ciruela", red: "pervinca", perfil: "cobalto", agregar: "violeta", medicacion: "cobalto", turnos: "pervinca", tramites: "lila", habitos: "indigo", integrantes: "violeta" })

// Cada página tiene su sección.
const casos = {
  "/cuidado": "inicio", "/cuidado/diario": "diario", "/cuidado/gastos": "gastos", "/cuidado/turnos": "turnos", "/cuidado/bienestar": "bienestar",
  "/cuidado/bienestar/perfil": "bienestar", "/cuidado/bienestar/sobrecarga/historial": "bienestar", "/cuidado/para-vos": "paravos", "/cuidado/red": "red",
  "/cuidado/perfil": "perfil", "/cuidado/bienvenida": "perfil", "/cuidado/agregar": "agregar", "/cuidado/avisos": "habitos", "/cuidado/hoy": "hoy",
}
const id = "11111111-1111-4111-8111-111111111111"
Object.assign(casos, {
  [`/cuidado/${id}`]: "inicio", [`/cuidado/${id}/diario`]: "diario", [`/cuidado/${id}/diario/resumen`]: "diario", [`/cuidado/${id}/gastos`]: "gastos",
  [`/cuidado/${id}/medicacion`]: "medicacion", [`/cuidado/${id}/indicaciones`]: "medicacion", [`/cuidado/${id}/turnos`]: "turnos", [`/cuidado/${id}/tramites`]: "tramites",
  [`/cuidado/${id}/habitos`]: "habitos", [`/cuidado/${id}/avisos`]: "habitos", [`/cuidado/${id}/integrantes`]: "integrantes",
})
for (const [path, seccion] of Object.entries(casos)) assert.equal(s.seccionDe(path), seccion, path)
for (const seccion of new Set(Object.values(casos))) assert(s.TONOS[s.SECCIONES[seccion]], `${seccion} tiene un color`)

// El menú principal y «Más» no repiten color entre destinos vecinos; las páginas principales son todas distintas.
const menu = ["inicio", "hoy", "diario", "gastos", "bienestar", "paravos", "red", "perfil"]
assert.equal(new Set(menu.map((m) => s.SECCIONES[m])).size, menu.length, "Cada destino del menú con su color")
assert.equal(s.tonoDe("/cuidado/gastos"), s.SECCIONES.gastos)
console.log("check-care-secciones: colores por sección aprobados")

// Las variables CSS (app/globals.css) repiten los mismos valores.
const css = (await import("node:fs")).readFileSync("app/globals.css", "utf8")
for (const [nombre, t] of Object.entries(s.TONOS)) {
  const regla = css.match(new RegExp(`\\[data-tono="${nombre}"\\] \\{([^}]*)\\}`))?.[1] ?? ""
  assert(regla.includes(`--sec-ink: ${t.ink};`) && regla.includes(`--sec-soft: ${t.soft};`) && regla.includes(`--sec: ${t.strong};`) && regla.includes(`--sec-line: ${t.line};`), `CSS de ${nombre} desincronizado`)
}
console.log("check-care-secciones: CSS sincronizado")
