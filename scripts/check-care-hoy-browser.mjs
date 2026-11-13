// C1 (minuta UX del 29/10, ADR-037): inicio de la cuidadora con lo urgente primero, «Tu día de hoy» y un color por
// persona, contra el build de producción local del cuidado (127.0.0.1:3125, scripts/serve-care-local.mjs). Usa las
// cuentas ficticias de fixtures-locales.mjs (Camila cuida a Alex y a Sol). Escribe solo en la base local, por la API y
// como Camila: turnos y trámites «C1» que borra al terminar, y una indicación «Caminata C1 de prueba» con seguimiento
// diario en Sol que reusa entre corridas (registra y retira su ocasión de hoy). Va en Sol y no en Alex porque L7 abre
// un aviso sobre la primera organización de Alex. El estado vacío se prueba con
// respuestas vacías interceptadas en el navegador. Uso: npm run test:care:hoy:browser [-- --out=<dir>]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { load } from "./lib/load-ts.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-14/capturas"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const A = f.circleAlex, S = f.circleSol
const h = load("lib/care/hoy.ts")
// ADR-042: los textos de lib/care/hoy.ts reciben el traductor y el idioma.
const tHoy = load("lib/i18n/translator.ts").translator("es-AR", "careToday")
const tonos = load("lib/care/personas.ts")
const zona = "America/Argentina/Buenos_Aires"
const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("en-CA", { timeZone: zona }) }
const hoy = dia(0)
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
let browser, state
// C-08 (regla de L7): nada de puntajes, porcentajes ni rachas en el inicio ni en «Hoy».
const FORBIDDEN = /adherencia|racha de|d[ií]as seguidos|puntaje|score|\/ ?100\b|\d+ ?%/i
const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`
const HABITO = "Caminata C1 de prueba"
// C1_SOLO=errores,espera,dia,principal corre solo esas secciones (la 1 corre siempre).
const solo = process.env.C1_SOLO?.split(",")
const corre = (s) => !solo || solo.includes(s)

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
const shot = async (page, name) => {
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150)
  await page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png`, fullPage: true })
}
async function shots(page, name) {
  const start = page.viewportSize()
  await shot(page, name); await axe(page, name)
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(400)
  await shot(page, name); await axe(page, name)
  await page.setViewportSize(start); await page.waitForTimeout(250)
}
async function narrow(page, label) {
  const start = page.viewportSize()
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(300)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} desborda a ${width}`)
  }
  await page.setViewportSize(start)
}
const ready = (page) => page.getByRole("navigation", { name: "Personas" }).waitFor()
const goto = async (page, path) => { await page.goto(base + path); await ready(page) }
const h2s = (page) => page.locator("main h2").allInnerTexts()
const enOrden = (lista, esperados, label) => {
  const pos = esperados.map((e) => lista.findIndex((t) => t.trim() === e))
  assert(pos.every((p) => p >= 0) && pos.every((p, i) => i === 0 || p > pos[i - 1]), `${label}: ${JSON.stringify(lista)}`)
}
const conteo = async (page, region) => {
  const t = await region.getByText(/\d+ cosas? para hoy · \d+ hechas?/).first().innerText()
  const [, total, hechas] = t.match(/(\d+) cosas? para hoy · (\d+) hechas?/)
  return { total: Number(total), hechas: Number(hechas) }
}
const filas = (region) => region.getByRole("listitem").allInnerTexts().then((xs) => xs.map((x) => x.replace(/\s+/g, " ").trim()))
const punto = (region, texto) => region.getByRole("listitem").filter({ hasText: texto }).first().locator("[data-punto]").evaluate((e) => getComputedStyle(e).backgroundColor)

// Escrituras por la API, como Camila (mismas validaciones y RLS que la interfaz).
const api = async (page, method, url, data) => {
  const r = await page.request.fetch(base + url, { method, data })
  assert(r.ok(), `${method} ${url}: ${r.status()} ${await r.text()}`)
  return r.json()
}
const items = (page, circle, kind) => api(page, "GET", `/api/care/circles/${circle}/items?kind=${kind}`).then((d) => d.items)
const crear = (page, circle, kind, data) => api(page, "POST", `/api/care/circles/${circle}/items`, { id: randomUUID(), kind, expectedVersion: 0, delete: false, data })
async function limpiar(page) {
  for (const circle of [A, S])
    for (const kind of ["turno", "tramite"])
      for (const it of await items(page, circle, kind))
        if (/C1\b/.test(String(it.data.nombre ?? it.data.especialidad ?? "")))
          await api(page, "POST", `/api/care/circles/${circle}/items`, { id: it.id, kind, expectedVersion: it.version, delete: true, data: null })
}
async function asegurarHabito(page) {
  const lista = await api(page, "GET", `/api/care/circles/${S}/instructions`)
  let ins = lista.instructions.find((i) => i.current?.content?.receivedText === HABITO)
  const post = (url, body) => api(page, "POST", `/api/care/circles/${S}${url}`, body)
  if (!ins) {
    const id = randomUUID()
    await post("/instructions", { operationId: randomUUID(), instructionId: id, expectedVersion: 0, action: "create", reviewed: true, attachmentId: null, reason: null, content: { kind: "general", receivedText: HABITO, source: null, indicationDate: dia(-1), professional: "Dra. Ficticia", note: null, medication: null } })
    ins = { id }
  }
  const seg = await api(page, "GET", `/api/care/circles/${S}/follow-up`)
  if (!seg.schedules.some((s) => s.instructionId === ins.id && !s.closedAt))
    await post("/follow-up", { action: "activate", operationId: randomUUID(), scheduleId: randomUUID(), instructionId: ins.id, sourceVersion: 1, expectedVersion: 0, reviewed: true, config: { zone: zona, start: dia(-1), end: null, mode: "daily", slots: [{ label: "Diaria", time: null }], weekdays: [], hours: null, anchor: null }, key: null, outcome: null, precision: null, date: null, at: null, note: null })
}
const tramite = (nombre, fecha) => ({ tipo: "tramite", subtipo: "", indicacion: "", nombre, fecha, frecuencia: "unico", destNom: "", destTel: "", destMail: "", marcas: [] })
const turno = (especialidad, fecha, hora) => ({ medico: "Dra. Prueba", especialidad, fecha, hora })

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
    await limpiar(page)
    await asegurarHabito(page)
    await context.close()
  }

  // 1. Sin nada para hoy, nada que venza ni turnos: una sola tarjeta tranquila, y «Hoy» lo dice con la mascota.
  {
    const { context, page } = await open(390)
    await context.route(/\/api\/care\/circles\/[^/]+\/items\?/, (r) => (r.request().method() === "GET" ? r.fulfill({ json: { status: 200, items: [] } }) : r.continue()))
    await context.route(/\/api\/care\/circles\/[^/]+\/follow-up(\?.*)?$/, (r) => (r.request().method() === "GET" ? r.fulfill({ json: { schedules: [], next: null } }) : r.continue()))
    await goto(page, "/cuidado")
    await page.getByRole("heading", { name: "Todo tranquilo por ahora" }).waitFor()
    await page.getByText("No hay nada para hoy, nada que venza ni turnos en los próximos 7 días.").waitFor()
    for (const t of ["Por vencer", "Turnos próximos"]) assert.equal(await page.getByRole("heading", { name: t, exact: true }).count(), 0, t)
    await shots(page, "inicio-tranquilo")
    await goto(page, "/cuidado/hoy")
    await page.getByText("Hoy no tenés nada para tildar.").waitFor()
    assert(await page.locator("main img[src*='mascota']").count(), "«Hoy» vacío con la mascota")
    await context.close()
    ok("Sin nada urgente, el inicio muestra una sola tarjeta «Todo tranquilo por ahora» y «Hoy» dice que no hay nada para tildar")
  }

  // 1b. Revisión final: si no se pudo consultar a una persona, nunca «Todo tranquilo» ni «nada para tildar»; el
  // inicio avisa también cuando falla el seguimiento (la medicación), no solo los turnos y trámites.
  if (corre("errores")) {
    const { context, page } = await open(390)
    await context.route(/\/api\/care\/circles\/[^/]+\/items\?/, (r) => (r.request().method() === "GET" ? r.fulfill({ json: { status: 200, items: [] } }) : r.continue()))
    await context.route(/\/api\/care\/circles\/[^/]+\/follow-up(\?.*)?$/, (r) => (r.request().method() === "GET" ? r.fulfill({ json: { schedules: [], next: null } }) : r.continue()))
    await context.route(new RegExp(`/api/care/circles/${S}/items\\?`), (r) => r.fulfill({ status: 503, json: { error: "No disponible" } }))
    await context.route(new RegExp(`/api/care/circles/${A}/follow-up(\\?.*)?$`), (r) => r.fulfill({ status: 500, json: { error: "No disponible" } }))
    await goto(page, "/cuidado")
    await page.getByRole("alert").filter({ hasText: "No pudimos consultar los turnos y trámites de Sol." }).waitFor()
    await page.getByRole("alert").filter({ hasText: "No pudimos consultar la medicación y los hábitos de Alex." }).waitFor()
    await page.getByRole("region", { name: "Tu día de hoy" }).getByText("No pudimos contar todo lo de hoy.").waitFor()
    assert.equal(await page.getByText("Todo tranquilo por ahora").count(), 0, "«Todo tranquilo» con datos sin consultar")
    await goto(page, "/cuidado/hoy")
    await page.getByRole("alert").filter({ hasText: "No pudimos consultar los turnos y trámites de Sol." }).waitFor()
    await page.getByRole("region", { name: "Medicación y hábitos" }).getByRole("alert").waitFor()
    assert.equal(await page.getByText("Hoy no tenés nada para tildar.").count(), 0, "«nada para tildar» con datos sin consultar")
    await context.close()
    ok("Si falla la consulta de una persona (turnos y trámites, o medicación), el inicio y «Hoy» lo avisan y no dicen «Todo tranquilo» ni «nada para tildar»")
  }

  // 1c. Revisión final: una conexión colgada no deja el esqueleto para siempre (tiempo límite de las lecturas).
  if (corre("espera")) {
    const { context, page } = await open(390)
    await context.route(new RegExp(`/api/care/circles/${S}/items\\?`), () => {})
    await goto(page, "/cuidado")
    await page.getByRole("alert").filter({ hasText: "No pudimos consultar los turnos y trámites de Sol." }).waitFor({ timeout: 30000 })
    await page.getByRole("region", { name: "Tu día de hoy" }).getByText("No pudimos contar todo lo de hoy.").waitFor()
    await context.close()
    ok("Una lectura colgada termina en el aviso de error con «Reintentar», sin esqueleto para siempre")
  }

  // 1d. Revisión final: la plataforma instalada puede quedar abierta de un día para otro; al volver, el día cambia.
  if (corre("dia")) {
    const { context, page } = await open(390)
    await goto(page, "/cuidado")
    await page.getByText(h.fechaLarga(hoy, tHoy, "es-AR"), { exact: true }).waitFor()
    await page.clock.setFixedTime(new Date(`${dia(1)}T08:00:00-03:00`))
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")))
    await page.getByText(h.fechaLarga(dia(1), tHoy, "es-AR"), { exact: true }).waitFor({ timeout: 10000 })
    await context.close()
    ok("Al volver a la plataforma otro día, el inicio pasa al día nuevo y recarga")
  }

  if (corre("principal")) {
  // Datos del día: lo que había antes (el hábito) y lo que suma la prueba.
  const { context, page } = await open(390)
  await goto(page, "/cuidado/hoy")
  const habito = page.getByRole("listitem").filter({ hasText: HABITO })
  await habito.first().waitFor()
  if (await habito.getByRole("button", { name: "Retirar" }).count()) {
    await habito.getByRole("button", { name: "Retirar" }).click()
    await page.getByRole("button", { name: "Retirar registro" }).click()
    await habito.getByText("Sin registro").waitFor()
  }
  const antes = await conteo(page, page.locator("main"))
  await crear(page, A, "turno", turno("Clínica C1", hoy, "23:30"))
  await crear(page, A, "turno", turno("Cardiología C1", dia(2), "09:30"))
  await crear(page, A, "turno", turno("Dermatología C1", dia(-3), "10:00"))
  await crear(page, A, "tramite", tramite("Renovar receta C1", dia(3)))
  await crear(page, S, "turno", turno("Traumatología C1", dia(5), "15:30"))
  await crear(page, S, "tramite", tramite("Vencido C1", dia(-1)))
  await crear(page, S, "tramite", tramite("Autorización C1", null))
  const personas = (await page.getByRole("navigation", { name: "Personas" }).getByRole("link").allInnerTexts()).map((t) => t.trim())
  const tono = (nombre) => tonos.tonoPersona(personas.indexOf(nombre) - 1)
  assert(personas.indexOf("Alex") > 0 && personas.indexOf("Sol") > 0, `chips: ${personas}`)

  // 2. Inicio: lo urgente primero, de todas las personas, con su nombre y su color.
  {
    await goto(page, "/cuidado")
    await page.getByRole("heading", { level: 1, name: "Hola, Camila" }).waitFor()
    await page.getByText(h.fechaLarga(hoy, tHoy, "es-AR"), { exact: true }).waitFor()
    await page.getByRole("heading", { name: "Turnos próximos" }).waitFor()
    await page.getByRole("listitem").filter({ hasText: "Traumatología C1" }).waitFor()
    enOrden(await h2s(page), ["Tu día de hoy", "Por vencer", "Turnos próximos", "Cómo estás vos", "Resúmenes para la consulta", "Personas que cuidás"], "orden del inicio")
    const dia_ = page.getByRole("region", { name: "Tu día de hoy" })
    assert.deepEqual(await conteo(page, dia_), { total: antes.total + 5, hechas: antes.hechas })
    assert.equal(await dia_.getByRole("link", { name: "Ver tu día" }).getAttribute("href"), "/cuidado/hoy")
    const vence = page.getByRole("region", { name: "Por vencer" })
    const fv = await filas(vence)
    const iV = fv.findIndex((t) => t.includes("Vencido C1 · Sol")), iR = fv.findIndex((t) => t.includes("Renovar receta C1 · Alex"))
    assert(iV >= 0 && iR > iV, `por vencer: ${JSON.stringify(fv)}`)
    assert.match(fv[iV], /venció ayer/); assert.match(fv[iR], /en 3 días/)
    assert.equal(await punto(vence, "Vencido C1"), rgb(tono("Sol").strong))
    assert.equal(await punto(vence, "Renovar receta C1"), rgb(tono("Alex").strong))
    const turnos = page.getByRole("region", { name: "Turnos próximos" })
    const ft = await filas(turnos)
    const esperados = [["Clínica C1 · Alex", h.cuandoTurno(hoy, "23:30", hoy, tHoy, "es-AR")], ["Cardiología C1 · Alex", h.cuandoTurno(dia(2), "09:30", hoy, tHoy, "es-AR")], ["Traumatología C1 · Sol", h.cuandoTurno(dia(5), "15:30", hoy, tHoy, "es-AR")]]
    const pos = esperados.map(([t, c]) => ft.findIndex((x) => x.includes(t) && x.includes(c)))
    assert(pos.every((p, i) => p >= 0 && (i === 0 || p > pos[i - 1])), `turnos: ${JSON.stringify(ft)}`)
    assert(!ft.some((t) => t.includes("Dermatología C1")), "un turno pasado no es próximo")
    assert.equal(await punto(turnos, "Traumatología C1"), rgb(tono("Sol").strong))
    await page.getByRole("region", { name: "Cómo estás vos" }).getByRole("link", { name: "Hacer el check-in" }).waitFor()
    const res = page.getByRole("region", { name: "Resúmenes para la consulta" })
    assert.equal(await res.getByRole("link", { name: /Resumen para la consulta de Alex/ }).getAttribute("href"), `/cuidado/${A}/diario/resumen`)
    assert.equal(await res.getByRole("link", { name: /Resumen para la consulta de Sol/ }).getAttribute("href"), `/cuidado/${S}/diario/resumen`)
    assert.doesNotMatch(await page.locator("main").innerText(), FORBIDDEN)
    await narrow(page, "inicio")
    await shots(page, "inicio")
    ok("Inicio: «Hola, Camila» con la fecha; «Tu día de hoy», «Por vencer», «Turnos próximos», «Cómo estás vos», «Resúmenes» y «Personas que cuidás» en ese orden; lo vencido antes que lo próximo; cada fila con el nombre y el color de su persona; sin desborde y axe AA")
  }

  // 3. «Tu día de hoy»: los grupos en orden y los tildes, que actualizan el conteo.
  {
    await page.getByRole("region", { name: "Tu día de hoy" }).getByRole("link", { name: "Ver tu día" }).click()
    await page.waitForURL(`${base}/cuidado/hoy`)
    await page.getByRole("heading", { level: 1, name: "Tu día de hoy" }).waitFor()
    await page.getByRole("listitem").filter({ hasText: "Autorización C1" }).waitFor()
    const main = page.locator("main")
    let c = await conteo(page, main)
    assert.deepEqual(c, { total: antes.total + 5, hechas: antes.hechas })
    enOrden(await h2s(page), ["Quedaron sin confirmar", "Medicación y hábitos", "Turnos de hoy", "Vence pronto", "Trámites pendientes"], "orden de «Hoy»")
    assert.doesNotMatch(await main.innerText(), FORBIDDEN)
    await narrow(page, "hoy")
    await shots(page, "hoy")

    const sinConf = page.getByRole("region", { name: "Quedaron sin confirmar" })
    await sinConf.getByRole("button", { name: "Se realizó: Dermatología C1 · Alex", exact: true }).click()
    await sinConf.getByRole("listitem").filter({ hasText: "Dermatología C1" }).waitFor({ state: "detached" }).catch(async () => assert.equal(await page.getByRole("region", { name: "Quedaron sin confirmar" }).count(), 0))
    await page.waitForFunction((t) => document.querySelector("main")?.innerText.includes(`${t} cosas para hoy`), antes.total + 4)
    c = await conteo(page, main)
    assert.deepEqual(c, { total: antes.total + 4, hechas: antes.hechas })

    const med = page.getByRole("region", { name: "Medicación y hábitos" })
    await med.getByRole("heading", { name: "Sol", exact: true }).waitFor()
    const fila = med.getByRole("listitem").filter({ hasText: HABITO })
    await fila.getByRole("button", { name: `Registrar ${HABITO} · Todo el día` }).click()
    await fila.getByRole("button", { name: "Confirmar registro" }).click()
    await fila.getByText(/^Registrado por Camila a las/).waitFor()
    await page.waitForFunction((t) => document.querySelector("main")?.innerText.match(/· (\d+) hechas?/)?.[1] === String(t), antes.hechas + 1)
    await fila.getByRole("button", { name: "Retirar" }).click()
    await fila.getByRole("button", { name: "Retirar registro" }).click()
    await fila.getByText("Sin registro").waitFor()

    const hoyT = page.getByRole("region", { name: "Turnos de hoy" })
    await hoyT.getByRole("button", { name: "Se realizó: Clínica C1 · Alex", exact: true }).click()
    await hoyT.getByRole("listitem").filter({ hasText: "Clínica C1" }).getByText("Se realizó", { exact: true }).waitFor()

    const vence = page.getByRole("region", { name: "Vence pronto" })
    const fv = await filas(vence)
    assert(fv.findIndex((t) => t.includes("Vencido C1 · Sol") && t.includes("venció ayer")) < fv.findIndex((t) => t.includes("Renovar receta C1 · Alex") && t.includes("en 3 días")))
    await vence.getByRole("button", { name: "Marcar como hecho: Renovar receta C1 · Alex" }).click()
    await vence.getByRole("button", { name: "Quitar la marca: Renovar receta C1 · Alex" }).waitFor()
    await page.waitForFunction((t) => document.querySelector("main")?.innerText.match(/· (\d+) hechas?/)?.[1] === String(t), antes.hechas + 2)
    await vence.getByRole("button", { name: "Quitar la marca: Renovar receta C1 · Alex" }).click()
    await vence.getByRole("button", { name: "Marcar como hecho: Renovar receta C1 · Alex" }).waitFor()

    const pend = page.getByRole("region", { name: "Trámites pendientes" })
    assert.match((await filas(pend)).find((t) => t.includes("Autorización C1 · Sol")) ?? "", /Pendiente/)
    assert.equal(await punto(pend, "Autorización C1"), rgb(tono("Sol").strong))
    await pend.getByRole("button", { name: "Marcar como hecho: Autorización C1 · Sol" }).click()
    await pend.getByRole("button", { name: "Quitar la marca: Autorización C1 · Sol" }).waitFor()
    await pend.getByRole("button", { name: "Quitar la marca: Autorización C1 · Sol" }).click()
    await pend.getByRole("button", { name: "Marcar como hecho: Autorización C1 · Sol" }).waitFor()
    c = await conteo(page, main)
    assert.deepEqual(c, { total: antes.total + 4, hechas: antes.hechas + 1 })
    ok("«Tu día de hoy»: «Quedaron sin confirmar», «Medicación y hábitos», «Turnos de hoy», «Vence pronto» y «Trámites pendientes» en orden; confirmar un turno pasado lo saca, registrar la ocasión pide confirmación, tildar y destildar trámites actualizan «N cosas para hoy · M hechas»")
  }

  // 4. Color por persona: chips, banda del encabezado de cada página.
  {
    const chip = (name) => page.getByRole("navigation", { name: "Personas" }).getByRole("link").filter({ hasText: new RegExp(`^${name}$`) }).first()
    assert.equal(await chip("Yo").evaluate((e) => getComputedStyle(e).backgroundColor), rgb(tonos.TONO_VOS.soft))
    assert.equal(await chip("Alex").evaluate((e) => getComputedStyle(e).backgroundColor), rgb(tono("Alex").soft))
    const banda = async (path) => { await goto(page, path); await page.locator("main .cuidado-pagehead").first().waitFor(); return page.locator("main .cuidado-pagehead").first().evaluate((e) => getComputedStyle(e).backgroundColor) }
    assert.equal(await banda(`/cuidado/${A}/turnos`), rgb(tono("Alex").soft))
    assert.equal(await banda(`/cuidado/${S}`), rgb(tono("Sol").soft))
    assert.equal(await banda("/cuidado/diario"), rgb(tonos.TONO_VOS.soft))
    assert.equal(await banda("/cuidado/hoy"), rgb(tonos.TONO_VOS.soft))
    ok("Color por persona: «Yo» violeta, Alex y Sol con su azul en los chips y en la banda de sus páginas; las de la cuidadora en violeta")
  }

  // 5. Navegación: «Hoy» en la barra del celular y en el menú de escritorio; «Bienestar» primero en «Más».
  {
    await goto(page, "/cuidado/hoy")
    const barra = page.getByRole("navigation", { name: "Principal" })
    assert.deepEqual((await barra.getByRole("link").allInnerTexts()).map((t) => t.trim()), ["Inicio", "Hoy", "Diario", "Gastos"])
    assert.equal(await barra.getByRole("link", { name: "Hoy" }).getAttribute("aria-current"), "page")
    await barra.getByRole("button", { name: "Más" }).click()
    const mas = page.getByRole("navigation", { name: "Más opciones" })
    assert.match((await mas.getByRole("link").first().innerText()).trim(), /^Bienestar/)
    await page.keyboard.press("Escape")
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(300)
    const menu = page.getByRole("complementary", { name: "Menú del portal" })
    const link = menu.getByRole("link", { name: "Tu día de hoy" })
    assert.equal(await link.getAttribute("href"), "/cuidado/hoy")
    assert.equal(await link.getAttribute("aria-current"), "page")
    await page.setViewportSize({ width: 390, height: 844 })
    ok("«Hoy» en la barra del celular (Inicio · Hoy · Diario · Gastos · Más) y «Tu día de hoy» en el menú de escritorio, marcados en su página; «Bienestar» primero en «Más»")
  }

  await limpiar(page)
  await context.close()
  }
  assert.deepEqual(errors, [], errors.join(" | "))
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-hoy-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser?.close()
}
