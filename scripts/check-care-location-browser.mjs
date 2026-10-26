// CU-10 en navegador (audio de la CEO del 20/10): Red, Para vos, actividades y SOS según el país y la
// ciudad del perfil. Build local 127.0.0.1:3125 y Supabase local; fixtures ficticias nuevas.
// Uso: node scripts/check-care-location-browser.mjs [--out=docs/cuidador/evidence/cu-10/ubicacion]
import fs from "node:fs"
import assert from "node:assert/strict"
import { createFixtures } from "./lib/care-feedback-local.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(/^http:\/\/127\.0\.0\.1:312[56]$/.test(base), "Solo el servidor local de cuidado")
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-10/ubicacion"
fs.mkdirSync(out, { recursive: true })
const FORBIDDEN = /adherencia|racha de|d[ií]as seguidos|(?<!sin )puntaje|\bscore\b|\/ ?100\b|\d+ ?%|🔴|🟡|🟢/i
const f = await createFixtures()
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
async function lugar(page, pais, ciudad) {
  await page.goto(`${base}/cuidado/perfil`)
  await page.waitForFunction(() => document.querySelector("#r-nombre")?.value?.length > 1)
  await page.getByRole("button", { name: "Continuar" }).and(page.locator(":enabled")).waitFor()
  await page.getByLabel("País de residencia").selectOption(pais)
  await page.getByLabel("Ciudad", { exact: true }).fill(ciudad)
  await page.getByRole("button", { name: "Continuar" }).click()
  await page.getByRole("button", { name: "Guardar", exact: true }).click()
  await page.waitForURL((u) => u.pathname === "/cuidado")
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

  // 0. Sin lugar: todo el contenido de ejemplo (como antes de CU-10) y el aviso para completarlo.
  await page.goto(`${base}/cuidado/red`)
  await page.getByText("Completá tu país y tu ciudad para ver lo que está cerca tuyo.").waitFor()
  await page.getByRole("heading", { name: "Encuentros", exact: true }).waitFor()
  await page.getByRole("list", { name: "Encuentros de ejemplo" }).getByText("Círculo de cuidadoras — Palermo").waitFor()
  await page.getByRole("list", { name: "Encuentros de ejemplo" }).getByText("Grupo de apoyo para cuidadores — Coyoacán").waitFor()
  ok("Sin país ni ciudad, la Red muestra todo el ejemplo y pide completar el lugar para filtrarlo")

  // 1. Buenos Aires (escrito «CABA»).
  await lugar(page, "Argentina", "CABA")
  await page.goto(`${base}/cuidado/red`)
  await page.getByText(/Mostrando lo de cerca de/).waitFor()
  await page.getByRole("heading", { name: "Encuentros cerca · CABA" }).waitFor()
  const enc = page.getByRole("list", { name: "Encuentros de ejemplo" })
  await enc.getByText("Círculo de cuidadoras — Palermo").waitFor()
  await enc.getByText("Grupo de escucha · online").waitFor()
  assert.equal(await enc.getByText(/Coyoacán|Nueva Córdoba/).count(), 0, "Ni otra ciudad ni otro país")
  await page.getByText("Marcela · Buenos Aires").waitFor()
  assert.equal(await page.getByText("Lupita · Ciudad de México").count(), 0)
  assert.doesNotMatch(await page.locator("main").innerText(), FORBIDDEN)
  await shots(page, "red-buenos-aires")
  await page.goto(`${base}/cuidado/para-vos`)
  const rec = page.getByRole("region", { name: "Recursos de apoyo en Argentina" })
  await rec.getByRole("link", { name: "Llamar al 911" }).waitFor()
  assert.equal(await rec.getByRole("link", { name: "135", exact: true }).getAttribute("href"), "tel:135")
  assert.equal(await rec.getByText("0800-999-0091").count(), 0, "La línea sin confirmar no se muestra")
  const ev = page.getByRole("list", { name: "Eventos de ejemplo" })
  await ev.getByText("Grupo de cuidadores · Palermo").waitFor()
  await ev.getByText("Taller de escritura terapéutica").waitFor()
  assert.equal(await ev.getByText(/Coyoacán|La Sabana/).count(), 0)
  await shots(page, "para-vos-buenos-aires")
  await page.goto(`${base}/cuidado/bienestar`)
  await page.getByRole("button", { name: "Necesito hablar con alguien ahora" }).click()
  const sos = page.getByRole("alertdialog", { name: "Hablar con alguien ahora" })
  await sos.getByText(/llamá ya al 911 \(emergencias en Argentina\)/).waitFor()
  await sos.getByText(/Centro de Asistencia al Suicida: 135/).waitFor()
  await sos.getByRole("button", { name: "Entendido" }).click()
  ok("En Buenos Aires: encuentros y publicaciones de Argentina (CABA = Buenos Aires), recursos de Argentina y SOS con 911 y 135")

  // 2. Ciudad de México.
  await lugar(page, "México", "Ciudad de México")
  await page.goto(`${base}/cuidado/red`)
  await page.getByRole("list", { name: "Encuentros de ejemplo" }).getByText("Grupo de apoyo para cuidadores — Coyoacán").waitFor()
  assert.equal(await page.getByRole("list", { name: "Encuentros de ejemplo" }).getByText(/Palermo/).count(), 0)
  await page.getByText("Lupita · Ciudad de México").waitFor()
  assert.equal(await page.getByText("Marcela · Buenos Aires").count(), 0)
  await page.goto(`${base}/cuidado/para-vos`)
  await page.getByRole("region", { name: "Recursos de apoyo en México" }).getByRole("link", { name: "800 911 2000" }).waitFor()
  await page.getByRole("list", { name: "Eventos de ejemplo" }).getByText("Grupo de apoyo · Coyoacán").waitFor()
  await shots(page, "para-vos-mexico")
  ok("En Ciudad de México: Coyoacán, publicaciones de México y Línea de la Vida; nada de Buenos Aires")

  // 3. Un país sin datos cargados: texto general, sin inventar teléfonos.
  await lugar(page, "Bolivia", "La Paz")
  await page.goto(`${base}/cuidado/para-vos`)
  await page.getByText("Todavía no tenemos líneas de ayuda cargadas para tu país.").waitFor()
  await page.goto(`${base}/cuidado/red`)
  await page.getByText("Todavía no hay publicaciones de ejemplo de Bolivia.").waitFor()
  await page.getByText(/Todavía no hay encuentros presenciales de ejemplo en La Paz, Bolivia/).waitFor()
  await page.getByRole("list", { name: "Encuentros de ejemplo" }).getByText("Grupo de escucha · online").waitFor()
  ok("En un país sin contenido: lo online, avisos honestos y ningún teléfono inventado")

  assert.deepEqual(errors, [], errors.join(" | "))
  await context.close()
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-location-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser?.close()
}
