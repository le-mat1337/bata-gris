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
const OUTBOX = process.env.MAIL_OUTBOX_DIR || "/tmp/web-outbox"
const inicioPrueba = new Date().toISOString()
const mails = () => (fs.existsSync(OUTBOX) ? fs.readdirSync(OUTBOX).sort().map((f) => JSON.parse(fs.readFileSync(`${OUTBOX}/${f}`, "utf8"))) : [])
const consultas = () => mails().filter((m) => m.subject?.startsWith("Nueva consulta"))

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
    await page.locator("#historia").getByText(/^Soy Caro,/).waitFor()
    assert.equal(await page.locator("#historia").getByText("Foto de Carolina").count(), 0, "sin lugar reservado para la foto")
    assert.equal(await page.locator("#inicio").getByRole("link", { name: "Ingresar" }).count(), 0)
    // Anillo de foco: lila oscuro sobre fondo claro (3:1), lila claro sobre violeta noche.
    const anillo = async (loc) => { await page.keyboard.press("Shift"); await loc.focus(); return loc.evaluate((el) => getComputedStyle(el).outlineColor) }
    assert.equal(await anillo(page.locator("#profesionales").getByRole("link", { name: "Solicitá tu demo" })), "rgb(122, 79, 176)", "foco sobre fondo claro")
    assert.equal(await anillo(page.locator("#inicio").getByRole("link", { name: "Solicitá tu demo" })), "rgb(204, 170, 232)", "foco sobre fondo oscuro")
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

  // 3. Formulario «Soy…». Cada caso con su IP (x-forwarded-for) para no chocar con el tope por IP.
  if (fs.existsSync(OUTBOX)) for (const f of fs.readdirSync(OUTBOX)) fs.rmSync(`${OUTBOX}/${f}`)
  const formulario = async (ip, width = 1440) => {
    const o = await open(width, { extraHTTPHeaders: { "x-forwarded-for": ip } })
    await o.page.goto(`${BASE}/#demo`, { waitUntil: "networkidle" })
    return { ...o, form: o.page.locator("#demo") }
  }
  const enviar = async (form, { esperar = true, doble = false } = {}) => {
    if (esperar) await form.page().waitForTimeout(3200)
    const boton = form.getByRole("button", { name: "Enviar consulta" })
    if (doble) await boton.dblclick()
    else await boton.click()
  }
  const gracias = async (form) => {
    await form.getByRole("heading", { name: "¡Gracias!" }).waitFor()
    await form.getByText("Recibimos tu consulta. Te contactamos en menos de 24 horas hábiles.").waitFor()
    assert(await form.locator(".web-gracias img[src*='mascota']").count(), "el «¡Gracias!» lleva la mascota")
  }
  {
    const { context, form } = await formulario("203.0.113.10")
    await form.getByRole("radio", { name: "Profesional de la salud" }).check()
    await form.getByLabel("Nombre", { exact: true }).fill("Ana Pérez")
    await form.getByLabel("Especialidad", { exact: true }).fill("Clínica médica")
    await form.getByLabel("Institución", { exact: true }).fill("Consultorio propio")
    await form.getByLabel("País", { exact: true }).fill("Argentina")
    await form.getByLabel("Mail", { exact: true }).fill("ana@example.test")
    await form.getByLabel("WhatsApp", { exact: true }).fill("+54 9 11 5555-0001")
    await form.getByLabel("¿Querés contarnos algo más? (opcional)", { exact: true }).fill("Quiero probarla en mi consultorio.")
    await form.getByLabel("No soy un robot", { exact: true }).check()
    assert.equal(await form.locator("[href^='mailto:']").count(), 0)
    await enviar(form, { doble: true })
    await gracias(form)
    await form.page().waitForTimeout(800)
    const m = consultas()
    assert.equal(m.length, 1, `doble clic: ${m.length} mails`)
    assert.equal(m[0].to, "info@labatagris.com")
    assert.equal(m[0].subject, "Nueva consulta – Profesional – Ana Pérez")
    assert.equal(m[0].replyTo, "ana@example.test")
    assert.match(m[0].text, /Especialidad: Clínica médica/)
    assert.match(m[0].text, /Quiero probarla en mi consultorio\./)
    await shot(form.page(), "gracias")
    await context.close()
    ok("Profesional: envío con doble clic llega una sola vez a info@labatagris.com con asunto, campos y respuesta a quien consultó; «¡Gracias!» con la mascota")
  }
  {
    const { context, form } = await formulario("203.0.113.11", 390)
    await form.getByRole("radio", { name: "Familiar que cuida" }).check()
    await form.getByText("No incluyas datos de salud de la persona que cuidás.").waitFor()
    await form.getByLabel("Nombre", { exact: true }).fill("<b>Bea</b>")
    await form.getByLabel("¿A quién cuidás?", { exact: true }).fill("A mi mamá")
    await form.getByLabel("Mail o WhatsApp", { exact: true }).fill("+54 9 11 5555-0002")
    await form.getByLabel("Mejor horario para contactarte", { exact: true }).fill("Tardes")
    await form.getByLabel("No soy un robot", { exact: true }).check()
    await enviar(form)
    await gracias(form)
    const m = consultas().find((x) => x.subject.includes("Familiar"))
    assert.equal(m?.subject, "Nueva consulta – Familiar – <b>Bea</b>")
    assert.equal(m.replyTo, undefined, "con WhatsApp no hay mail para responder")
    assert(!m.html.includes("<b>Bea</b>"), "nombre escapado en el HTML")
    await context.close()
    ok("Familiar: ayuda «No incluyas datos de salud», contacto por WhatsApp y nombre escapado en el mail")
  }
  {
    const { context, form } = await formulario("203.0.113.12")
    await form.getByLabel("Nombre", { exact: true }).fill("Carla Ruiz")
    await form.getByLabel("Mail", { exact: true }).fill("carla@acme.example")
    await form.getByRole("radio", { name: "Empresa o institución" }).check()
    assert.equal(await form.getByLabel("Nombre", { exact: true }).inputValue(), "Carla Ruiz", "cambiar de perfil conserva el nombre")
    assert.equal(await form.getByLabel("Mail", { exact: true }).inputValue(), "carla@acme.example")
    await form.getByLabel("Empresa", { exact: true }).fill("Acme")
    await form.getByLabel("Cantidad de colaboradores", { exact: true }).fill("120")
    await form.getByLabel("Cargo", { exact: true }).fill("RRHH")
    await form.getByLabel("No soy un robot", { exact: true }).check()
    await enviar(form)
    await gracias(form)
    assert(consultas().some((x) => x.subject === "Nueva consulta – Empresa – Carla Ruiz" && /Empresa: Acme/.test(x.text)))
    await context.close()
    ok("Empresa: cambiar de perfil conserva nombre y mail; el aviso lleva la empresa")
  }
  {
    const { context, page, form } = await formulario("203.0.113.13", 390)
    await enviar(form)
    await form.getByRole("alert").filter({ hasText: "Revisá los campos marcados." }).waitFor()
    const nombre = form.getByLabel("Nombre", { exact: true })
    assert.equal(await nombre.getAttribute("aria-invalid"), "true")
    const ayuda = await nombre.getAttribute("aria-describedby")
    assert(ayuda && (await page.locator(`[id="${ayuda.split(" ")[0]}"]`).innerText()).length > 0, "error vinculado al campo")
    assert(await nombre.evaluate((el) => el === document.activeElement), "el foco va al primer campo con error")
    assert(await form.getByLabel("No soy un robot", { exact: true }).getAttribute("aria-invalid"))
    await axe(page, "formulario con errores 390")
    assert.equal(consultas().length, 3, "un envío con errores no manda mail")
    await context.close()
    ok("Con errores: resumen, error por campo vinculado, foco en el primero y axe sin infracciones")
  }
  {
    const { context, form } = await formulario("203.0.113.17")
    await form.getByLabel("Nombre", { exact: true }).fill("Dora Díaz")
    await form.getByLabel("Mail", { exact: true }).fill("no-es-mail")
    await form.getByLabel("¿Querés contarnos algo más? (opcional)", { exact: true }).fill("Quiero una demo")
    await form.getByLabel("No soy un robot", { exact: true }).check()
    await enviar(form)
    await form.getByText("Revisá el mail.").waitFor()
    assert.equal(await form.getByLabel("Nombre", { exact: true }).inputValue(), "Dora Díaz", "el error no debe vaciar el nombre")
    assert.equal(await form.getByLabel("Mail", { exact: true }).inputValue(), "no-es-mail")
    assert.equal(await form.getByLabel("¿Querés contarnos algo más? (opcional)", { exact: true }).inputValue(), "Quiero una demo")
    assert(await form.getByLabel("No soy un robot", { exact: true }).isChecked(), "la casilla sigue marcada")
    await context.close()
    ok("Un error no borra lo escrito: nombre, mail, mensaje y casilla siguen cargados")
  }
  const completar = async (form, nombre) => {
    await form.getByLabel("Nombre", { exact: true }).fill(nombre)
    await form.getByLabel("Mail", { exact: true }).fill("tope@example.test")
    await form.getByLabel("No soy un robot", { exact: true }).check()
  }
  {
    const { context, form } = await formulario("203.0.113.14")
    await completar(form, "Trampa")
    await form.locator("input[name='sitio']").evaluate((el) => { el.value = "http://spam.example" })
    await enviar(form)
    await gracias(form)
    await context.close()
    const r = await formulario("203.0.113.15")
    await completar(r.form, "Rápido")
    await enviar(r.form, { esperar: false })
    await gracias(r.form)
    await r.context.close()
    assert.equal(consultas().length, 3, "trampa o envío rápido: «¡Gracias!» sin mail")
    ok("Campo trampa y envío en menos de 3 s: el mismo «¡Gracias!», sin guardar ni mandar mail")
  }
  {
    for (let i = 1; i <= 5; i++) {
      const { context, form } = await formulario("203.0.113.16")
      await completar(form, `Tope ${i}`)
      await enviar(form)
      await gracias(form)
      await context.close()
    }
    const { context, form } = await formulario("203.0.113.16")
    await completar(form, "Tope 6")
    await enviar(form)
    await form.getByRole("alert").filter({ hasText: "Recibimos muchas consultas en poco tiempo" }).waitFor()
    assert.equal(consultas().filter((x) => x.subject.includes("Tope")).length, 5, "la sexta de la misma IP no se manda")
    await context.close()
    ok("La sexta consulta de la misma IP en una hora muestra el aviso de tope")
  }

  // 4. Administración ve las consultas y las marca como vistas; quien no administra recibe 404.
  {
    const { context, page } = await open(1440)
    await ingresar(page, administra)
    await page.goto(`${BASE}/admin/web`)
    const tabs = page.getByRole("navigation", { name: "Secciones de administración" })
    assert.equal(await tabs.getByRole("link", { name: "Web", exact: true }).getAttribute("aria-current"), "page")
    const lista = page.getByRole("region", { name: "Consultas de la web" })
    const ana = lista.getByRole("listitem").filter({ hasText: "Ana Pérez" })
    await ana.waitFor()
    for (const t of ["Profesional", "ana@example.test", "Clínica médica", "Quiero probarla en mi consultorio."]) await ana.getByText(t, { exact: false }).first().waitFor()
    await lista.getByRole("listitem").filter({ hasText: "<b>Bea</b>" }).waitFor()
    await axe(page, "administración web")
    await shot(page, "admin-web")
    await ana.getByRole("button", { name: /Marcar como vista/ }).click()
    await ana.waitFor({ state: "detached" })
    await page.reload()
    await lista.getByRole("listitem").first().waitFor()
    assert.equal(await lista.getByRole("listitem").filter({ hasText: "Ana Pérez" }).count(), 0, "la vista no vuelve a aparecer")
    await context.close()
    const m = await open(1440)
    await ingresar(m.page, medica)
    const r = await m.page.goto(`${BASE}/admin/web`)
    assert.equal(r.status(), 404, "quien no administra no ve las consultas")
    await m.context.close()
    ok("Administración: pestaña «Web» con las consultas (texto escapado), «Marcar como vista» y 404 para quien no administra")
  }

  // 5. Política de privacidad: único mail info@, el logo vuelve a la landing y declara el formulario.
  {
    const { context, page } = await open(1440)
    await page.goto(`${BASE}/privacidad`)
    assert.equal(await page.title(), "Política de privacidad · BataGris")
    const texto = await page.locator("body").innerText()
    assert(!/bbatabata84|gmail/i.test(texto), "sin mails personales")
    assert(texto.includes("info@labatagris.com"))
    assert.equal(await page.getByRole("link", { name: /BataGris/ }).first().getAttribute("href"), "/")
    const seccion = page.getByRole("region", { name: "Formulario de la web" })
    await seccion.waitFor()
    assert.match(await seccion.innerText(), /12 meses/)
    await context.close()
    ok("Privacidad: info@labatagris.com como contacto, logo a la landing y sección del formulario con 12 meses")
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
  try {
    execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-q"], { input: `delete from public.web_consultas where created_at >= '${inicioPrueba}';`, encoding: "utf8" })
  } catch (e) { console.error("Limpieza parcial (web_consultas):", e.message.split("\n")[0]) }
  for (const id of hospitals) {
    const r = await admin.from("hospitals").delete().eq("id", id)
    if (r.error) console.error("Limpieza parcial (hospitals):", r.error.message)
  }
  console.log(passed ? `\nPASS: ${checks.length} comprobaciones` : "\nFAIL")
}
