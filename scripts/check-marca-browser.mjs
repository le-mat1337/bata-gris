// Marca nueva e instalación (CU-13, ADR-035) en el navegador, contra el build de producción local:
// médico en 127.0.0.1:3121 (scripts/visual-test-server.mjs) y cuidado en 127.0.0.1:3125
// (scripts/serve-care-local.mjs start). Cuidado con las cuentas ficticias de fidelidad-ui; el médico se crea y se
// borra acá. Sin proveedores externos. Uso: npm run test:marca:browser [-- --out=<dir>]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { randomUUID, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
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
async function loginCuidado(account, reintento = false) {
  const { context, page } = await open(390)
  await page.goto(`${CUIDADO}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts[account].email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts[account].password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  try {
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  } catch (e) {
    const texto = await page.locator("body").innerText()
    console.error("DIAG ingreso cuidado:", page.url(), JSON.stringify(texto.slice(0, 400)))
    // Falla previa a CU-13: el primer ingreso tras arrancar el servidor local a veces termina en «No se pudo comprobar
    // la cuenta» (accountDestinations, lib/care/destination.ts). Se reintenta una sola vez y queda en el log.
    if (reintento || !/server error/i.test(texto)) throw e
    await context.close()
    return loginCuidado(account, true)
  }
  states[account] = await context.storageState()
  await context.close()
}
const loaded = (locator) => locator.evaluate((img) => img.complete && img.naturalWidth > 0)
const shot = (page, name) => (out ? page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png` }) : null)
const settle = (page) => page.waitForFunction(() => !/Cargando tu espacio…|Comprobando tu acceso/.test(document.body.innerText), null, { timeout: 30000 })
const menu = (page) => page.getByRole("complementary", { name: "Menú del portal" })
const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
let medica = null, hospital = null
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36"
// iPad que se presenta como Mac: plataforma MacIntel con pantalla táctil.
const IPAD_COMO_MAC = () => { Object.defineProperty(Navigator.prototype, "platform", { get: () => "MacIntel" }); Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 }) }
// Abierta como app: la consulta de display-mode standalone responde que sí.
const COMO_APP = () => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (q.includes("display-mode: standalone") ? { ...mm(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q)) }
// El navegador ofrece instalar: evento sintético con un prompt() que deja constancia.
const fire = (page) => page.evaluate(() => {
  const e = new Event("beforeinstallprompt")
  e.prompt = async () => { window.__prompted = true }
  e.userChoice = Promise.resolve({ outcome: "accepted", platform: "web" })
  window.dispatchEvent(e)
})
async function axe(page, label, context = "body") {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const violations = await page.evaluate(async (sel) => (await window.axe.run(document.querySelector(sel), { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map((v) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })), context)
  assert.deepEqual(violations, [], `${label}: ${JSON.stringify(violations)}`)
}
const storageEmpty = async (page) => assert.deepEqual(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]), [], "quedó algo en el almacenamiento del navegador (C-12)")
async function crearMedica() {
  hospital = randomUUID()
  assert.ifError((await admin.from("hospitals").insert({ id: hospital, name: "Centro Ficticio Marca" })).error)
  const email = `marca-medica-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(20).toString("hex"), name = "Marta Marca"
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error)
  medica = { id: created.data.user.id, email, password, name }
  assert.ifError((await admin.from("staff_profiles").insert({ user_id: medica.id, hospital_id: hospital, role: "doctor", name, email })).error)
  assert.ifError((await admin.from("doctors").insert({ id: medica.id, email, name, license_number: "MN 99999" })).error)
}
async function loginMedica(page) {
  await page.goto(`${MEDICO}/login`, { waitUntil: "networkidle" })
  await page.getByLabel("Email", { exact: true }).fill(medica.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(medica.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 })
  await page.waitForLoadState("networkidle")
}
const cuentaMedica = (page) => page.getByRole("button", { name: `${medica.name}, Mi cuenta` })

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

  // 3. Instalar desde el lado médico.
  await crearMedica()
  {
    const { context, page } = await open(1440)
    await loginMedica(page)
    assert.equal(await page.locator('link[rel="manifest"]').getAttribute("href"), "/medico.webmanifest")
    await cuentaMedica(page).click()
    await page.getByRole("menu").waitFor()
    assert.equal(await page.getByRole("menuitem", { name: "Instalar BataGris" }).count(), 0, "sin vía de instalación no debe aparecer «Instalar»")
    await page.keyboard.press("Escape")
    await page.getByRole("menu").waitFor({ state: "detached" })
    ok("Lado médico con su manifest; sin vía de instalación no aparece «Instalar»")
    await page.goto(`${MEDICO}/profile`)
    assert.equal(await page.locator('link[rel="manifest"]').getAttribute("href"), "/medico.webmanifest", "«Mi perfil» del médico sin manifest")
    assert.equal(await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute("content"), "BataGris")
    await page.goto(`${MEDICO}/inicio`)
    await page.waitForLoadState("networkidle")
    ok("«Mi perfil» del médico también tiene el manifest y se puede instalar desde ahí")
    await fire(page)
    await cuentaMedica(page).click()
    await page.getByRole("menu").waitFor()
    await page.getByRole("menuitem", { name: "Instalar BataGris" }).click()
    await page.waitForFunction(() => window.__prompted === true)
    await cuentaMedica(page).click()
    assert.equal(await page.getByRole("menuitem", { name: "Instalar BataGris" }).count(), 0, "el evento se usa una sola vez")
    await page.keyboard.press("Escape")
    await context.close()
    ok("Con el evento del navegador, «Instalar BataGris» abre el diálogo nativo una sola vez")
  }
  {
    const { context, page } = await open(390, { userAgent: ANDROID })
    await loginMedica(page)
    await fire(page)
    await page.getByRole("navigation", { name: "Principal móvil" }).getByRole("button", { name: "Más" }).click()
    const instalar = page.getByRole("dialog").getByRole("button", { name: "Instalar BataGris" })
    await instalar.waitFor()
    assert((await instalar.boundingBox()).height >= 44, "objetivo menor a 44 px")
    await shot(page, "instalar-medico-mas")
    await instalar.click()
    await page.waitForFunction(() => window.__prompted === true)
    await context.close()
    ok("En el celular, «Instalar BataGris» está en la hoja «Más» con objetivo de 44 px")
  }
  // Pasos de Safari en el médico: iPad como Mac desde «Mi cuenta» e iPhone desde «Más»; sin promesa de avisos
  // (el lado médico no tiene notificaciones) y con el foco de vuelta en quien abrió el menú.
  for (const [label, width, userAgent, init] of [["iPad como Mac", 1440, MAC, IPAD_COMO_MAC], ["iPhone", 390, IPHONE, null]]) {
    const { context, page } = await open(width, { userAgent, init })
    await loginMedica(page)
    const abridor = width >= 1024 ? cuentaMedica(page) : page.getByRole("navigation", { name: "Principal móvil" }).getByRole("button", { name: "Más" })
    await abridor.click()
    if (width >= 1024) {
      await page.getByRole("menu").waitFor()
      await page.getByRole("menuitem", { name: "Instalar BataGris" }).click()
    } else await page.getByRole("dialog").getByRole("button", { name: "Instalar BataGris" }).click()
    const dialogo = page.getByRole("dialog", { name: "Instalar BataGris en tu iPhone o iPad" })
    await dialogo.waitFor()
    const texto = await dialogo.innerText()
    assert.match(texto, /Agregar a inicio/)
    assert.doesNotMatch(texto, /avisos/, `${label}: el médico no tiene avisos`)
    await axe(page, `pasos de instalación del médico (${label})`, '[role="dialog"]')
    await page.keyboard.press("Escape")
    await dialogo.waitFor({ state: "detached" })
    assert(await abridor.evaluate((el) => el === document.activeElement), `${label}: el foco no volvió a quien abrió el menú`)
    await context.close()
    ok(`Médico en ${label}: pasos de Safari sin promesa de avisos, con el foco de vuelta en el menú`)
  }
  {
    const { context, page } = await open(1440, { init: COMO_APP })
    await loginMedica(page)
    await fire(page)
    await cuentaMedica(page).click()
    assert.equal(await page.getByRole("menuitem", { name: "Instalar BataGris" }).count(), 0, "abierta como app no debe ofrecer instalar")
    await context.close()
    ok("Abierta como app, el lado médico no ofrece instalar")
  }

  // 4. Instalar desde el cuidado.
  {
    const { context, page } = await open(1440, { account: "camila" })
    await page.goto(`${CUIDADO}/cuidado/perfil`)
    await settle(page)
    await page.getByRole("heading", { name: "Mi perfil" }).waitFor()
    assert.equal(await page.getByRole("heading", { name: "Llevala en tu celular" }).count(), 0, "sin vía de instalación no debe aparecer la tarjeta")
    await page.goto(`${CUIDADO}/cuidado`)
    await settle(page)
    assert.equal(await page.getByRole("button", { name: "Instalar Bata Gris" }).count(), 0)
    await fire(page)
    const instalar = page.getByRole("button", { name: "Instalar Bata Gris" })
    await instalar.waitFor()
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")))
    await instalar.waitFor({ state: "detached" })
    await storageEmpty(page)
    await context.close()
    ok("Cuidado: sin vía no hay tarjeta; con el evento aparece en el inicio y desaparece al instalarse, sin recargar")
  }
  for (const [label, userAgent, init] of [["iPhone", IPHONE, null], ["iPad como Mac", MAC, IPAD_COMO_MAC]]) {
    const { context, page } = await open(390, { account: "camila", userAgent, init })
    await page.goto(`${CUIDADO}/cuidado/perfil`)
    await settle(page)
    await page.getByRole("heading", { name: "Llevala en tu celular" }).waitFor()
    const instalar = page.getByRole("button", { name: "Instalar Bata Gris" })
    await instalar.click()
    const dialogo = page.getByRole("dialog", { name: "Instalar Bata Gris en tu iPhone o iPad" })
    await dialogo.waitFor()
    const texto = await dialogo.innerText()
    assert.match(texto, /Compartir/); assert.match(texto, /Agregar a inicio/); assert.match(texto, /avisos/)
    // El texto del título no queda debajo del botón de cerrar (se miden los renglones, no la caja con su relleno).
    const pisa = await dialogo.evaluate((d) => {
      const h = d.querySelector("h2"), x = [...d.querySelectorAll("button")].find((b) => b.textContent.trim() === "Cerrar").getBoundingClientRect()
      const r = document.createRange(); r.selectNodeContents(h)
      return [...r.getClientRects()].some((t) => t.left < x.right && x.left < t.right && t.top < x.bottom && x.top < t.bottom)
    })
    assert(!pisa, "el botón de cerrar tapa el título del diálogo")
    await axe(page, `pasos de instalación (${label})`, '[role="dialog"]')
    if (label === "iPhone") await shot(page, "instalar-cuidado-iphone")
    await page.keyboard.press("Escape")
    await dialogo.waitFor({ state: "detached" })
    assert(await instalar.evaluate((el) => el === document.activeElement), "el foco no volvió a «Instalar Bata Gris»")
    if (label === "iPhone") {
      await page.setViewportSize({ width: 320, height: 700 }); await page.waitForTimeout(300)
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "«Mi perfil» desborda a 320 px")
      await page.goto(`${CUIDADO}/cuidado`)
      await settle(page)
      assert.equal(await page.getByRole("button", { name: "Instalar Bata Gris" }).count(), 0, "en el inicio la tarjeta va solo con el evento nativo")
    }
    await storageEmpty(page)
    await context.close()
    ok(`${label}: «Mi perfil» ofrece los pasos de Safari, accesibles, con el foco de vuelta en el botón`)
  }
  {
    const { context, page } = await open(390, { account: "camila", userAgent: IPHONE, init: COMO_APP })
    await page.goto(`${CUIDADO}/cuidado/perfil`)
    await settle(page)
    await page.getByRole("heading", { name: "Mi perfil" }).waitFor()
    await fire(page)
    await page.waitForTimeout(300)
    assert.equal(await page.getByRole("heading", { name: "Llevala en tu celular" }).count(), 0, "abierta como app no debe ofrecer instalar")
    await context.close()
    ok("Abierta como app, el cuidado no ofrece instalar")
  }

  assert.deepEqual(errors, [], `errores de página: ${errors.join(" | ")}`)
  passed = true
} finally {
  await browser?.close()
  if (medica) {
    for (const [table, column] of [["doctors", "id"], ["staff_profiles", "user_id"]]) {
      const r = await admin.from(table).delete().eq(column, medica.id)
      if (r.error) console.error(`Limpieza parcial (${table}):`, r.error.message)
    }
    const r = await admin.auth.admin.deleteUser(medica.id).catch((e) => ({ error: e }))
    if (r?.error) console.error("No se pudo eliminar la cuenta de prueba:", r.error.message)
  }
  if (hospital) {
    const r = await admin.from("hospitals").delete().eq("id", hospital)
    if (r.error) console.error("Limpieza parcial (hospitals):", r.error.message)
  }
  console.log(passed ? `\nPASS: ${checks.length} comprobaciones` : "\nFAIL")
}
