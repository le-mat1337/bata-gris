// C2 (minuta UX del 29/10, ADR-038): check-in semanal «¿Cómo fue tu semana?» con puntaje privado, «Cómo estás vos» en
// el inicio y la pregunta de enfermedades crónicas con consentimiento, contra el build de producción local del
// cuidado (127.0.0.1:3125). Cuenta ficticia Camila (fixtures-locales.mjs). Escribe solo en la base local: borra su
// historial semanal, carga por SQL una semana anterior y deja el historial y «Tu salud» vacíos al terminar.
// Uso: npm run test:care:semana:browser [-- --out=<dir>]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { load } from "./lib/load-ts.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const base = "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-15/capturas"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const U = f.accounts.camila.id
const sem = load("lib/care/semana.ts")
// ADR-042: los textos salen del traductor en español (mismo texto que antes de la migración a mensajes).
const tr = load("lib/i18n/translator.ts").translator("es-AR", "careWellbeing")
const zona = "America/Argentina/Buenos_Aires"
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
let browser, state

const sql = (input) => {
  const r = spawnSync("psql", [DB, "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], { input, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
// La semana anterior de Camila, en su zona (la de Bienestar si la confirmó): 7 h o más, cansancio 2, ánimo 4, sin
// tiempo propio y con ayuda = 70.
const semanaAnterior = () => sql(`
with z as (select public.care_weekly_zone('${U}','${zona}') as z),
w as (select (date_trunc('week',(clock_timestamp() at time zone z.z))::date-7) as d, z.z from z)
insert into public.care_weekly_checkins(owner_id,id,week_start,zone,sueno,cansancio,animo,tiempo,ayuda,score,consent)
select '${U}',gen_random_uuid(),w.d,w.z,2,2,4,0,true,public.care_weekly_score(2::smallint,2::smallint,4::smallint,0::smallint,true),true from w returning week_start;`)

async function open(width = 390) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: zona, serviceWorkers: "block", ...(state ? { storageState: state } : {}) })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    return res.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }))
  })
  audits.push({ page: label, width: page.viewportSize().width, violations: r })
  assert.deepEqual(r, [], `${label}: ${JSON.stringify(r)}`)
}
async function shots(page, name) {
  const start = page.viewportSize()
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 }); await page.waitForTimeout(300)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} desborda a ${width}`)
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150)
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true })
    await axe(page, name)
  }
  await page.setViewportSize({ width: 320, height: 844 }); await page.waitForTimeout(300)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} desborda a 320`)
  await page.setViewportSize(start); await page.waitForTimeout(200)
}
const ready = (page) => page.getByRole("navigation", { name: "Personas" }).waitFor()
const goto = async (page, path) => { await page.goto(base + path); await ready(page) }
const api = async (page, method, path, data) => {
  const r = await page.request.fetch(base + path, { method, data, headers: { origin: base } })
  assert(r.ok(), `${method} ${path}: ${r.status()} ${await r.text()}`)
  return r.json()
}
// «Tu salud» vacía, con el sueño respondido para que aparezca la pregunta de enfermedades; sin consentimiento.
async function saludDesde(page, salud) {
  const p = await api(page, "GET", "/api/care/profile")
  const data = { ...p.data, salud, saludConsentimiento: null }
  await api(page, "PUT", "/api/care/profile", { expectedVersion: p.version, data })
}
const elegir = (form, pregunta, opcion) => form.getByRole("group", { name: pregunta }).getByRole("button", { name: opcion, exact: true }).click()
async function responder(form, [sueno, cansancio, animo, tiempo, ayuda]) {
  await elegir(form, "¿Cuánto dormiste en promedio?", sueno)
  await elegir(form, "¿Cuánto cansancio sentiste?", cansancio)
  await elegir(form, "¿Cómo estuvo tu ánimo?", animo)
  await elegir(form, "¿Tuviste tiempo para vos?", tiempo)
  await elegir(form, "¿Alguien te ayudó con el cuidado?", ayuda)
}

try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  {
    const { context, page } = await open(390)
    // El primer ingreso tras arrancar el servidor local a veces termina en la página de error «No se pudo comprobar la
    // cuenta» (previo a C1): se vuelve a cargar el ingreso y se reintenta una vez.
    for (let intento = 0; ; intento++) {
      await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
      // Si el intento anterior dejó la sesión abierta, el ingreso redirige al portal.
      if (!new URL(page.url()).pathname.startsWith("/login")) break
      await page.getByLabel("Tu email", { exact: true }).fill(f.accounts.camila.email)
      await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts.camila.password)
      await page.getByRole("button", { name: "Ingresar", exact: true }).click()
      if (await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 }).then(() => true, () => false)) break
      assert(intento < 1, "El ingreso de Camila no salió de /login")
    }
    state = await context.storageState()
    await ready(page)
    await api(page, "DELETE", "/api/care/weekly")
    await saludDesde(page, { sueno: "6-7h" })
    await context.close()
  }
  const anterior = semanaAnterior()
  const { context, page } = await open(390)

  // 1. Check-in semanal: cinco preguntas, consentimiento obligatorio, puntaje, tendencia, consejo y recursos.
  {
    await goto(page, "/cuidado/bienestar/semana")
    await page.getByRole("heading", { level: 1, name: "¿Cómo fue tu semana?" }).waitFor()
    await page.getByText("Check-in semanal · 1 minuto").waitFor()
    const form = page.getByRole("region", { name: "Tus respuestas" })
    await form.getByRole("button", { name: "Guardar y ver mi puntaje" }).waitFor()
    assert.equal(await form.getByRole("group").count(), 5)
    await form.getByText("1 es nada · 5 es muchísimo").waitFor()
    await shots(page, "semana-formulario")
    await responder(form, ["Menos de 5 h", "4", "2", "Nada", "No"])
    await form.getByRole("button", { name: "Guardar y ver mi puntaje" }).click()
    await form.getByRole("alert").filter({ hasText: "Para guardar tus respuestas necesitamos tu consentimiento." }).waitFor()
    await form.getByLabel(/Acepto guardar mis respuestas y mi puntaje/).check()
    await form.getByRole("button", { name: "Guardar y ver mi puntaje" }).click()
    const res = page.getByRole("region", { name: "Tu semana" })
    await res.getByRole("img", { name: "Puntaje de bienestar: 10 de 100" }).waitFor()
    await res.getByText(tr("weekly.trend.bajo")).waitFor()
    await res.getByText(sem.consejo({ sueno: 0, cansancio: 4, animo: 2, tiempo: 0, ayuda: false }, 10, tr).texto).waitFor()
    assert.equal(await res.getByRole("link", { name: "Hacer la escala de sobrecarga" }).getAttribute("href"), "/cuidado/bienestar/sobrecarga")
    await page.getByRole("heading", { name: /^Recursos de apoyo/ }).waitFor()
    await page.getByText(tr("weekly.notice")).first().waitFor()
    const hist = page.getByRole("region", { name: "Tus semanas" })
    const filas = (await hist.getByRole("listitem").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim())
    assert.equal(filas.length, 2, JSON.stringify(filas))
    assert.match(filas[1], new RegExp(`^${sem.semanaDel(anterior, tr, "es-AR")} · 70`))
    assert.match(filas[0], / · 10$/)
    await shots(page, "semana-resultado")
    ok("Check-in semanal: cinco preguntas con los extremos escritos; sin consentimiento no guarda; la semana de la maqueta da 10, «bajó» contra 70, consejo de apoyo con la escala de sobrecarga y recursos del país, aviso orientativo e historial")
  }

  // 2. «Cómo estás vos» en el inicio y la tarjeta de Bienestar.
  {
    await goto(page, "/cuidado")
    const vos = page.getByRole("region", { name: "Cómo estás vos" })
    await vos.getByRole("img", { name: "Puntaje de bienestar: 10 de 100" }).waitFor()
    await vos.getByText(tr("weekly.trend.bajo")).waitFor()
    assert.equal(await vos.getByRole("link", { name: "Ver tu semana" }).getAttribute("href"), "/cuidado/bienestar/semana")
    await vos.getByText("Solo vos ves esto.").waitFor()
    await goto(page, "/cuidado/bienestar")
    const tarjeta = page.getByRole("region", { name: "¿Cómo fue tu semana?" })
    await tarjeta.getByRole("img", { name: "Puntaje de bienestar: 10 de 100" }).waitFor()
    assert.equal(await tarjeta.getByRole("link", { name: "Ver tu semana" }).getAttribute("href"), "/cuidado/bienestar/semana")
    ok("«Cómo estás vos» del inicio y la tarjeta de Bienestar muestran el puntaje, la tendencia y «Ver tu semana»")
  }

  // 2b. C-08b (revisión final): con un puntaje guardado, no aparece fuera de sus tres lugares.
  {
    const anillo = '[role="img"][aria-label^="Puntaje de bienestar"]'
    await goto(page, "/cuidado")
    await page.locator(`section[aria-labelledby="espacio"] ${anillo}`).waitFor()
    assert.equal(await page.locator(anillo).count(), 1, "en el inicio, solo dentro de «Cómo estás vos»")
    for (const path of ["/cuidado/hoy", `/cuidado/${f.circleAlex}`, `/cuidado/${f.circleAlex}/diario/resumen`, "/cuidado/bienestar/perfil", "/cuidado/bienestar/sobrecarga"]) {
      await goto(page, path)
      await page.locator("main h1").first().waitFor()
      await page.waitForLoadState("networkidle")
      assert.equal(await page.locator(anillo).count(), 0, `${path}: el puntaje semanal no va acá (C-08b)`)
    }
    ok("C-08b: con un puntaje guardado, no aparece en «Hoy», en las páginas de una persona, en su resumen ni en Mi perfil de bienestar o la escala")
  }

  // 2c. Revisión final: si no se puede consultar la semana, «Cómo estás vos» lo dice con «Reintentar» y sigue
  // ofreciendo el check-in.
  {
    await page.route("**/api/care/weekly?**", (r) => (r.request().method() === "GET" ? r.fulfill({ status: 503, json: { error: "No disponible" } }) : r.continue()))
    await goto(page, "/cuidado")
    const vos = page.getByRole("region", { name: "Cómo estás vos" })
    await vos.getByRole("alert").getByRole("button", { name: "Reintentar" }).waitFor()
    assert.equal(await vos.getByRole("link", { name: "Hacer el check-in semanal" }).getAttribute("href"), "/cuidado/bienestar/semana")
    await page.unroute("**/api/care/weekly?**")
    ok("Si falla la consulta de la semana, «Cómo estás vos» muestra «Reintentar» y mantiene «Hacer el check-in semanal»")
  }

  // 3. Rehacer la semana la reemplaza; borrar el historial borra todo.
  {
    await goto(page, "/cuidado/bienestar/semana")
    await page.getByRole("button", { name: "Rehacer el de esta semana" }).click()
    const form = page.getByRole("region", { name: "Tus respuestas" })
    await responder(form, ["7 h o más", "1", "5", "Suficiente", "Sí"])
    await form.getByLabel(/Acepto guardar mis respuestas y mi puntaje/).check()
    await form.getByRole("button", { name: "Guardar y ver mi puntaje" }).click()
    const res = page.getByRole("region", { name: "Tu semana" })
    await res.getByRole("img", { name: "Puntaje de bienestar: 100 de 100" }).waitFor()
    await res.getByText(tr("weekly.trend.subio")).waitFor()
    assert.equal(await page.getByRole("heading", { name: /^Recursos de apoyo/ }).count(), 0, "sin recursos en una buena semana")
    assert.equal(await page.getByRole("region", { name: "Tus semanas" }).getByRole("listitem").count(), 2, "rehacer reemplaza")
    await page.getByRole("button", { name: "Borrar mi historial" }).click()
    await page.getByRole("button", { name: "Sí, borrar todo" }).click()
    await page.getByRole("region", { name: "Tus respuestas" }).waitFor()
    assert.equal(await page.getByRole("region", { name: "Tus semanas" }).count(), 0)
    await goto(page, "/cuidado")
    await page.getByRole("region", { name: "Cómo estás vos" }).getByRole("link", { name: "Hacer el check-in semanal" }).waitFor()
    ok("«Rehacer» reemplaza la semana (100, «subió», sin recursos); «Borrar mi historial» lo borra y el inicio vuelve a invitar al check-in")
  }

  // 4. Enfermedades crónicas: consentimiento explícito, «Tus controles» y retiro que borra.
  {
    await goto(page, "/cuidado/bienestar/perfil")
    const salud = page.getByRole("region", { name: "Tu salud también importa" })
    const consentimiento = salud.getByRole("group", { name: "Consentimiento para tus datos de salud" })
    await consentimiento.waitFor()
    assert.equal(await salud.getByRole("group", { name: "¿Tenés alguna enfermedad crónica?" }).count(), 0, "la pregunta espera el consentimiento")
    await consentimiento.getByRole("button", { name: "Quiero responder" }).click()
    await salud.getByRole("group", { name: "¿Tenés alguna enfermedad crónica?" }).getByRole("button", { name: "diabetes", exact: true }).click()
    const controles = page.getByRole("region", { name: "Tus controles" })
    await controles.getByText(/diabetes/).waitFor()
    assert.equal(await controles.getByRole("link", { name: "Cargar un turno tuyo" }).getAttribute("href"), "/cuidado/turnos?nuevo=1")
    await shots(page, "salud-cronica")
    await salud.getByRole("button", { name: "Retirar mi consentimiento y borrar" }).click()
    await consentimiento.waitFor()
    assert.equal(await page.getByRole("region", { name: "Tus controles" }).count(), 0)
    const p = await api(page, "GET", "/api/care/profile")
    assert.deepEqual([p.data.salud?.enfermedades ?? [], p.data.saludConsentimiento ?? null], [[], null], "retirar borra")
    // Enfermedades guardadas antes del consentimiento (CU-11): conservarlas pide consentimiento; si no, se borran.
    await saludDesde(page, { sueno: "6-7h", enfermedades: ["asma"] })
    await goto(page, "/cuidado/bienestar/perfil")
    await salud.getByText("Ya habías guardado enfermedades crónicas.").waitFor()
    await salud.getByRole("button", { name: "Borrar", exact: true }).click()
    await consentimiento.getByRole("button", { name: "Quiero responder" }).waitFor()
    const q = await api(page, "GET", "/api/care/profile")
    assert.deepEqual(q.data.salud?.enfermedades ?? [], [])
    ok("Enfermedades crónicas: la pregunta espera el consentimiento; con diabetes aparece «Tus controles»; retirar el consentimiento borra; lo guardado antes pide «Conservar» o «Borrar»")
  }

  await api(page, "DELETE", "/api/care/weekly")
  await saludDesde(page, {})
  await context.close()
  assert.deepEqual(errors, [], errors.join(" | "))
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-semana-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser?.close()
}
