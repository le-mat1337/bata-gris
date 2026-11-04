// C4 (minuta UX del 29/10, ADR-040): gastos en la moneda de cada país, contra el build local del cuidado con el
// proveedor simulado de CU-05 (node scripts/serve-care-local.mjs start --assist-fixture --port=3126). Cuenta ficticia
// Camila: cambia su país y su moneda por la API y por el perfil, carga gastos «C4» en Alex y al terminar deja su perfil
// como estaba y borra lo que cargó. Uso: npm run test:care:monedas:browser [-- --out=<dir>]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const base = process.env.CARE_BASE || "http://127.0.0.1:3126"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-17/capturas"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const A = f.circleAlex
const zona = "America/Argentina/Buenos_Aires"
const hoy = new Date().toLocaleDateString("en-CA", { timeZone: zona })
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const scenario = (value) => fs.writeFileSync("/tmp/cu05-provider-scenario.json", JSON.stringify(value))
const limpiarOperaciones = () => {
  const r = spawnSync("psql", ["postgresql://postgres:postgres@127.0.0.1:55322/postgres", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", `delete from public.care_assist_operations where actor_id='${f.accounts.camila.id}' and context->>'form' in ('expense','appointment') and state<>'processing'`], { encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
}

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${process.cwd()}/docs/cuidador/evidence/cu-05/fixtures/injected-tone.wav`] })
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map((x) => ({ id: x.id, targets: x.nodes.slice(0, 3).map((n) => n.target.join(" ")) })))
  audits.push({ page: label, width: page.viewportSize().width, violations: r })
  assert.deepEqual(r, [], `${label}: ${JSON.stringify(r)}`)
}
async function shots(page, name) {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(300)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} desborda a ${width}`)
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true })
    await axe(page, name)
  }
  await page.setViewportSize({ width: 390, height: 900 })
}
const api = async (page, method, path, data) => {
  const r = await page.request.fetch(base + path, { method, data, headers: { origin: base } })
  assert(r.ok(), `${method} ${path}: ${r.status()} ${await r.text()}`)
  return r.json()
}
async function perfil(page, cambios) {
  const p = await api(page, "GET", "/api/care/profile")
  await api(page, "PUT", "/api/care/profile", { expectedVersion: p.version, data: { ...p.data, ...cambios } })
}
const gastos = async (page) => (await api(page, "GET", `/api/care/circles/${A}/items?kind=gasto`)).items
async function borrarC4(page) {
  for (const it of await gastos(page)) if (/C4$/.test(String(it.data.descripcion ?? ""))) await api(page, "POST", `/api/care/circles/${A}/items`, { id: it.id, kind: "gasto", expectedVersion: it.version, delete: true, data: null })
}
const fila = (page, texto) => page.locator("#gastos-card-movs li").filter({ hasText: texto })

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "es-AR", timezoneId: zona, serviceWorkers: "block", permissions: ["microphone"] })
  await ctx.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  await ctx.addInitScript(() => {
    window.SpeechRecognition = window.webkitSpeechRecognition = class { constructor() { throw Error("Sin reconocimiento del navegador") } }
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(text) { this.text = text } } })
    Object.defineProperty(window, "speechSynthesis", { value: { getVoices: () => [{ name: "C4 AR", lang: "es-AR", localService: true }], addEventListener() {}, removeEventListener() {}, speak(u) { setTimeout(() => u.onend?.(), 20) }, cancel() {}, pause() {}, resume() {} } })
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(30000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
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
  const original = (await api(page, "GET", "/api/care/profile")).data
  await borrarC4(page)
  limpiarOperaciones()

  // 1. Cuenta en Uruguay: el gasto nuevo en pesos uruguayos, con su formato; uno anterior a C4 sigue en pesos argentinos
  //    y los totales se suman por moneda.
  {
    await perfil(page, { pais: "Uruguay", moneda: null })
    await api(page, "POST", `/api/care/circles/${A}/items`, { id: randomUUID(), kind: "gasto", expectedVersion: 0, delete: false, data: { categoria: "cuidado", monto: 800, frecuencia: "unico", descripcion: "Viejo C4", telefono: "", nota: "", fecha: hoy } })
    await page.goto(`${base}/cuidado/${A}/gastos`)
    await page.getByRole("button", { name: "Agregar gasto" }).click()
    await page.getByRole("button", { name: "Cuidado", exact: true }).click()
    await page.getByLabel("Monto en pesos uruguayos").fill("1.500")
    await page.getByText("En pesos uruguayos: los centavos van después de la coma.").waitFor()
    await page.getByLabel(/Descripción|Detalle/).first().fill("Pañales C4")
    await page.getByRole("button", { name: /^Guardar/ }).click()
    await fila(page, "Pañales C4").getByText("$U 1.500", { exact: true }).waitFor()
    await fila(page, "Viejo C4").getByText("$800", { exact: true }).waitFor()
    const total = await page.locator("#gastos-total-disp").innerText()
    assert(total.includes("$U 1.500") && total.includes(" + "), `total: ${total}`)
    assert.match(await page.locator("#gtile-cuidado").innerText(), /\$U 1\.500/)
    const nuevo = (await gastos(page)).find((i) => i.data.descripcion === "Pañales C4")
    assert.deepEqual([nuevo?.data.moneda, nuevo?.data.monto], ["UYU", 1500])
    await shots(page, "gastos-dos-monedas")
    ok("Cuenta en Uruguay: «Monto en pesos uruguayos», el gasto se guarda en UYU y se ve «$U 1.500»; el anterior a C4 sigue en pesos («$800») y el total y «Por categoría» suman por moneda")
  }

  // 2. Moneda elegida en el perfil: dólares, con el punto para los centavos.
  {
    await page.goto(`${base}/cuidado/perfil`)
    await page.getByLabel("Moneda de tus gastos").selectOption({ label: "dólares (US$)" })
    await page.getByRole("button", { name: "Continuar" }).click()
    await page.getByRole("button", { name: "Guardar", exact: true }).click()
    await page.waitForURL(`${base}/cuidado`)
    assert.equal((await api(page, "GET", "/api/care/profile")).data.moneda, "USD")
    await page.goto(`${base}/cuidado/${A}/gastos`)
    await page.getByRole("button", { name: "Agregar gasto" }).click()
    await page.getByRole("button", { name: "Medicación", exact: true }).click()
    await page.getByLabel("Monto en dólares").fill("12.50")
    await page.getByLabel(/Descripción|Detalle/).first().fill("Remedio C4")
    await page.getByRole("button", { name: /^Guardar/ }).click()
    await fila(page, "Remedio C4").getByText("US$ 12.5", { exact: true }).waitFor()
    const r = (await gastos(page)).find((i) => i.data.descripcion === "Remedio C4")
    assert.deepEqual([r?.data.moneda, r?.data.monto], ["USD", 12.5])
    ok("«Moneda de tus gastos» en el perfil manda sobre el país: el gasto va en dólares y «12.50» se lee con el punto como centavos")
  }

  // 3. Voz: un gasto dictado en dólares con la cuenta en pesos pregunta en qué moneda guardarlo.
  {
    await perfil(page, { pais: "Argentina", moneda: null })
    scenario({ transcript: "Pagué cincuenta dólares de un remedio importado", output: { text: "Pagué cincuenta dólares de un remedio importado", gasto: { monto: 50, categoria: "medicacion", descripcion: "Importado C4", frecuencia: "unico", fecha: null, diaRelativo: null, diaMes: null, moneda: "USD" }, warnings: [] } })
    await page.goto(`${base}/cuidado/${A}/gastos`)
    await page.getByRole("button", { name: "Cargar por voz" }).click()
    const panel = page.getByRole("region", { name: "Cargar por voz" })
    await panel.getByRole("button", { name: /Empezar a dictar/ }).click()
    await panel.getByRole("button", { name: /^Detener dictado/ }).waitFor()
    await page.waitForTimeout(1500)
    await panel.getByRole("button", { name: /^Detener dictado/ }).click()
    await panel.getByRole("button", { name: "Enviar audio a transcribir" }).click()
    await panel.getByRole("heading", { name: "Transcripción para revisar" }).waitFor()
    await panel.getByRole("button", { name: "Usar esta transcripción" }).click()
    const pregunta = panel.getByRole("radiogroup", { name: "¿En qué moneda lo guardo?" })
    await pregunta.waitFor()
    assert.equal(await panel.getByRole("button", { name: "Sí, guardar" }).isDisabled(), true, "no guarda sin elegir la moneda")
    await shots(page, "voz-moneda")
    await pregunta.getByRole("radio", { name: /dólares/ }).check()
    await panel.getByRole("button", { name: "Sí, guardar" }).click()
    await page.getByRole("status").filter({ hasText: "Gasto guardado" }).waitFor()
    const r = (await gastos(page)).find((i) => i.data.descripcion === "Importado C4")
    assert.deepEqual([r?.data.moneda, r?.data.monto], ["USD", 50])
    ok("Voz: «cincuenta dólares» con la cuenta en pesos pregunta «¿En qué moneda lo guardo?»; sin elegir no guarda; elegido, queda en dólares")
  }

  // 4. Revisión final: si el perfil no se puede leer, no se sabe la moneda de la cuenta. No se carga un gasto nuevo (ni
  //    por voz) hasta reintentar, en vez de suponer pesos argentinos: la moneda de un gasto no se cambia después.
  {
    await perfil(page, { pais: "Uruguay", moneda: null })
    await page.route("**/api/care/profile", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Simulado" }) }))
    await page.goto(`${base}/cuidado/${A}/gastos`)
    const aviso = page.getByRole("alert").filter({ hasText: "No pudimos consultar en qué moneda" })
    await aviso.waitFor()
    assert.equal(await page.getByRole("button", { name: "Agregar gasto" }).isDisabled(), true, "no carga un gasto sin saber la moneda")
    assert.equal(await page.getByRole("button", { name: "Cargar por voz" }).isDisabled(), true, "ni por voz")
    await page.unroute("**/api/care/profile")
    await aviso.getByRole("button", { name: "Reintentar" }).click()
    await aviso.waitFor({ state: "detached" })
    await page.getByRole("button", { name: "Agregar gasto" }).click()
    await page.getByLabel("Monto en pesos uruguayos").waitFor()
    ok("Si el perfil no responde, «Agregar gasto» y «Cargar por voz» esperan con «No pudimos consultar en qué moneda…» y «Reintentar»; al reintentar, el gasto va en pesos uruguayos")
  }

  await borrarC4(page)
  await perfil(page, { pais: original.pais ?? null, moneda: original.moneda ?? null })
  await ctx.close()
  assert.deepEqual(errors, [], errors.join(" | "))
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-monedas-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser.close()
}
