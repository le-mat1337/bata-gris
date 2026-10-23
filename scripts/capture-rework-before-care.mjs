// Relevamiento visual del portal de cuidado para el rework UX/UI (docs/ux/rework).
// Build de producción en 127.0.0.1:3125 (scripts/serve-care-local.mjs start) contra Supabase local.
// Usa las cuentas ficticias de docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs
// (Camila Prueba cuida a Alex y Sol). Si faltan, las crea: escribe datos ficticios en la base LOCAL.
// Nunca llama a proveedores, no envía avisos y no toca bases remotas.
// Uso: node scripts/capture-rework-before-care.mjs [--stage=before|after] [--only=diario,gastos] [--out=dir] [--fresh]
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { parseArgs, createRecorder } from "./lib/rework-capture.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const args = parseArgs()
const BASE = "http://127.0.0.1:3125"
const TOOLS = "docs/cuidador/evidence/fidelidad-ui/herramientas"
const FIXTURES = "/tmp/fidelidad-fixtures.json"
const out = args.out || `docs/ux/rework/${args.stage === "after" ? "despues" : "antes"}/cuidado`
const rec = createRecorder({ out, stage: args.stage, side: "cuidado", merge: args.only.length > 0 })
const want = (view) => !args.only.length || args.only.includes(view)
const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")

const fresh = process.argv.includes("--fresh") || !fs.existsSync(FIXTURES)
if (fresh) execFileSync("node", [`${TOOLS}/fixtures-locales.mjs`], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
const pageErrors = []
// El marco del prototipo tiene alto fijo con scroll interno: se libera para capturar la página completa.
const UNFRAME = ".app-frame{height:auto!important;min-height:100vh;overflow:visible!important}"

async function login(account) {
  const state = `/tmp/rework-care-state-${account}.json`
  const c = await browser.newContext()
  const p = await c.newPage()
  await p.goto(`${BASE}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await p.fill("#email", f.accounts[account].email)
  await p.fill("#password", f.accounts[account].password)
  await Promise.all([p.waitForURL(/\/cuidado/, { timeout: 60000 }), p.locator("form button").last().click()])
  await c.storageState({ path: state })
  await c.close()
  return state
}
async function context(state) {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: state, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block" })
  const p = await c.newPage()
  p.setDefaultTimeout(20000)
  p.on("pageerror", (e) => pageErrors.push(e.message.slice(0, 200)))
  p.on("dialog", (d) => d.dismiss())
  return { c, p }
}
async function settle(p, ms = 1800) {
  await p.waitForFunction(() => !/Comprobando tu acceso|Cargando…/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {})
  await p.waitForTimeout(ms)
}
async function crop(p, name, locator, opts) {
  if (!want("fundamentos")) return
  try { await rec.crop(p, name, locator, opts); console.log(`✓ fundamentos/${name}`) } catch (e) { rec.error("fundamentos", name, e.message.split("\n")[0]) }
}
async function go(p, path) {
  await p.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 60000 })
  await settle(p)
}
async function shot(p, view, state, opts = {}) {
  if (!want(view)) return
  const widths = opts.widths || [390, 320, 1440]
  await rec.capture(p, view, state, {
    widths,
    full: opts.full ?? true,
    prepare: async () => {
      await settle(p, 600)
      if (opts.full ?? true) await p.addStyleTag({ content: UNFRAME }).catch(() => {})
      if (opts.prepare) await opts.prepare()
    },
  })
  console.log(`✓ ${view}/${state}`)
}

try {
  // ── Sin sesión ─────────────────────────────────────────────────────────────
  {
    const { c, p } = await context(undefined)
    await rec.step("landing", "inicio", async () => { await go(p, "/login/cuidado"); await shot(p, "landing", "inicio") })
    await rec.step("landing", "codigo", async () => {
      for (const w of [390, 1440]) {
        await p.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 })
        await go(p, "/login/cuidado"); await p.getByRole("button", { name: /Conocé Bata Gris/ }).first().click(); await p.waitForTimeout(600)
        await shot(p, "landing", "codigo", { widths: [w], full: false })
      }
    })
    await rec.step("landing", "conoce", async () => { await go(p, "/login/cuidado/conoce"); await shot(p, "landing", "conoce") })
    await rec.step("landing", "planes", async () => { await go(p, "/login/cuidado/planes"); await shot(p, "landing", "planes") })
    await rec.step("landing", "prueba-vencida", async () => { await go(p, "/login/cuidado/prueba-vencida"); await shot(p, "landing", "prueba-vencida", { widths: [390, 1440] }) })
    await rec.step("acceso", "ingresar", async () => { await go(p, "/login?care=1&modo=ingresar"); await shot(p, "acceso", "ingresar") })
    await rec.step("acceso", "invitacion", async () => { await go(p, `/invite/care/${f.pendingInviteToken}`); await shot(p, "acceso", "invitacion", { widths: [390, 1440] }) })
    await rec.step("acceso", "invitacion-invalida", async () => { await go(p, "/invite/care/enlace-ficticio-invalido"); await shot(p, "acceso", "invitacion-invalida", { widths: [390] }) })
    await rec.step("acceso", "recuperacion-invalida", async () => { await go(p, "/reset-password/care/enlace-ficticio-invalido"); await shot(p, "acceso", "recuperacion-invalida", { widths: [390] }) })
    await c.close()
  }

  // Inicio anterior a L7 (acordeones y puntaje) o hub «Hoy».
  const legacyHome = async (p) => (await p.locator(".acc-head").count()) > 0
  // ── Camila: datos ficticios y recorrido ───────────────────────────────────
  const camila = await login("camila")
  fs.copyFileSync(camila, "/tmp/fidelidad-state-camila.json")
  if (fresh) {
    execFileSync("node", [`${TOOLS}/datos-locales.mjs`], { stdio: "inherit" })
    // Turnos, médicos, trámites, gastos y perfil, como los cargaría una cuidadora desde la UI.
    const { c, p } = await context(camila)
    await go(p, "/cuidado")
    const result = await p.evaluate(async ({ alex }) => {
      const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" })
      const item = async (kind, data) => {
        const r = await fetch(`/api/care/circles/${alex}/items`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: crypto.randomUUID(), kind, expectedVersion: 0, delete: false, data }) })
        return r.status
      }
      return [
        await item("turno", { medico: "Dra. Ficticia", especialidad: "Clínica médica", fecha: day(5), hora: "10:30" }),
        await item("turno", { medico: "Dr. Ejemplo", especialidad: "Cardiología", fecha: day(-10), hora: "09:00" }),
        await item("medico", { nombre: "Dra. Ficticia", especialidad: "Clínica médica", telefono: "0000-0000", mail: "consultorio@example.invalid", direccion: "Calle Ficticia 123" }),
        await item("tramite", { tipo: "estudio", subtipo: "Laboratorio", indicacion: "Hemograma de control", nombre: "Análisis de sangre", fecha: day(12), frecuencia: "unico", destNom: "", destTel: "", destMail: "", marcas: [] }),
        await item("gasto", { categoria: "medicacion", monto: 18500, frecuencia: "mensual", descripcion: "Farmacia", telefono: "", nota: "", fecha: day(-3) }),
        await item("gasto", { categoria: "traslados", monto: 6200, frecuencia: "unico", descripcion: "Remis a la consulta", telefono: "", nota: "", fecha: day(-10) }),
      ]
    }, { alex: f.circleAlex })
    console.log("ítems ficticios", result)
    await c.close()
  }
  {
    const { c, p } = await context(camila)
    await rec.step("yo", "inicio", async () => { await go(p, "/cuidado"); await shot(p, "yo", "inicio") })
    await rec.step("circulo", "inicio", async () => { await go(p, `/cuidado/${f.circleAlex}`); await shot(p, "circulo", "inicio")
      await go(p, `/cuidado/${f.circleAlex}`)
      // Desde L7 el inicio es un hub: sin puntaje ni acordeones (las secciones tienen pantalla propia).
      if (await legacyHome(p)) {
        await crop(p, "cuidado-barra", p.locator("nav.bnav"), { width: 390 })
        await crop(p, "cuidado-encabezado", p.locator("header.topbar").locator("xpath=.."), { width: 390, maxHeight: 220 })
        await crop(p, "cuidado-score", p.getByText(/score de cuidador/).locator("xpath=ancestor::*[contains(@class,'card') or self::section][1]"), { width: 390 })
        await crop(p, "cuidado-acordeones", p.locator(".acc-head").first().locator("xpath=ancestor::*[3]"), { width: 390, maxHeight: 520 })
      } else {
        await crop(p, "cuidado-barra", p.getByRole("navigation", { name: "Principal" }).filter({ visible: true }), { width: 390 })
        await crop(p, "cuidado-encabezado", p.getByRole("heading", { level: 1 }).locator("xpath=ancestor::div[2]"), { width: 390, maxHeight: 220 })
        rec.skip("fundamentos", "cuidado-score", "Retirado en L7: el inicio no muestra puntaje (CU-09)")
        rec.skip("fundamentos", "cuidado-acordeones", "Retirados en L7: cada sección tiene pantalla propia")
      } })
    await rec.step("circulo", "pantalla", async () => { await go(p, `/cuidado/${f.circleAlex}`); await shot(p, "circulo", "pantalla", { widths: [390, 1440], full: false }) })
    await rec.step("circulo", "todo-abierto", async () => {
      await go(p, `/cuidado/${f.circleAlex}`)
      await p.evaluate(() => document.querySelectorAll('.acc-head button[aria-expanded="false"]').forEach((b) => b.click()))
      await p.waitForTimeout(2500)
      await shot(p, "circulo", "todo-abierto", { widths: [390, 1440] })
    })
    await rec.step("circulo", "marcar-hoy", async () => {
      await p.setViewportSize({ width: 390, height: 844 })
      await go(p, `/cuidado/${f.circleAlex}`)
      if (await legacyHome(p)) {
        await p.evaluate(() => document.querySelectorAll('.acc-head button[aria-expanded="false"]').forEach((b) => b.click()))
        await p.waitForTimeout(1500)
        await p.getByRole("button", { name: /marcar hoy/i }).first().click()
      } else await p.locator('section[aria-labelledby="hoy"]').getByRole("button", { name: /^Registrar / }).first().click()
      await p.waitForTimeout(700)
      await shot(p, "circulo", "marcar-hoy", { widths: [390], full: false })
    })
    await rec.step("circulo", "detalle-medicacion", async () => {
      await p.setViewportSize({ width: 390, height: 844 })
      await go(p, `/cuidado/${f.circleAlex}`)
      if (await legacyHome(p)) {
        await p.evaluate(() => document.querySelectorAll('.acc-head button[aria-expanded="false"]').forEach((b) => b.click()))
        await p.waitForTimeout(1500)
        await p.locator("summary", { hasText: "ver detalle" }).first().click(); await p.waitForTimeout(900)
        await p.locator("details[open]").first().scrollIntoViewIfNeeded()
      } else {
        await go(p, `/cuidado/${f.circleAlex}/medicacion`)
        await p.getByRole("button", { name: /Ver detalle/ }).first().click(); await p.waitForTimeout(1500)
      }
      await shot(p, "circulo", "detalle-medicacion", { widths: [390], full: false })
    })
    await rec.step("circulo", "avisos", async () => {
      await go(p, `/cuidado/${f.circleAlex}`)
      const legacy = await legacyHome(p)
      // Desde L7 los avisos tienen pantalla propia.
      if (!legacy) await go(p, `/cuidado/${f.circleAlex}/avisos`)
      await p.evaluate(() => document.querySelectorAll('.acc-head button[aria-expanded="false"]').forEach((b) => b.click()))
      await p.waitForTimeout(1200)
      await p.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)))
      await p.waitForTimeout(2500)
      await shot(p, "circulo", "avisos-desplegados", { widths: [390] })
      if (legacy) await crop(p, "cuidado-panel-avisos", p.getByText(/Mis avisos y dispositivos/).first().locator("xpath=ancestor::details[1]"), { width: 390, maxHeight: 900 })
      else await crop(p, "cuidado-panel-avisos", p.getByRole("heading", { name: "Tus avisos" }).locator("xpath=ancestor::*[contains(@class,'cuidado-card')][1]"), { width: 390, maxHeight: 900 })
    })
    await rec.step("aviso", "no-disponible", async () => { await go(p, `/cuidado/avisos/${randomUUID()}`); await shot(p, "aviso", "no-disponible", { widths: [390] }) })
    await rec.step("diario", "circulo", async () => { await go(p, `/cuidado/${f.circleAlex}/diario`); await shot(p, "diario", "circulo") })
    await rec.step("diario", "nueva", async () => { await go(p, `/cuidado/${f.circleAlex}/diario?nueva=1`); await shot(p, "diario", "nueva", { widths: [390, 1440], full: false }) })
    await rec.step("diario", "enviar-medico", async () => {
      await p.setViewportSize({ width: 390, height: 844 })
      await go(p, `/cuidado/${f.circleAlex}/diario`)
      // Desde L8, el resumen para el médico tiene pantalla propia.
      const send = p.getByRole("button", { name: /Enviar al médico/i })
      if (await send.count()) await send.first().click()
      else await go(p, `/cuidado/${f.circleAlex}/diario/resumen`)
      await p.waitForTimeout(1500)
      await shot(p, "diario", "enviar-medico", { widths: [390] })
    })
    await rec.step("diario", "yo", async () => { await go(p, "/cuidado/diario"); await shot(p, "diario", "yo", { widths: [390, 1440] }) })
    await rec.step("gastos", "circulo", async () => { await go(p, `/cuidado/${f.circleAlex}/gastos`); await shot(p, "gastos", "circulo") })
    await rec.step("gastos", "formulario", async () => {
      await p.setViewportSize({ width: 390, height: 844 })
      await go(p, `/cuidado/${f.circleAlex}/gastos`); await p.getByRole("button", { name: /agregar gasto/i }).first().click(); await p.waitForTimeout(700)
      await shot(p, "gastos", "formulario", { widths: [390] })
    })
    await rec.step("gastos", "yo", async () => { await go(p, "/cuidado/gastos"); await shot(p, "gastos", "yo", { widths: [390] }) })
    await rec.step("bienestar", "inicio", async () => { await go(p, "/cuidado/bienestar"); await shot(p, "bienestar", "inicio") })
    await rec.step("bienestar", "pantalla", async () => { await go(p, "/cuidado/bienestar"); await shot(p, "bienestar", "pantalla", { widths: [390, 1440], full: false }) })
    await rec.step("bienestar", "legacy-abierto", async () => {
      await go(p, "/cuidado/bienestar")
      await p.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)))
      await p.waitForTimeout(2500)
      await shot(p, "bienestar", "legacy-abierto", { widths: [390] })
    })
    await rec.step("para-vos", "inicio", async () => { await go(p, "/cuidado/para-vos"); await shot(p, "para-vos", "inicio") })
    await rec.step("red", "inicio", async () => { await go(p, "/cuidado/red"); await shot(p, "red", "inicio") })
    await rec.step("perfil", "registro", async () => { await go(p, "/cuidado/perfil"); await shot(p, "perfil", "registro", { widths: [390, 1440] }) })
    await rec.step("bienvenida", "inicio", async () => { await go(p, "/cuidado/bienvenida"); await shot(p, "bienvenida", "inicio", { widths: [390, 1440] }) })
    await rec.step("agregar", "inicio", async () => { await go(p, "/cuidado/agregar"); await shot(p, "agregar", "inicio", { widths: [390, 1440] }) })
    await rec.step("cuenta", "salir", async () => {
      await p.setViewportSize({ width: 390, height: 844 })
      await go(p, "/cuidado")
      // Desde L6, «Salir» está en «Más» en el celular.
      const more = p.getByRole("button", { name: "Más", exact: true })
      if (await more.isVisible().catch(() => false)) await more.click()
      await p.getByRole("button", { name: /salir/i }).filter({ visible: true }).first().click(); await p.waitForTimeout(600)
      await shot(p, "cuenta", "salir", { widths: [390], full: false })
    })
    await c.close()
  }

  // ── Alex: paciente titular ────────────────────────────────────────────────
  {
    const { c, p } = await context(await login("alex"))
    await rec.step("paciente", "inicio", async () => { await go(p, "/cuidado"); await shot(p, "paciente", "inicio", { widths: [390, 1440] }) })
    await c.close()
  }
  // ── Personal sin vínculos de cuidado ──────────────────────────────────────
  {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", serviceWorkers: "block" })
    const p = await c.newPage()
    await p.goto(`${BASE}/login`)
    await p.getByLabel("Email", { exact: true }).fill(f.accounts.doctor.email)
    await p.getByLabel("Contraseña", { exact: true }).fill(f.accounts.doctor.password)
    await p.getByRole("button", { name: "Ingresar", exact: true }).click()
    await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 })
    await rec.step("sin-acceso", "personal", async () => { await go(p, "/cuidado"); await shot(p, "sin-acceso", "personal", { widths: [390, 1440] }) })
    await c.close()
  }
} finally {
  await browser.close()
  rec.results.pageErrors = [...new Set(pageErrors)]
  rec.results.fixtures = "fixtures-locales.mjs + datos-locales.mjs (ficticios, base local)"
  rec.save()
  console.log(`Capturas: ${rec.results.captures.length} · omitidas: ${rec.results.skipped.length} · errores: ${rec.results.errors.length}`)
}
