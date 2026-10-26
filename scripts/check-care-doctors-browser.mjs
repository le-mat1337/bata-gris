// CU-10 en navegador (audio de la CEO del 23/10): los médicos de «Turnos y médicos» se relacionan con
// el «Médico que lo indicó» de la medicación. Build local 127.0.0.1:3125 y Supabase local; fixtures nuevas.
// Uso: node scripts/check-care-doctors-browser.mjs [--out=docs/cuidador/evidence/cu-10/medicos]
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { createFixtures } from "./lib/care-feedback-local.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(/^http:\/\/127\.0\.0\.1:312[56]$/.test(base), "Solo el servidor local de cuidado")
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-10/medicos"
fs.mkdirSync(out, { recursive: true })
const f = await createFixtures()
const C = f.circle
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
let browser
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map((v) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })))
  audits.push({ page: label, width: page.viewportSize().width, violations: r })
  assert.deepEqual(r, [], `${label}: ${JSON.stringify(r)}`)
}
async function shots(page, name) {
  const start = page.viewportSize()
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 })
    await page.waitForTimeout(350)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} desborda a ${width}`)
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150)
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true })
    if (width !== 320) await axe(page, name)
  }
  await page.setViewportSize(start)
}
async function medicamento(page, nombre, medico, { escribir = false } = {}) {
  await page.goto(`${base}/cuidado/${C}/medicacion`)
  await page.getByRole("button", { name: "Agregar medicamento", exact: true }).click()
  await page.getByRole("heading", { level: 1, name: "Nuevo medicamento" }).waitFor()
  await page.getByLabel("Nombre del medicamento", { exact: true }).fill(nombre)
  await page.getByLabel("Dosis", { exact: true }).fill("1")
  await page.getByRole("group", { name: "Frecuencia" }).getByRole("button", { name: "1 vez por día", exact: true }).click()
  const picker = page.getByLabel("Médico que lo indicó", { exact: true })
  if (escribir) {
    await picker.selectOption("__otro__")
    await page.getByLabel("Nombre del médico", { exact: true }).fill(medico)
  } else await picker.selectOption(medico)
  await page.getByRole("button", { name: "Revisar", exact: true }).click()
  await page.getByRole("heading", { name: "Confirmá antes de guardar", exact: true }).waitFor()
}
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block" })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts.camila.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts.camila.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  const r = await page.request.post(`${base}/api/care/circles/${C}/items`, { data: { id: randomUUID(), kind: "medico", expectedVersion: 0, delete: false, data: { nombre: "Dra. Ana Ruiz", especialidad: "Cardiólogo/a", telefono: "11 4444-5555", mail: "", direccion: "" } } })
  assert.equal(r.status(), 200, await r.text())

  // 1. El médico de «Turnos y médicos» es una opción del medicamento; si ya está, no se ofrece duplicarlo.
  await medicamento(page, "Enalapril 10 mg", "Dra. Ana Ruiz")
  assert.equal(await page.getByText(/Guardar también a/).count(), 0, "Ya está en la lista: no se ofrece de nuevo")
  await page.getByRole("button", { name: "Confirmar y guardar", exact: true }).click()
  await page.getByRole("status").filter({ hasText: "Medicamento guardado" }).first().waitFor()
  ok("Los médicos de «Turnos y médicos» aparecen en «Médico que lo indicó» y no se duplican")

  // 2. Un médico nuevo escrito al cargar se puede sumar a «Turnos y médicos» desde la revisión.
  await medicamento(page, "Losartán 50 mg", "Dr. Pablo Sosa", { escribir: true })
  const sumar = page.getByLabel(/Guardar también a Dr\. Pablo Sosa en «Turnos y médicos»/)
  assert(await sumar.isChecked(), "Marcado por defecto y visible en la revisión")
  await shots(page, "medicamento-revision-medico-nuevo")
  await page.getByRole("button", { name: "Confirmar y guardar", exact: true }).click()
  await page.getByRole("status").filter({ hasText: "Medicamento guardado" }).first().waitFor()
  await medicamento(page, "Aspirina 100 mg", "Dr. Sin Lista", { escribir: true })
  await page.getByLabel(/Guardar también a Dr\. Sin Lista/).uncheck()
  await page.getByRole("button", { name: "Confirmar y guardar", exact: true }).click()
  await page.getByRole("status").filter({ hasText: "Medicamento guardado" }).first().waitFor()
  ok("Un médico escrito al cargar se suma a «Turnos y médicos» si la casilla queda marcada, y no si se desmarca")

  // 3. Cada médico muestra lo que indicó; los nombrados que faltan se suman con un toque.
  await page.goto(`${base}/cuidado/${C}/turnos`)
  const ana = page.getByRole("list", { name: "Lo que indicó Dra. Ana Ruiz" })
  await ana.getByRole("link", { name: /Enalapril 10 mg/ }).waitFor()
  await page.getByRole("list", { name: "Lo que indicó Dr. Pablo Sosa" }).getByRole("link", { name: /Losartán 50 mg/ }).waitFor()
  await page.getByText("Nombrados en medicación o indicaciones").waitFor()
  await shots(page, "turnos-medicos-indico")
  await page.getByRole("button", { name: "Agregar a Dr. Sin Lista" }).click()
  await page.getByRole("list", { name: "Lo que indicó Dr. Sin Lista" }).getByRole("link", { name: /Aspirina 100 mg/ }).waitFor()
  assert.equal(await page.getByText("Nombrados en medicación o indicaciones").count(), 0)
  ok("Cada médico lista lo que indicó con enlace; los nombrados en medicación se agregan a la lista con un toque")

  // 4. Desde el detalle del medicamento se llega a los datos del médico.
  await ana.getByRole("link", { name: /Enalapril 10 mg/ }).click()
  await page.waitForURL((u) => u.pathname.endsWith("/medicacion") && u.searchParams.has("ver"))
  await page.getByRole("link", { name: "Ver sus datos" }).click()
  await page.waitForURL((u) => u.pathname.endsWith("/turnos") && u.hash === "#medicos")
  await page.getByRole("heading", { name: /Médicos de Alex/ }).waitFor()
  ok("El detalle del medicamento enlaza a los datos del médico en «Turnos y médicos»")

  assert.deepEqual(errors, [], errors.join(" | "))
  await context.close()
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-doctors-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser?.close()
}
