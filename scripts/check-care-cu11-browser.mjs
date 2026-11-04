// CU-11 en navegador (feedback de la CEO del 26/10): enfermedades propias con «otra» y voz, especialidad para elegir,
// persona cargada por la familia (crear, editar, sin hospital) y un color por sección.
// Build local 127.0.0.1:3125 y Supabase local; fixtures ficticias nuevas (scripts/lib/care-feedback-local.mjs).
// Uso: node scripts/check-care-cu11-browser.mjs [--out=docs/cuidador/evidence/cu-11/navegador]
import fs from "node:fs"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { createFixtures } from "./lib/care-feedback-local.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(/^http:\/\/127\.0\.0\.1:312[56]$/.test(base), "Solo el servidor local de cuidado")
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-11/navegador"
fs.mkdirSync(out, { recursive: true })
const db = "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const sql = (q) => {
  const r = spawnSync("psql", [db, "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const f = await createFixtures()
const C = f.circle
const salud = () => JSON.parse(sql(`select coalesce(data->'salud','{}')::text from public.care_personal_profiles where owner_id='${f.accounts.camila.id}'`) || "{}")
const esperar = async (page, cond, label) => {
  for (let t = 0; t < 60; t++) {
    if (cond()) return
    await page.waitForTimeout(100)
  }
  assert.fail(label)
}
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
let browser
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map((v) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })))
  audits.push({ page: label, width: page.viewportSize().width, violations: r })
  assert.deepEqual(r, [], `${label}: ${JSON.stringify(r)}`)
}
async function shots(page, name, widths = [390, 320, 1440]) {
  const start = page.viewportSize()
  for (const width of widths) {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 })
    await page.waitForTimeout(350)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} desborda a ${width}`)
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150)
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true })
    if (width !== 320) await axe(page, name)
  }
  await page.setViewportSize(start)
}
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block" })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts.camila.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts.camila.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })

  // 1. «Tu salud»: la lista del prototipo, «otra» con texto y el interruptor de voz con el dictado del teclado.
  await page.goto(`${base}/cuidado/bienestar/perfil`)
  await page.getByRole("heading", { name: "Tu salud también importa", exact: true }).waitFor()
  await page.getByRole("group", { name: "¿Cuántas horas dormís por noche?" }).getByText("6 a 7 h", { exact: true }).click()
  // C2 (ADR-038): la pregunta pasa a «crónica» y espera el consentimiento explícito para un dato de salud.
  await page.getByRole("group", { name: "Consentimiento para tus datos de salud" }).getByRole("button", { name: "Quiero responder" }).click()
  const enf = page.getByRole("group", { name: "¿Tenés alguna enfermedad crónica?" })
  await enf.waitFor()
  const opciones = await enf.getByRole("button").allInnerTexts()
  assert.deepEqual(opciones.map((o) => o.trim()), ["presión alta", "diabetes", "colesterol", "hipotiroidismo", "ansiedad / depresión", "migraña", "asma", "problemas cardíacos", "artritis / artrosis", "esclerosis múltiple", "epoc / problemas respiratorios", "otra", "ninguna"])
  await enf.getByRole("button", { name: "hipotiroidismo" }).click()
  await esperar(page, () => salud().enfermedades?.includes("hipotiroidismo"), "No se guardó hipotiroidismo")
  await enf.getByRole("button", { name: "otra" }).click()
  await page.getByLabel("¿Cuál otra?").fill("Fibromialgia")
  await page.getByLabel("¿Cuál otra?").blur()
  await esperar(page, () => salud().enfermedadOtra === "Fibromialgia", "No se guardó la otra enfermedad")
  assert.deepEqual(salud().enfermedades, ["hipotiroidismo", "otra"])
  await enf.getByRole("button", { name: "ninguna" }).click()
  await esperar(page, () => JSON.stringify(salud().enfermedades) === '["ninguna"]', "«ninguna» no excluyó al resto")
  const modo = page.getByRole("group", { name: "Cómo cargarlo" })
  await modo.getByRole("button", { name: "Voz" }).click()
  await page.getByText("Tocá un campo y usá el micrófono del teclado de tu celular para dictar.").waitFor()
  const dictado = page.getByLabel("Contalo con tus palabras: ¿qué enfermedad tenés?")
  await dictado.fill("Asma leve")
  await dictado.blur()
  await esperar(page, () => salud().enfermedadOtra === "Asma leve" && JSON.stringify(salud().enfermedades) === '["otra"]', "El dictado no quedó guardado como «otra»")
  await shots(page, "salud-voz")
  ok("«Tu salud» ofrece las 12 opciones del prototipo y «ninguna»; «otra» y el modo Voz guardan lo escrito o dictado con el teclado")

  // 2. Médico de cabecera: la especialidad se elige de la lista.
  const cab = page.getByRole("region", { name: "Tu médico de cabecera" })
  await cab.getByLabel("Nombre del médico/a").fill("Dra. Prueba Cabecera")
  const esp = cab.getByLabel("Especialidad", { exact: true })
  assert.equal(await esp.evaluate((e) => e.tagName), "SELECT", "Especialidad es una lista")
  const lista = await esp.locator("option").allInnerTexts()
  for (const e of ["Médico/a de familia", "Reumatólogo/a", "Cardiólogo/a", "Otra (escribir)"]) assert(lista.includes(e), e)
  await esp.selectOption("Reumatólogo/a")
  await cab.getByLabel("Teléfono").fill("11 5555-0000")
  await cab.getByRole("button", { name: "Guardar", exact: true }).click()
  await cab.getByText("Reumatólogo/a", { exact: true }).waitFor()
  ok("«Tu médico de cabecera» elige la especialidad de una lista (con «Otra» escrita) en vez de escribirla")

  // 3. Cargar a una persona nueva sin hospital.
  await page.goto(`${base}/cuidado/agregar`)
  const form = page.getByRole("form", { name: "Cargar a la persona que cuidás" })
  await form.getByRole("button", { name: "Cargar y empezar" }).click()
  await page.getByRole("alert").filter({ hasText: "Escribí su nombre" }).waitFor()
  await form.getByLabel("Nombre y apellido").fill("Rosa Prueba")
  await form.getByRole("button", { name: "Cargar y empezar" }).click()
  await page.getByRole("alert").filter({ hasText: "Contá qué es tuyo" }).waitFor()
  await form.getByLabel("¿Qué es tuyo?").fill("mi abuela")
  assert.equal(await page.getByRole("alert").filter({ hasText: "Contá qué es tuyo" }).count(), 0, "El aviso se va al corregir")
  await form.getByLabel("Día").fill("2")
  await form.getByLabel("Mes").fill("3")
  await form.getByLabel("Año").fill("1940")
  const diag = form.getByRole("group", { name: /¿Tiene algún diagnóstico\?/ })
  await diag.getByRole("button", { name: "Alzheimer" }).click()
  await diag.getByRole("button", { name: "Enfermedad rara" }).click()
  await form.getByLabel("¿Qué enfermedad rara?").fill("Huntington")
  await shots(page, "agregar-persona")
  await form.getByRole("button", { name: "Cargar y empezar" }).click()
  await page.waitForURL((u) => /^\/cuidado\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 })
  const pc = new URL(page.url()).pathname.split("/").at(-1)
  assert.notEqual(pc, C)
  await page.getByRole("heading", { level: 1, name: "Rosa Prueba" }).waitFor()
  await page.getByText("Persona que cuidás · Cargada por la familia").waitFor()
  await page.getByText("Diagnósticos: Alzheimer, Enfermedad rara (Huntington)").waitFor()
  await page.getByRole("heading", { name: "Lo que indique su médico" }).waitFor()
  assert.equal(await page.getByRole("heading", { name: "Lo último del médico" }).count(), 0, "Sin entregas del hospital")
  assert.equal(sql(`select kind||'|'||coalesce(patient_id::text,'-')||'|'||coalesce(hospital_id::text,'-') from public.care_circles where id='${pc}'`), "personal|-|-")
  assert.equal(sql(`select role from public.care_memberships where circle_id='${pc}' and user_id='${f.accounts.camila.id}' and revoked_at is null`), "caregiver")
  assert.equal(sql(`select to_char(birth_date,'YYYY-MM-DD')||'|'||array_to_string(conditions,',')||'|'||condition_other from public.care_circle_people where circle_id='${pc}'`), "1940-03-02|Alzheimer,Enfermedad rara|Huntington")
  await page.getByRole("navigation", { name: "Personas" }).getByText("Rosa").first().waitFor().catch(async () => assert((await page.locator("header").innerText()).includes("Rosa"), "Rosa en las personas de arriba"))
  await shots(page, "persona-propia-inicio")
  ok("«Otra persona que cuidás» la carga la cuidadora sin hospital: queda como cuidador/a, con sus diagnósticos y sin entregas del hospital")

  // 4. Editar sus datos (los ven todos los que la cuidan) y el alias propio.
  await page.getByRole("button", { name: "Editar a Rosa" }).click()
  const dlg = page.getByRole("dialog", { name: "Editar a Rosa" })
  await dlg.getByText("Sus datos los ven y corrigen todos los que la cuidan.", { exact: false }).waitFor()
  assert.equal(await dlg.getByLabel("Nombre y apellido").inputValue(), "Rosa Prueba")
  await dlg.getByLabel("Nombre y apellido").fill("Rosa María Prueba")
  await dlg.getByRole("button", { name: "Alzheimer" }).click()
  await dlg.getByRole("button", { name: "Parkinson" }).click()
  await dlg.getByLabel("Cómo la llamás (opcional)").fill("Abuela")
  await dlg.getByRole("button", { name: "Guardar", exact: true }).click()
  await page.getByRole("status").filter({ hasText: "Datos guardados" }).waitFor()
  await page.getByRole("heading", { level: 1, name: /Abuela/ }).waitFor()
  await page.getByText(/Diagnósticos: Enfermedad rara \(Huntington\), Parkinson/).waitFor()
  assert.equal(sql(`select name||'|'||version from public.care_circle_people where circle_id='${pc}'`), "Rosa María Prueba|2")
  // Cambiar solo el alias no vuelve a guardar los datos compartidos.
  await page.getByRole("button", { name: "Editar a Rosa" }).click()
  await page.getByRole("dialog", { name: "Editar a Rosa" }).getByLabel("Cómo la llamás (opcional)").fill("Abu")
  await page.getByRole("dialog", { name: "Editar a Rosa" }).getByRole("button", { name: "Guardar", exact: true }).click()
  await page.getByRole("heading", { level: 1, name: "Abu · Rosa María Prueba", exact: true }).waitFor()
  await page.waitForTimeout(500)
  assert.equal(sql(`select version from public.care_circle_people where circle_id='${pc}'`), "2", "Solo el alias: sin nueva versión")
  ok("«Editar a» corrige nombre y diagnósticos de una persona propia (con versión) y guarda aparte el alias privado")

  // 5. Lo del hospital no aparece; lo demás funciona igual.
  await page.goto(`${base}/cuidado/${pc}/diario`)
  await page.getByRole("heading", { level: 1, name: "Diario" }).waitFor()
  assert.equal(await page.getByRole("link", { name: /Resumen para el médico|Preparar resumen para el médico/ }).count(), 0)
  await page.goto(`${base}/cuidado/${pc}/diario/resumen`)
  await page.getByText(/no tiene un hospital vinculado en Bata Gris/).waitFor()
  const gasto = await page.request.post(`${base}/api/care/circles/${pc}/items`, { data: { id: randomUUID(), kind: "gasto", expectedVersion: 0, delete: false, data: { categoria: "cuidado", monto: 900, frecuencia: "unico", descripcion: "Pañales", telefono: "", nota: "", fecha: "2026-10-26" } } })
  assert.equal(gasto.status(), 200, await gasto.text())
  const inv = await page.request.post(`${base}/api/care/circles/${pc}/invitations`, { data: { kind: "member_invite", operationId: randomUUID(), email: `cu11-tia-${f.tag}@example.invalid`, name: "Tía Prueba", relationship: "Tía" } })
  assert.equal(inv.status(), 200, await inv.text())
  assert.match((await inv.json()).link, /^\/invite\/care\/[A-Za-z0-9_-]+$/)
  const res = await page.request.post(`${base}/api/care/circles/${pc}/summaries`, { data: {} })
  assert([400, 409].includes(res.status()), `El resumen del hospital no aplica: ${res.status()}`)
  ok("Sin resumen para el hospital; gastos e invitar a un familiar funcionan igual que con una persona del hospital")

  // 6. La persona del hospital no cambió.
  await page.goto(`${base}/cuidado/${C}`)
  await page.getByText(`Persona que cuidás · Hospital CU-10 ${f.tag}`).waitFor()
  await page.getByRole("heading", { name: "Lo último del médico" }).waitFor()
  ok("La persona del hospital sigue igual: su hospital y «Lo último del médico»")

  // 7. Un color por sección: encabezado, menú y accesos. Desde L9, tonos de la paleta «Bandada al amanecer».
  const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`
  const paginas = [[`/cuidado/${C}`, "violeta"], [`/cuidado/${C}/medicacion`, "cobalto"], [`/cuidado/${C}/turnos`, "pervinca"], [`/cuidado/${C}/gastos`, "indigo"], ["/cuidado/diario", "lila"], ["/cuidado/bienestar", "orquidea"], ["/cuidado/para-vos", "ciruela"], ["/cuidado/red", "pervinca"]]
  await page.setViewportSize({ width: 1440, height: 900 })
  // C1 (ADR-037): la sección conserva su color (data-tono: íconos, bordes, menú) y la banda lleva el de la persona:
  // el del chip de la persona en sus páginas y el violeta de la cuidadora en las propias.
  for (const [path, tono] of paginas) {
    await page.goto(base + path)
    await page.locator("main .cuidado-pagehead").first().waitFor()
    assert.equal(await page.locator("main#care-content").getAttribute("data-tono"), tono, path)
    const persona = path.includes(C) ? await page.getByRole("navigation", { name: "Personas" }).locator('a[aria-current="page"]').evaluate((e) => getComputedStyle(e).backgroundColor) : rgb("#ecebfa")
    assert.equal(await page.locator("main .cuidado-pagehead").first().evaluate((e) => getComputedStyle(e).backgroundColor), persona, `${path}: banda del color de su persona`)
  }
  const menu = page.getByRole("complementary", { name: "Menú del portal" })
  // Cada destino del menú con el color de su sección (el bloque de la persona cambia según a quién se esté viendo).
  const MENU = { Inicio: "violeta", "Tu día de hoy": "azul", Diario: "lila", Gastos: "indigo", "Tus turnos": "pervinca", Medicación: "cobalto", Indicaciones: "cobalto", "Turnos y médicos": "pervinca", "Trámites y estudios": "lila", "Hábitos y avisos": "indigo", Integrantes: "violeta", Bienestar: "orquidea", "Para vos": "ciruela", Red: "pervinca", "Sumar a otra persona": "violeta", "Mi perfil": "cobalto" }
  const tonosMenu = await menu.locator("a.cuidado-nav-sec").evaluateAll((as) => as.map((a) => { const c = a.cloneNode(true); c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove()); return [c.textContent.trim(), a.getAttribute("data-tono")] }))
  for (const [texto, tono] of tonosMenu) assert.equal(tono, MENU[Object.keys(MENU).find((k) => texto.startsWith(k))], texto)
  for (const k of ["Inicio", "Diario", "Gastos", "Bienestar", "Para vos", "Red", "Sumar a otra persona", "Mi perfil"]) assert(tonosMenu.some(([t]) => t.startsWith(k)), `falta ${k} en el menú`)
  await page.goto(`${base}/cuidado/${C}`)
  await page.getByRole("region", { name: "Todo sobre Alex" }).locator("[data-tono]").first().waitFor()
  const accesos = await page.getByRole("region", { name: "Todo sobre Alex" }).locator("[data-tono]").evaluateAll((s) => s.map((e) => e.getAttribute("data-tono")))
  assert.deepEqual(accesos, ["cobalto", "cobalto", "pervinca", "lila", "indigo", "violeta"])
  // Con zoom al 200 % en 390 px, la banda de color no hace desbordar la página (WCAG 1.4.10).
  await page.setViewportSize({ width: 390, height: 844 })
  for (const [path] of paginas) {
    await page.goto(base + path)
    await page.locator("main .cuidado-pagehead").first().waitFor()
    await page.evaluate(() => (document.documentElement.style.zoom = "2"))
    await page.waitForTimeout(200)
    const ancho = await page.evaluate(() => document.documentElement.scrollWidth)
    assert(ancho <= 390, `${path} desborda con zoom 200 %: ${ancho}`)
  }
  for (const [name, path] of [["color-inicio", `/cuidado/${C}`], ["color-turnos", `/cuidado/${C}/turnos`], ["color-gastos", `/cuidado/${C}/gastos`], ["color-diario", "/cuidado/diario"], ["color-bienestar", "/cuidado/bienestar"], ["color-para-vos", "/cuidado/para-vos"]]) {
    await page.goto(base + path)
    await page.locator("main .cuidado-pagehead").first().waitFor()
    await page.waitForTimeout(400)
    await shots(page, name)
  }
  ok("Cada sección tiene su color en el menú y los accesos, y el encabezado el de su persona (C1); contraste AA en 390 y 1440 y sin desborde con zoom al 200 %")

  assert.deepEqual(errors, [], errors.join(" | "))
  await context.close()
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-cu11-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser?.close()
}
