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
const checks = [], errors = [], users = [], hospitals = []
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
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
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
