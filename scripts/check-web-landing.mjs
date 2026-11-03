// Landing de labatagris.com (fase B, ADR-036) contra el build de producción local: médico en 127.0.0.1:3121
// (scripts/visual-test-server.mjs, con MAIL_OUTBOX_DIR) y cuidado en 127.0.0.1:3125. Crea y borra sus cuentas;
// la de cuidado es la de fidelidad-ui. Sin proveedores externos. Uso: npm run test:web:browser [-- --out=<dir>]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { randomUUID, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const BASE = process.env.WEB_BASE || "http://127.0.0.1:3121"
const CUIDADO = process.env.CARE_BASE || "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || null
if (out) fs.mkdirSync(out, { recursive: true })
const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const checks = [], errors = [], users = [], hospitals = [], external = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
let browser, passed = false

async function hospital(active = true) {
  const id = randomUUID()
  assert.ifError((await admin.from("hospitals").insert({ id, name: `Centro Web ${id.slice(0, 4)}`, active })).error)
  hospitals.push(id)
  return id
}
async function cuenta(key, { hospitalId, role, license, isAdmin } = {}) {
  const email = `web-${key}-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(20).toString("hex"), name = `Prueba ${key}`
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error)
  const u = { id: created.data.user.id, email, password, name }
  users.push(u)
  if (role) assert.ifError((await admin.from("staff_profiles").insert({ user_id: u.id, hospital_id: hospitalId, role, name, email })).error)
  if (license) assert.ifError((await admin.from("doctors").insert({ id: u.id, email, name, license_number: license })).error)
  if (isAdmin) assert.ifError((await admin.from("admin_users").insert({ user_id: u.id, email })).error)
  return u
}
async function open(width = 1440, extra = {}) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block", ...extra })
  await context.route("**/*", (r) => {
    const url = new URL(r.request().url())
    if (["127.0.0.1", "localhost"].includes(url.hostname)) return r.continue()
    external.push(url.origin)
    return r.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function ingresar(page, u, base = BASE) {
  await page.goto(`${base}/login`, { waitUntil: "networkidle" })
  await page.getByLabel("Email", { exact: true }).fill(u.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(u.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((x) => !x.pathname.startsWith("/login"), { timeout: 60000 })
}
async function ingresarCuidado(page, account, reintento = false) {
  await page.goto(`${CUIDADO}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts[account].email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts[account].password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  try {
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  } catch (e) {
    // Falla previa conocida: el primer ingreso tras arrancar el servidor a veces da «No se pudo comprobar la cuenta».
    if (reintento || !/server error/i.test(await page.locator("body").innerText())) throw e
    return ingresarCuidado(page, account, true)
  }
}
const path = (page) => new URL(page.url()).pathname
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const shot = (page, name) => (out ? page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png`, fullPage: true }) : null)
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map((x) => ({ id: x.id, targets: x.nodes.slice(0, 3).map((n) => n.target.join(" ")) })))
  assert.deepEqual(v, [], `${label}: ${JSON.stringify(v)}`)
}
const TITULOS = ["Cuidamos a quienes cuidan", "Escuchamos antes de construir", "Estuve de los dos lados", "Unimos las dos puntas del cuidado", "Tenemos tu plan", "Te acompañamos", "También cuidamos a tu equipo", "Diseñada para cuidar también tus datos", "Conocé La Bata Gris"]

try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  const activo = await hospital(true), inactivo = await hospital(false)
  const medica = await cuenta("medica", { hospitalId: activo, role: "doctor", license: "MN 12345" })
  const sinPanel = await cuenta("sinpanel", { hospitalId: inactivo, role: "doctor", license: "MN 54321" })
  const administra = await cuenta("admin", { isAdmin: true })

  // 1. Rutas y redirecciones.
  {
    const { context } = await open()
    const raiz = await context.request.get(`${BASE}/`, { maxRedirects: 0 })
    assert.equal(raiz.status(), 200, "/ sin sesión debe ser pública")
    const inicio = await context.request.get(`${BASE}/inicio`, { maxRedirects: 0 })
    assert.equal(inicio.status(), 307, "/inicio sin sesión debe pedir ingreso")
    assert.equal(new URL(inicio.headers().location, BASE).pathname, "/login")
    await context.close()
    ok("/ es pública y /inicio pide ingreso")
  }
  {
    const { context, page } = await open()
    await ingresar(page, medica)
    assert.equal(path(page), "/inicio", "después de ingresar, la médica va a /inicio")
    await page.goto(`${BASE}/`)
    await page.waitForURL((u) => u.pathname === "/inicio")
    await page.getByRole("button", { name: /Nueva consulta/ }).first().waitFor()
    assert.equal(await page.getByRole("link", { name: "BataGris, inicio" }).getAttribute("href"), "/inicio")
    const nav = page.getByRole("navigation").getByRole("link", { name: "Inicio", exact: true }).first()
    assert.equal(await nav.getAttribute("href"), "/inicio")
    assert.equal(await nav.getAttribute("aria-current"), "page")
    await context.close()
    ok("Con sesión médica, / lleva al tablero en /inicio; el logo y «Inicio» apuntan ahí")
  }
  {
    const { context, page } = await open()
    await ingresar(page, administra)
    await page.goto(`${BASE}/`)
    await page.waitForURL((u) => u.pathname.startsWith("/admin"))
    await context.close()
    const c = await open()
    await ingresarCuidado(c.page, "camila")
    await c.page.goto(`${CUIDADO}/`)
    await c.page.waitForURL((u) => u.pathname.startsWith("/cuidado"))
    await c.context.close()
    ok("Con sesión de administración o de cuidado, / lleva a /admin o a /cuidado")
  }
  {
    const { context, page } = await open()
    await ingresar(page, sinPanel)
    await page.goto(`${BASE}/`)
    await page.waitForURL((u) => u.pathname === "/inicio")
    await page.getByRole("heading", { name: "Tu cuenta no tiene un perfil profesional" }).waitFor()
    await context.close()
    ok("Una cuenta sin panel no entra en bucle: termina en «Tu cuenta no tiene un perfil profesional»")
  }

  // 2. La landing.
  {
    const { context, page } = await open(1440)
    const html = await (await context.request.get(`${BASE}/`)).text()
    assert(!html.includes("info@labatagris.com"), "el mail del pie no debe venir en el HTML (bots)")
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" })
    assert.equal(await page.title(), "La Bata Gris · Cuidamos a quienes cuidan")
    for (const t of TITULOS) await page.getByRole("heading", { name: t, exact: true }).first().waitFor()
    const barra = page.getByRole("navigation", { name: "Principal" })
    for (const [nombre, href] of [["Profesionales", "#profesionales"], ["Familias", "#familias"], ["Empresas", "#empresas"], ["Solicitá tu demo", "#demo"], ["Ingresar", "/login"]])
      assert.equal(await barra.getByRole("link", { name: nombre, exact: true }).getAttribute("href"), href, nombre)
    for (const [puerta, href] of [[/profesional de la salud/, "#profesionales"], [/familiar y cuidás/, "#familias"], [/empresa/, "#empresas"]])
      assert.equal(await page.locator("#inicio").getByRole("link", { name: puerta }).getAttribute("href"), href)
    await barra.getByRole("link", { name: "Familias", exact: true }).click()
    await page.waitForFunction(() => { const r = document.getElementById("familias").getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 })
    // Frases del brief que nombran apps ajenas, no la plataforma.
    const texto = ["App Store", "Hay apps para las familias"].reduce((s, p) => s.replaceAll(p, ""), await page.locator("body").innerText())
    for (const [re, regla] of [[/\bapps?\b/i, "«app»"], [/\$\s?\d/, "precios"], [/precio|gratis|planes/i, "precios o planes"]]) assert(!re.test(texto), `la landing muestra ${regla}`)
    assert.equal(await page.locator("[href^='mailto:']").count(), 0, "sin mailto en el DOM")
    // La mascota solo en Familias y en el botón fijo del celular (y en el «¡Gracias!», tarea 4).
    const mascotas = await page.locator("img[src*='mascota']").evaluateAll((els) => els.map((e) => e.closest("#familias, .web-fab, .web-gracias") ? "ok" : e.outerHTML.slice(0, 80)))
    assert(mascotas.length >= 1 && mascotas.every((m) => m === "ok"), `mascota fuera de lugar: ${mascotas.join(" | ")}`)
    // Mail del pie: se arma al hidratar.
    await page.locator("footer").getByText("info@labatagris.com").waitFor()
    await page.locator("#historia").getByText("Foto de Carolina").waitFor()
    assert.equal(await page.locator("#inicio").getByRole("link", { name: "Ingresar" }).count(), 0)
    await axe(page, "landing 1440")
    await shot(page, "landing")
    await context.close()
    ok("La landing tiene título, secciones, anclas, «Ingresar» y mail del pie según el brief; sin «app», precios ni mailto; mascota en su lugar; axe sin infracciones")
  }
  {
    const { context, page } = await open(390)
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" })
    for (const w of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(200)
      assert(await noOverflow(page), `desborde a ${w} px`)
    }
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200)
    const fab = page.locator(".web-fab")
    assert(await fab.isVisible(), "el botón fijo no aparece en el celular")
    assert.equal(await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Ingresar", exact: true }).isVisible(), true, "«Ingresar» debe verse en el celular")
    await page.locator("#demo").scrollIntoViewIfNeeded()
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".web-fab")).visibility === "hidden")
    await page.evaluate(() => scrollTo(0, 0))
    await axe(page, "landing 390")
    await shot(page, "landing")
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(200)
    assert(!(await fab.isVisible()), "el botón fijo no va en escritorio")
    await context.close()
    ok("Sin desborde a 320, 390, 768 y 1440 px; botón fijo en el celular que se oculta con el formulario a la vista")
  }
  {
    const { context } = await open()
    const robots = await context.request.get(`${BASE}/robots.txt`, { maxRedirects: 0 })
    assert.equal(robots.status(), 200); assert.match(await robots.text(), /Disallow: \/inicio/)
    const sitemap = await context.request.get(`${BASE}/sitemap.xml`, { maxRedirects: 0 })
    assert.equal(sitemap.status(), 200); assert.match(await sitemap.text(), /<loc>https?:\/\/[^<]+\/<\/loc>/)
    await context.close()
    ok("robots.txt y sitemap.xml públicos")
  }

  assert.deepEqual(external, [], `orígenes externos: ${[...new Set(external)].join(", ")}`)
  assert.deepEqual(errors, [], `errores de página: ${errors.join(" | ")}`)
  passed = true
} finally {
  await browser?.close()
  const ids = users.map((u) => `'${u.id}'`).join(",")
  if (ids) {
    try {
      execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-q"], {
        input: `delete from admin_users where user_id in (${ids}); delete from doctors where id in (${ids}); delete from staff_profiles where user_id in (${ids});`,
        encoding: "utf8",
      })
    } catch (e) { console.error("Limpieza parcial:", e.message.split("\n")[0]) }
    for (const u of users) {
      const r = await admin.auth.admin.deleteUser(u.id).catch((e) => ({ error: e }))
      if (r?.error) console.error("No se pudo eliminar la cuenta de prueba:", r.error.message)
    }
  }
  for (const id of hospitals) {
    const r = await admin.from("hospitals").delete().eq("id", id)
    if (r.error) console.error("Limpieza parcial (hospitals):", r.error.message)
  }
  console.log(passed ? `\nPASS: ${checks.length} comprobaciones` : "\nFAIL")
}
