// Verificación del lote L9 del rework (portal de cuidado en escritorio e identidad «Bandada al amanecer»;
// docs/ux/rework/mockups/23 a 25) contra el build de producción local del cuidado (127.0.0.1:3125,
// scripts/serve-care-local.mjs). Usa las cuentas ficticias de
// docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs (Camila cuida a Alex y a Sol; Alex es
// paciente titular). Solo lee: no guarda el perfil ni carga personas. Sin proveedores de IA.
// Uso: node scripts/check-rework-l9.mjs [--out=docs/ux/evidence/rework-L9-cuidado-marca/l9]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L9-cuidado-marca/l9"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const states = {}
let browser, passed = false

async function open(width, account) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block", ...(account ? { storageState: states[account] } : {}) })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function login(account) {
  const { context, page } = await open(390)
  await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts[account].email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts[account].password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  states[account] = await context.storageState()
  await context.close()
}
// Desde L9 no hay contenido heredado que separar: marco y pantallas no pueden tener infracciones.
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    return { violations: res.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })), incomplete: res.incomplete.map((v) => v.id) }
  })
  audits.push({ page: label, width: page.viewportSize().width, ...r })
  assert.deepEqual(r.violations, [], `${label}: ${JSON.stringify(r.violations)}`)
}
const shot = (page, name, full = true) => page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png`, fullPage: full })
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const ready = (page) => page.getByRole("navigation", { name: "Personas" }).waitFor()
const settle = (page) => page.waitForFunction(() => !/Cargando tu espacio…|Comprobando tu acceso/.test(document.body.innerText), null, { timeout: 30000 })
const narrow = async (page, label) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(300)
    assert(await noOverflow(page), `${label} desborda a ${width}`)
  }
}
const menu = (page) => page.getByRole("complementary", { name: "Menú del portal" })
const linkTexts = async (nav) => (await nav.getByRole("link").allInnerTexts()).map((t) => t.trim())
const css = (page, selector, prop) => page.locator(selector).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p).trim(), prop)
const rootVar = (page, name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim().toLowerCase(), name)
const SECCIONES_ALEX = ["Inicio", "Diario", "Gastos", "Medicación", "Indicaciones", "Turnos y médicos", "Trámites y estudios", "Hábitos y avisos", "Integrantes"]
const PESTANAS_ALEX = ["Inicio", "Medicación", "Indicaciones", "Turnos y médicos", "Trámites", "Hábitos y avisos", "Integrantes"]

try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  await login("camila"); await login("alex")

  // 1. Identidad (maqueta 25): tokens de la paleta, Montserrat en títulos, Nunito Sans de 17 px en el texto.
  {
    const { context, page } = await open(1440, "camila")
    await page.goto(`${base}/cuidado`); await ready(page); await settle(page)
    await page.getByRole("heading", { level: 1, name: "Hola, Camila" }).waitFor()
    assert.equal(await rootVar(page, "--care-bg"), "#f5f4fb")
    assert.equal(await rootVar(page, "--care-ink"), "#2a2148")
    assert.equal(await rootVar(page, "--care-line"), "#dcd9f2")
    assert.match(await rootVar(page, "--care-grad"), /#3a67cf.*#6a4fc0/)
    assert.match(await css(page, "h1", "font-family"), /Montserrat/)
    assert.match(await css(page, ".care-root", "font-family"), /Nunito Sans/)
    assert.equal(await css(page, ".care-root", "font-size"), "17px")
    assert(await page.evaluate(() => document.fonts.check("700 32px Montserrat") || [...document.fonts].some((x) => /Montserrat/.test(x.family) && x.status === "loaded")), "Montserrat no cargó")
    assert.equal(await page.locator("main").getAttribute("data-tono"), "violeta")
    assert.equal(await css(page, "main", "--sec"), "#6a4fc0")
    await shot(page, "mi-inicio"); await axe(page, "mi-inicio")
    await page.goto(`${base}/cuidado/gastos`); await ready(page); await settle(page)
    assert.equal(await page.locator("main").getAttribute("data-tono"), "indigo")
    await context.close()
    ok("Identidad: fondo Niebla, títulos Noche índigo, líneas Lila, degradé cobalto → violeta, Montserrat en títulos, Nunito Sans de 17 px y tonos de sección de la paleta")
  }

  // 2. Escritorio, persona (maqueta 23): secciones de Alex en el menú, la abierta marcada, «Inicio» solo en el inicio.
  {
    const { context, page } = await open(1440, "camila")
    await page.goto(`${base}/cuidado/${f.circleAlex}/medicacion`); await ready(page); await settle(page)
    await page.getByRole("heading", { level: 1, name: "Medicación" }).waitFor()
    const aside = menu(page)
    assert(await aside.isVisible(), "sin menú lateral")
    const alex = aside.getByRole("navigation", { name: "Lo de Alex" })
    assert.deepEqual(await linkTexts(alex), SECCIONES_ALEX)
    const med = alex.getByRole("link", { name: "Medicación", exact: true })
    assert.equal(await med.getAttribute("aria-current"), "page")
    assert.equal(await med.getAttribute("href"), `/cuidado/${f.circleAlex}/medicacion`)
    assert.equal(await alex.getByRole("link", { name: "Inicio", exact: true }).getAttribute("aria-current"), null)
    assert.deepEqual(await linkTexts(aside.getByRole("navigation", { name: "Tu espacio" })), ["Bienestar", "Para vos", "Red"])
    for (const h of await aside.getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) assert(h >= 44, `destino de ${h}px`)
    assert.equal(await page.getByRole("link", { name: /Inicio de Alex/ }).count(), 0, "queda «← Inicio de Alex» en la sección")
    assert.equal(await page.getByRole("navigation", { name: "Secciones de Alex" }).isVisible(), false, "la tira del celular se ve en escritorio")
    assert.equal(await page.locator("main").getAttribute("data-tono"), "cobalto")
    await shot(page, "medicacion"); await axe(page, "medicacion")
    await alex.getByRole("link", { name: "Turnos y médicos", exact: true }).click()
    await page.waitForURL(`**/cuidado/${f.circleAlex}/turnos`)
    await page.getByRole("heading", { level: 1, name: "Turnos y médicos" }).waitFor()
    assert.equal(await alex.getByRole("link", { name: "Turnos y médicos", exact: true }).getAttribute("aria-current"), "page")
    await page.goto(`${base}/cuidado/${f.circleAlex}`); await ready(page); await settle(page)
    assert.equal(await alex.getByRole("link", { name: "Inicio", exact: true }).getAttribute("aria-current"), "page")
    await shot(page, "persona"); await axe(page, "persona")
    await context.close()
    ok("Escritorio: secciones de Alex en el menú bajo su nombre, la abierta marcada, de Medicación a Turnos sin volver al inicio, «Inicio» marcado solo en el inicio y sin «← Inicio de Alex»")
  }

  // 3. Celular, persona (maqueta 23): tira de pestañas con la abierta marcada y a la vista.
  {
    const { context, page } = await open(390, "camila")
    await page.goto(`${base}/cuidado/${f.circleAlex}/integrantes`); await ready(page); await settle(page)
    const tabs = page.getByRole("navigation", { name: "Secciones de Alex" })
    assert(await tabs.isVisible(), "sin tira de pestañas")
    assert.deepEqual(await linkTexts(tabs), PESTANAS_ALEX)
    const cur = tabs.getByRole("link", { name: "Integrantes", exact: true })
    assert.equal(await cur.getAttribute("aria-current"), "page")
    await page.waitForTimeout(400)
    const box = await cur.boundingBox()
    assert(box && box.x >= 0 && box.x + box.width <= 390, `la pestaña abierta queda fuera de la vista (${JSON.stringify(box)})`)
    for (const h of await tabs.getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) assert(h >= 44, `pestaña de ${h}px`)
    // El foco de teclado de una pestaña se dibuja hacia adentro: la tira recorta lo que sale de su caja.
    let foco = null
    for (let i = 0; i < 20 && !foco; i++) {
      await page.keyboard.press("Tab")
      foco = await page.evaluate(() => (document.activeElement?.classList.contains("cuidado-tab") ? getComputedStyle(document.activeElement).outlineOffset : null))
    }
    assert.equal(foco, "-3px", "foco de la pestaña recortado por la tira")
    await shot(page, "integrantes"); await axe(page, "integrantes")
    await tabs.getByRole("link", { name: "Medicación", exact: true }).click()
    await page.waitForURL(`**/cuidado/${f.circleAlex}/medicacion`)
    await page.getByRole("heading", { level: 1, name: "Medicación" }).waitFor()
    assert.equal(await tabs.getByRole("link", { name: "Medicación", exact: true }).getAttribute("aria-current"), "page")
    await shot(page, "medicacion"); await axe(page, "medicacion-celular")
    await narrow(page, "medicación")
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${base}/cuidado`); await ready(page); await settle(page)
    assert.equal(await page.getByRole("navigation", { name: /^Secciones de/ }).count(), 0, "tira de pestañas en Mi inicio")
    await context.close()
    ok("Celular: tira de pestañas de Alex debajo de los nombres, con la abierta marcada y a la vista, objetivos de 44 px y sin desborde a 390 y 320 px; no aparece en Mi inicio")
  }

  // 4. «Sumar a otra persona» y «Mi perfil» dentro del marco (maqueta 24).
  {
    const { context, page } = await open(1440, "camila")
    await page.goto(`${base}/cuidado/agregar`); await ready(page); await settle(page)
    await page.getByRole("heading", { level: 1, name: "Sumar a otra persona" }).waitFor()
    assert(await menu(page).isVisible(), "Sumar sin menú lateral")
    assert.equal(await menu(page).getByRole("link", { name: "Sumar a otra persona" }).getAttribute("aria-current"), "page")
    assert.equal(await page.getByRole("link", { name: "Volver", exact: true }).count(), 0)
    const alto = await page.evaluate(() => document.documentElement.scrollHeight)
    assert(alto < 1700, `Sumar mide ${alto}px de alto (antes 2315)`)
    await shot(page, "agregar"); await axe(page, "agregar")
    await page.goto(`${base}/cuidado/perfil`); await ready(page); await settle(page)
    await page.getByRole("heading", { level: 1, name: "Mi perfil" }).waitFor()
    assert(await menu(page).isVisible(), "Mi perfil sin menú lateral")
    assert.equal(await menu(page).getByRole("link", { name: /Mi perfil/ }).getAttribute("aria-current"), "page")
    assert.equal(await page.getByRole("link", { name: "Volver", exact: true }).count(), 0)
    await shot(page, "perfil"); await axe(page, "perfil")
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`${base}/cuidado/agregar`); await ready(page); await settle(page)
    assert(await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).isVisible(), "Sumar sin barra inferior en el celular")
    await shot(page, "agregar"); await axe(page, "agregar-celular")
    await narrow(page, "sumar")
    await context.close()
    ok("«Sumar a otra persona» y «Mi perfil» con el menú, marcados en él, sin «Volver», con barra inferior en el celular y «Sumar» de menos de 1.700 px de alto en escritorio")
  }

  // 5. Primer ingreso fuera del marco, con panel de marca en escritorio (maqueta 25).
  {
    const { context, page } = await open(1440, "camila")
    await page.goto(`${base}/cuidado/bienvenida`); await page.getByRole("heading", { level: 1, name: /Hola/ }).waitFor(); await settle(page)
    assert.equal(await menu(page).count(), 0, "la bienvenida muestra el menú")
    const frase = page.getByText("Cuidamos a quienes cuidan.", { exact: true }).filter({ visible: true }).first()
    assert(await frase.isVisible(), "sin frase de marca")
    assert.match(await frase.evaluate((el) => getComputedStyle(el).fontFamily), /Lora/)
    await shot(page, "bienvenida"); await axe(page, "bienvenida")
    await page.goto(`${base}/cuidado/perfil?nuevo=1`); await page.getByRole("heading", { level: 1 }).first().waitFor(); await settle(page)
    assert.equal(await menu(page).count(), 0, "el perfil del primer ingreso muestra el menú")
    await shot(page, "perfil-nuevo"); await axe(page, "perfil-nuevo")
    await page.goto(`${base}/cuidado/bienvenida`); await page.getByRole("heading", { level: 1, name: /Hola/ }).waitFor()
    await narrow(page, "bienvenida")
    await shot(page, "bienvenida")
    await context.close()
    ok("Bienvenida y perfil del primer ingreso fuera del marco; en escritorio, panel de marca con la frase en Lora; sin desborde a 390 y 320 px")
  }

  // 5b. Los títulos del portal van en Montserrat, pero las etiquetas en mayúsculas espaciadas conservan su espaciado.
  {
    const { context, page } = await open(1440)
    await page.goto(`${base}/login/cuidado/conoce`)
    const etiqueta = page.locator("h2.cuidado-brand").first()
    await etiqueta.waitFor()
    assert(parseFloat(await etiqueta.evaluate((el) => getComputedStyle(el).letterSpacing)) > 1, "etiqueta en mayúsculas sin su espaciado")
    await context.close()
    ok("Las etiquetas en mayúsculas («Lo que Bata Gris hace por vos») conservan su espaciado")
  }

  // 6. Persona titular: su propio bloque con sus secciones.
  {
    const { context, page } = await open(1440, "alex")
    await page.goto(`${base}/cuidado`); await ready(page); await settle(page)
    const yo = menu(page).getByRole("navigation", { name: "Lo tuyo" })
    assert.deepEqual(await linkTexts(yo), SECCIONES_ALEX)
    assert.equal(await yo.getByRole("link", { name: "Medicación", exact: true }).getAttribute("href"), `/cuidado/${f.circleAlex}/medicacion`)
    assert.equal(await yo.getByRole("link", { name: "Inicio", exact: true }).getAttribute("aria-current"), "page")
    await shot(page, "titular"); await axe(page, "titular")
    await context.close()
    ok("Persona titular: «Lo tuyo» en el menú con sus secciones")
  }

  assert.deepEqual(errors, [], `errores de página: ${errors.join(" | ")}`)
  passed = true
} finally {
  await browser?.close()
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, audits, errors }, null, 2))
  console.log(passed ? `L9: ${checks.length} comprobaciones correctas, ${audits.length} auditorías sin infracciones` : "L9: FALLÓ")
}
