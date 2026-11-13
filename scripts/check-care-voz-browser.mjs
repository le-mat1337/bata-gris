// C3 (minuta UX del 29/10, ADR-039): «Cargar por voz» de gastos y turnos y «Escuchar mi día», contra el build local del
// cuidado con el proveedor simulado de CU-05: node scripts/serve-care-local.mjs start --assist-fixture --port=3126.
// Micrófono falso de Chromium con un tono; el proveedor simulado devuelve la transcripción y la salida del escenario
// (/tmp/cu05-provider-scenario.json). Lectura en voz alta interceptada. Cuenta ficticia Camila; borra lo que guarda.
// Uso: npm run test:care:voz:browser [-- --out=<dir>]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { load } from "./lib/load-ts.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const base = process.env.CARE_BASE || "http://127.0.0.1:3126"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-16/capturas"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const A = f.circleAlex
// ADR-042: fechaCorta recibe { t, locale } primero; esta suite corre en español.
const vozTs = load("lib/care/voz.ts")
const { translator } = load("lib/i18n/translator.ts")
const v = { ...vozTs, fechaCorta: (...a) => vozTs.fechaCorta({ t: translator("es-AR", "careExpenses"), locale: "es-AR" }, ...a) }
const h = load("lib/care/hoy.ts")
const zona = "America/Argentina/Buenos_Aires"
const hoy = new Date().toLocaleDateString("en-CA", { timeZone: zona })
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const scenario = (value) => fs.writeFileSync("/tmp/cu05-provider-scenario.json", JSON.stringify(value))
// Cada corrida usa seis operaciones de asistencia y el tope es de 30 por hora por cuenta: al empezar se borran de la
// base local solo las de gastos y turnos dictados de Camila (no tienen procedencia ni resultados que conservar).
const DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const limpiarOperaciones = () => {
  const r = spawnSync("psql", [DB, "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", `delete from public.care_assist_operations where actor_id='${f.accounts.camila.id}' and context->>'form' in ('expense','appointment') and state<>'processing'`], { encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
}
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
const enDos = DIAS[new Date(`${h.sumarDias(hoy, 2)}T12:00:00Z`).getUTCDay()]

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
async function borrar(page, kind, cond) {
  for (const it of (await api(page, "GET", `/api/care/circles/${A}/items?kind=${kind}`)).items)
    if (cond(it.data)) await api(page, "POST", `/api/care/circles/${A}/items`, { id: it.id, kind, expectedVersion: it.version, delete: true, data: null })
}
// Grabar con el micrófono falso, detener, enviar y usar la transcripción (CU-05); después la propuesta de C3.
async function dictar(page, panel) {
  await panel.getByRole("button", { name: /Empezar a dictar/ }).click()
  // Se cuenta desde que la grabación empezó (como en CU-05): el permiso y el procesador de audio tardan.
  await panel.getByRole("button", { name: /^Detener dictado/ }).waitFor()
  await page.waitForTimeout(1500)
  await panel.getByRole("button", { name: /^Detener dictado/ }).click()
  await panel.getByRole("button", { name: "Enviar audio a transcribir" }).click()
  await panel.getByRole("heading", { name: "Transcripción para revisar" }).waitFor()
  await panel.getByRole("button", { name: "Usar esta transcripción" }).click()
  await panel.getByText("Entendí esto. ¿Lo guardo?").waitFor()
}

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: "es-AR", timezoneId: zona, serviceWorkers: "block", permissions: ["microphone"] })
  await ctx.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  await ctx.addInitScript(() => {
    window.dichos = []
    window.SpeechRecognition = window.webkitSpeechRecognition = class { constructor() { throw Error("Sin reconocimiento del navegador") } }
    let timer, u
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(text) { this.text = text } } })
    Object.defineProperty(window, "speechSynthesis", { value: {
      getVoices: () => [{ name: "C3 AR", lang: "es-AR", localService: true }],
      addEventListener() {}, removeEventListener() {},
      speak(x) { u = x; window.dichos.push(x.text); timer = setTimeout(() => u?.onend?.(), 20) },
      cancel() { clearTimeout(timer); u = null }, pause() {}, resume() {},
    } })
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(30000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  // El primer ingreso tras arrancar el servidor local a veces termina en «No se pudo comprobar la cuenta»: un reintento.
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
  await borrar(page, "gasto", (d) => d.descripcion === "Farmacia C3")
  await borrar(page, "turno", (d) => d.especialidad === "Cardiología C3")
  limpiarOperaciones()

  // 1. Gasto dictado: lo entendido a la vista y en voz alta, «Sí, guardar» y queda en la lista.
  {
    scenario({ transcript: "Gasté cinco mil pesos en la farmacia en los remedios de mamá", output: { text: "Gasté cinco mil pesos en la farmacia en los remedios de mamá", gasto: { monto: 5000, categoria: "medicacion", descripcion: "Farmacia C3", frecuencia: "unico", fecha: null, diaRelativo: "hoy", diaMes: null, moneda: null }, warnings: [] } })
    await page.goto(`${base}/cuidado/${A}/gastos`)
    await page.getByRole("button", { name: "Cargar por voz" }).click()
    const panel = page.getByRole("region", { name: "Cargar por voz" })
    await panel.getByText("Hablá, yo lo anoto.").waitFor()
    await dictar(page, panel)
    const tarjeta = panel.getByRole("group", { name: "Nuevo gasto · Alex" })
    for (const t of ["$5.000", "Medicación", "Farmacia C3", v.fechaCorta(hoy, hoy)]) await tarjeta.getByText(t, { exact: true }).waitFor()
    await panel.getByRole("button", { name: "Escuchar lo que entendí" }).click()
    await page.waitForFunction(() => window.dichos.some((t) => t.includes("¿Lo guardo?")))
    const dicho = (await page.evaluate(() => window.dichos.join(" "))).replace(/\s+/g, " ")
    assert.match(dicho, /Nuevo gasto de Alex\. Monto: 5\.000 pesos argentinos\./)
    await shots(page, "voz-gasto")
    await panel.getByRole("button", { name: "Sí, guardar" }).click()
    await page.getByRole("status").filter({ hasText: "Gasto guardado" }).waitFor()
    const items = (await api(page, "GET", `/api/care/circles/${A}/items?kind=gasto`)).items.filter((i) => i.data.descripcion === "Farmacia C3")
    assert.equal(items.length, 1)
    assert.deepEqual([items[0].data.monto, items[0].data.categoria, items[0].data.fecha, items[0].data.frecuencia], [5000, "medicacion", hoy, "unico"])
    ok("Gasto por voz: «Entendí esto. ¿Lo guardo?» con monto, categoría, detalle y fecha; «Escuchar» lee la propuesta; «Sí, guardar» lo guarda con la fecha de hoy")
  }

  // 1b. Revisión final: si se corta la red al pedir que entienda, el aviso es claro, advierte que el pedido pudo
  // procesarse y «Volver a intentar» comprueba el mismo pedido antes de enviar otro (sin volver a dictar).
  {
    scenario({ transcript: "Gasté cinco mil pesos en la farmacia", output: { text: "Gasté cinco mil pesos en la farmacia", gasto: { monto: 5000, categoria: "medicacion", descripcion: "Farmacia C3", frecuencia: "unico", fecha: null, diaRelativo: "hoy", diaMes: null, moneda: null }, warnings: [] } })
    await page.goto(`${base}/cuidado/${A}/gastos`)
    await page.getByRole("button", { name: "Cargar por voz" }).click()
    const panel = page.getByRole("region", { name: "Cargar por voz" })
    await panel.getByRole("button", { name: /Empezar a dictar/ }).click()
    await panel.getByRole("button", { name: /^Detener dictado/ }).waitFor()
    await page.waitForTimeout(1500)
    await panel.getByRole("button", { name: /^Detener dictado/ }).click()
    await panel.getByRole("button", { name: "Enviar audio a transcribir" }).click()
    await panel.getByRole("heading", { name: "Transcripción para revisar" }).waitFor()
    let cortada = false
    const ruta = `**/api/care/circles/${A}/assistance`
    await page.route(ruta, (r) => {
      if (!cortada && r.request().method() === "POST" && (r.request().postData() || "").includes('"structure"')) { cortada = true; return r.abort() }
      return r.continue()
    })
    await panel.getByRole("button", { name: "Usar esta transcripción" }).click()
    const aviso = panel.getByRole("alert").filter({ hasText: "Puede que el pedido se haya procesado igual." })
    await aviso.waitFor()
    assert.doesNotMatch(await aviso.innerText(), /fetch|Unexpected|token/i)
    await page.unroute(ruta)
    await panel.getByRole("button", { name: "Volver a intentar" }).click()
    await panel.getByText("Entendí esto. ¿Lo guardo?").waitFor()
    await panel.getByRole("button", { name: "Cerrar" }).click()
    ok("Si se corta la red al entender: aviso en castellano que advierte que el pedido pudo procesarse, y «Volver a intentar» llega a la propuesta sin volver a dictar")
  }

  // 2. Sin monto: «Sí, guardar» no guarda y explica; «Corregir» abre el formulario con lo entendido.
  {
    scenario({ transcript: "Pagué el remís para ir al hospital", output: { text: "Pagué el remís para ir al hospital", gasto: { monto: null, categoria: "traslados", descripcion: "Remís", frecuencia: null, fecha: null, diaRelativo: null, diaMes: null, moneda: null }, warnings: ["No dijiste cuánto pagaste."] } })
    await page.goto(`${base}/cuidado/${A}/gastos`)
    await page.getByRole("button", { name: "Cargar por voz" }).click()
    const panel = page.getByRole("region", { name: "Cargar por voz" })
    await dictar(page, panel)
    await panel.getByText("Para guardar falta el monto. Tocá «Corregir».").waitFor()
    assert.equal(await panel.getByRole("button", { name: "Sí, guardar" }).isDisabled(), true)
    await panel.getByText("No dijiste cuánto pagaste.").waitFor()
    await panel.getByRole("button", { name: "Corregir" }).click()
    await page.getByRole("heading", { level: 1, name: "Nuevo gasto" }).waitFor()
    assert.equal(await page.getByRole("button", { name: "Traslados", exact: true }).getAttribute("aria-pressed"), "true")
    await page.getByRole("button", { name: "Cancelar" }).first().click()
    ok("Sin monto: «Sí, guardar» queda deshabilitado con la explicación y la advertencia del proveedor; «Corregir» abre «Nuevo gasto» con la categoría entendida")
  }

  // 3. Turno dictado con día de la semana y hora.
  {
    scenario({ transcript: `Turno con el cardiólogo el ${enDos} a las tres y media de la tarde`, output: { text: `Turno con el cardiólogo el ${enDos} a las tres y media de la tarde`, turno: { medico: null, especialidad: "Cardiología C3", fecha: null, diaRelativo: null, diaSemana: enDos, diaMes: null, hora: "15:30" }, warnings: [] } })
    await page.goto(`${base}/cuidado/${A}/turnos`)
    await page.getByRole("button", { name: "Cargar por voz" }).click()
    const panel = page.getByRole("region", { name: "Cargar por voz" })
    await dictar(page, panel)
    const tarjeta = panel.getByRole("group", { name: "Nuevo turno · Alex" })
    for (const t of ["Cardiología C3", v.fechaCorta(h.sumarDias(hoy, 2), hoy), "15:30"]) await tarjeta.getByText(t, { exact: true }).waitFor()
    await panel.getByRole("button", { name: "Sí, guardar" }).click()
    await page.getByRole("status").filter({ hasText: "Turno guardado" }).waitFor()
    const t = (await api(page, "GET", `/api/care/circles/${A}/items?kind=turno`)).items.find((i) => i.data.especialidad === "Cardiología C3")
    assert.deepEqual([t?.data.medico, t?.data.fecha, t?.data.hora], ["Cardiología C3", h.sumarDias(hoy, 2), "15:30"])
    await shots(page, "voz-turno")
    ok(`Turno por voz: «el ${enDos}» queda en ${h.sumarDias(hoy, 2)}, con la hora y la especialidad como nombre; «Sí, guardar» lo guarda`)
  }

  // 4. «Escuchar mi día» en «Tu día de hoy».
  {
    await page.goto(`${base}/cuidado/hoy`)
    await page.evaluate(() => (window.dichos = []))
    await page.getByRole("button", { name: "Escuchar mi día" }).click()
    await page.waitForFunction(() => window.dichos.some((t) => /cosas? para hoy/.test(t)))
    // Una sola lectura: el conteo y, a continuación, los grupos con sus filas.
    await page.waitForFunction(() => /Turnos de hoy|Vence pronto|Medicación y hábitos|Quedaron sin confirmar/.test(window.dichos.join(" ")), null, { timeout: 10000 })
    ok("«Escuchar mi día» lee el conteo y los grupos de «Tu día de hoy» con la voz local")
  }

  // 4b. Revisión final: si no se pudo consultar a una persona, «Escuchar mi día» lo dice y nunca «nada para tildar».
  {
    await ctx.route(/\/api\/care\/circles\/[^/]+\/items\?/, (r) => (r.request().method() === "GET" ? r.fulfill({ json: { status: 200, items: [] } }) : r.continue()))
    await ctx.route(/\/api\/care\/circles\/[^/]+\/follow-up(\?.*)?$/, (r) => (r.request().method() === "GET" ? r.fulfill({ json: { schedules: [], next: null } }) : r.continue()))
    await ctx.route(new RegExp(`/api/care/circles/${f.circleSol}/items\\?`), (r) => r.fulfill({ status: 503, json: { error: "No disponible" } }))
    await page.goto(`${base}/cuidado/hoy`)
    await page.evaluate(() => (window.dichos = []))
    await page.getByRole("button", { name: "Escuchar mi día" }).click()
    await page.waitForFunction(() => window.dichos.length > 0)
    const dicho = (await page.evaluate(() => window.dichos.join(" "))).replace(/\s+/g, " ")
    assert.match(dicho, /No pudimos consultar todo lo de hoy/)
    assert.doesNotMatch(dicho, /nada para tildar/)
    await ctx.unrouteAll()
    await ctx.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
    ok("Si falla la consulta de una persona, «Escuchar mi día» lo dice primero y no dice que no hay nada para tildar")
  }

  await borrar(page, "gasto", (d) => d.descripcion === "Farmacia C3")
  await borrar(page, "turno", (d) => d.especialidad === "Cardiología C3")
  await ctx.close()
  assert.deepEqual(errors, [], errors.join(" | "))
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-voz-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser.close()
}
