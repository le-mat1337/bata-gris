// Marca nueva e instalación (CU-13, ADR-035) en el navegador, contra el build de producción local:
// médico en 127.0.0.1:3121 (scripts/visual-test-server.mjs) y cuidado en 127.0.0.1:3125
// (scripts/serve-care-local.mjs start). Cuidado con las cuentas ficticias de fidelidad-ui; el médico se crea y se
// borra acá. Sin proveedores externos. Uso: npm run test:marca:browser [-- --out=<dir>]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const MEDICO = process.env.MEDICO_BASE || "http://127.0.0.1:3121"
const CUIDADO = process.env.CARE_BASE || "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || null
if (out) fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const LOGO = "/brand/icon-192.png", MASCOTA = "/care/brand/mascota.png"
const checks = [], errors = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const states = {}
let browser, passed = false

async function open(width, { account, userAgent, init } = {}) {
  const context = await browser.newContext({
    viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires",
    serviceWorkers: "block", ...(userAgent ? { userAgent } : {}), ...(account ? { storageState: states[account] } : {}),
  })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  if (init) await context.addInitScript(init)
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function loginCuidado(account) {
  const { context, page } = await open(390)
  await page.goto(`${CUIDADO}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts[account].email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts[account].password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  states[account] = await context.storageState()
  await context.close()
}
const loaded = (locator) => locator.evaluate((img) => img.complete && img.naturalWidth > 0)
const shot = (page, name) => (out ? page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png` }) : null)
const settle = (page) => page.waitForFunction(() => !/Cargando tu espacio…|Comprobando tu acceso/.test(document.body.innerText), null, { timeout: 30000 })
const menu = (page) => page.getByRole("complementary", { name: "Menú del portal" })

try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })

  // 1. El ingreso médico muestra el logo en lugar del estetoscopio.
  {
    const { context, page } = await open(1440)
    await page.goto(`${MEDICO}/login`, { waitUntil: "networkidle" })
    const logo = page.locator(`img[src="${LOGO}"]`).first()
    assert(await loaded(logo), "el logo no carga en el ingreso médico")
    assert.equal(await page.locator("svg.lucide-stethoscope").count(), 0, "sigue el estetoscopio")
    await shot(page, "ingreso-medico")
    await context.close()
    ok("El ingreso médico muestra el logo, sin el estetoscopio")
  }

  // 2. El cuidado: logo en el menú lateral y en la cabecera del celular; la mascota sigue en /login/cuidado.
  await loginCuidado("camila")
  {
    const { context, page } = await open(1440, { account: "camila" })
    await page.goto(`${CUIDADO}/cuidado`)
    await settle(page)
    const aside = menu(page)
    assert(await loaded(aside.locator(`img[src="${LOGO}"]`).first()), "el menú lateral no muestra el logo")
    assert.match(await aside.innerText(), /Bata Gris/)
    assert.equal(await aside.locator(`img[src="${MASCOTA}"]`).count(), 0, "el menú lateral sigue con la mascota")
    await shot(page, "menu-cuidado")
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(300)
    const cabecera = page.locator("header").filter({ has: page.locator(`img[src="${LOGO}"]`) }).first()
    assert(await cabecera.isVisible(), "la cabecera del celular no muestra el logo")
    assert(await loaded(cabecera.locator(`img[src="${LOGO}"]`).first()))
    await shot(page, "cabecera-cuidado")
    await context.close()
    ok("El cuidado lleva el logo en el menú lateral y en la cabecera del celular")
  }
  {
    const { context, page } = await open(390)
    await page.goto(`${CUIDADO}/login/cuidado`, { waitUntil: "networkidle" })
    assert(await loaded(page.locator(`img[src="${MASCOTA}"]`).first()), "la mascota no está en /login/cuidado")
    await context.close()
    ok("La mascota sigue en la portada del cuidado")
  }

  assert.deepEqual(errors, [], `errores de página: ${errors.join(" | ")}`)
  passed = true
} finally {
  await browser?.close()
  console.log(passed ? `\nPASS: ${checks.length} comprobaciones` : "\nFAIL")
}
