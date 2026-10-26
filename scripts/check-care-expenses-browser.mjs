// CU-10 en navegador: gastos compartidos con varias personas y resumen del período elegido.
// Build local 127.0.0.1:3125 y Supabase local; fixtures ficticias nuevas (scripts/lib/care-feedback-local.mjs).
// Uso: node scripts/check-care-expenses-browser.mjs [--out=docs/cuidador/evidence/cu-10/gastos]
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { createFixtures } from "./lib/care-feedback-local.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(/^http:\/\/127\.0\.0\.1:312[56]$/.test(base), "Solo el servidor local de cuidado")
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-10/gastos"
fs.mkdirSync(out, { recursive: true })
const FORBIDDEN = /adherencia|racha de|d[ií]as seguidos|(?<!sin )puntaje|\bscore\b|\/ ?100\b|\d+ ?%|🔴|🟡|🟢/i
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
const day = (offset) => new Date(Date.now() + offset * 86400000).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" })
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block" })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  await context.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copiado = t; return Promise.resolve() } } })
    window.open = (u) => { window.__abierto = String(u); return null }
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts.camila.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts.camila.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  // Dos gastos recientes y uno de hace cuatro meses, por la API de ítems del círculo.
  for (const [fecha, monto, categoria, descripcion] of [[day(-1), 800, "traslados", "Remis"], [day(0), 25000, "cuidado", "Pañales"], [day(-125), 1000, "estudios", "Análisis viejo"]]) {
    const r = await page.request.post(`${base}/api/care/circles/${C}/items`, { data: { id: randomUUID(), kind: "gasto", expectedVersion: 0, delete: false, data: { categoria, monto, frecuencia: "unico", descripcion, telefono: "", nota: "", fecha } } })
    assert.equal(r.status(), 200, await r.text())
  }
  await page.goto(`${base}/cuidado/${C}/gastos`)
  await page.getByRole("heading", { level: 1, name: "Gastos" }).waitFor()
  await page.locator("#gastos-card-movs").waitFor()

  // 1. El resumen respeta el período elegido y lo dice.
  await page.getByText(/El resumen incluye: últimos 3 meses \(desde el /).waitFor()
  await page.getByRole("button", { name: "Copiar resumen para pegar en cualquier lado" }).click()
  let copiado = await page.evaluate(() => window.__copiado)
  assert.match(copiado, /Últimos 3 meses \(desde el /); assert.match(copiado, /Total: \$25\.800/); assert.doesNotMatch(copiado, /Análisis viejo/)
  await page.getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Todo" }).click()
  await page.getByText("El resumen incluye: todos los gastos cargados").waitFor()
  await page.getByRole("button", { name: "Copiar resumen para pegar en cualquier lado" }).click()
  copiado = await page.evaluate(() => window.__copiado)
  assert.match(copiado, /Todos los gastos cargados/); assert.match(copiado, /Total: \$26\.800/); assert.match(copiado, /Análisis viejo/)
  ok("El resumen que se comparte es el del período elegido, lo nombra y su total coincide")

  // 2. Varias personas: una elegida del círculo con teléfono y otra escrita sin teléfono.
  const comp = page.getByRole("region", { name: "¿Con quién compartís los gastos?" })
  await comp.getByText(/ya ven estos gastos en la app/).waitFor()
  assert.equal(await comp.getByRole("link", { name: "Sumar a un familiar" }).getAttribute("href"), `/cuidado/${C}/integrantes`)
  // El directorio del círculo se pide una vez al abrir el formulario, no con cada tecla.
  let directorio = 0
  page.on("request", (r) => r.url().includes(`/api/care/circles/${C}/coordination`) && directorio++)
  await comp.getByRole("button", { name: "Agregar una persona" }).click()
  const form = page.getByRole("form", { name: "Agregar una persona" })
  await form.getByLabel("Nombre", { exact: true }).pressSequentially("Prueba de tipeo", { delay: 20 })
  await form.getByLabel("Nombre", { exact: true }).fill("")
  assert(directorio <= 1, `El directorio se pidió ${directorio} veces al tipear`)
  await form.getByRole("group", { name: "Elegir a alguien del círculo" }).getByRole("button", { name: "Alex Prueba" }).click()
  assert.equal(await form.getByLabel("Nombre", { exact: true }).inputValue(), "Alex Prueba")
  await form.getByLabel("WhatsApp (opcional)").fill("11 4567-8900")
  await shots(page, "gastos-agregar-persona")
  await form.getByRole("button", { name: "Guardar", exact: true }).click()
  await comp.getByRole("list", { name: "Personas con quienes compartís los gastos" }).getByText("Alex Prueba", { exact: true }).waitFor()
  await comp.getByRole("button", { name: "Agregar otra persona" }).click()
  await page.getByRole("form", { name: "Agregar una persona" }).getByLabel("Nombre", { exact: true }).fill("Tía Marta")
  await page.getByRole("form", { name: "Agregar una persona" }).getByRole("group", { name: "¿Con qué frecuencia querés compartirlo?" }).getByRole("button", { name: "Semanal" }).click()
  await page.getByRole("form", { name: "Agregar una persona" }).getByRole("button", { name: "Guardar", exact: true }).click()
  const lista = comp.getByRole("list", { name: "Personas con quienes compartís los gastos" })
  await lista.getByText("Tía Marta", { exact: true }).waitFor()
  await lista.getByText("Sin teléfono: elegís el chat al enviar · cada semana").waitFor()
  ok("Se pueden sumar varias personas; el atajo del círculo completa el nombre y el teléfono es opcional")

  // 3. Cada persona tiene su envío por WhatsApp con el texto del período.
  await lista.getByRole("button", { name: "Enviar resumen a Alex Prueba" }).click()
  let abierto = await page.evaluate(() => window.__abierto)
  assert(abierto.startsWith("https://wa.me/1145678900?text=") && decodeURIComponent(abierto).includes("Todos los gastos cargados"), abierto)
  await lista.getByRole("button", { name: "Enviar resumen a Tía Marta" }).click()
  abierto = await page.evaluate(() => window.__abierto)
  assert(abierto.startsWith("https://wa.me/?text=") && decodeURIComponent(abierto).includes("Resumen de gastos"), abierto)
  ok("«Enviar resumen» abre WhatsApp para cada persona con el texto listo; sin teléfono elige el chat")

  // 4. Editar y quitar con confirmación; persiste al recargar.
  await lista.getByRole("button", { name: "Editar a Tía Marta" }).click()
  await page.getByRole("form", { name: "Editar a Tía Marta" }).getByLabel("Nombre", { exact: true }).fill("Tía Marta G.")
  await page.getByRole("form", { name: "Editar a Tía Marta" }).getByRole("button", { name: "Guardar", exact: true }).click()
  await lista.getByText("Tía Marta G.", { exact: true }).waitFor()
  await lista.getByRole("button", { name: "Quitar a Alex Prueba" }).click()
  await lista.getByRole("group", { name: "Quitar a Alex Prueba" }).getByRole("button", { name: "Sí, quitar" }).click()
  await page.getByRole("status").filter({ hasText: "Contacto quitado" }).waitFor()
  await page.reload()
  await comp.getByRole("list", { name: "Personas con quienes compartís los gastos" }).getByText("Tía Marta G.", { exact: true }).waitFor()
  assert.equal(await comp.getByText("Alex Prueba", { exact: true }).count(), 0)
  assert.doesNotMatch(await page.locator("main").innerText(), FORBIDDEN, "C-08 en Gastos")
  await shots(page, "gastos-compartir-lista")
  ok("Editar y quitar (con confirmación) quedan guardados en la cuenta; Gastos sigue sin puntajes ni semáforos")

  assert.deepEqual(errors, [], errors.join(" | "))
  await context.close()
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-expenses-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser?.close()
}
