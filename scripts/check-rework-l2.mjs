// Verificación del lote L2 del rework (Inicio y pacientes; docs/ux/rework, ADR-028) contra el build de producción
// local (127.0.0.1:3121, scripts/visual-test-server.mjs). Fixtures propios, creados y eliminados por el script;
// sin proveedores de IA ni bases remotas.
// Uso: node scripts/check-rework-l2.mjs [--out=docs/ux/evidence/rework-L2-pacientes/l2]
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = "http://127.0.0.1:3121"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L2-pacientes/l2"
fs.mkdirSync(out, { recursive: true })
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const { emptyDocument } = load("lib/voice/contracts.ts")
const sql = (q) => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const users = {}
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
let hospital, otherHospital, browser, passed = false
const opened = []

async function account(key, name, { role, license, at = hospital } = {}) {
  const email = `rework-l2-${key}-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error)
  const id = created.data.user.id
  users[key] = { id, email, password, name }
  if (role) assert.ifError((await admin.from("staff_profiles").insert({ user_id: id, hospital_id: at, role, name, email })).error)
  if (license !== undefined) assert.ifError((await admin.from("doctors").insert({ id, email, name, license_number: license })).error)
  return users[key]
}
async function rpc(name, a) { const r = await client.rpc(name, a); assert.ifError(r.error); assert.equal(r.data.status, 200, JSON.stringify(r.data).slice(0, 200)); return r.data }
async function command(id, payload) { const v = (await rpc("voice_read", { p_id: id })).record.version; return rpc("voice_command", { p_id: id, p_request: { ...payload, operationId: randomUUID(), version: v } }) }
async function open(width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: base })
  const page = await context.newPage()
  opened.push(page)
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function login(page, user) {
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(user.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(user.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 })
}
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    return { violations: res.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })), incomplete: res.incomplete.map((v) => v.id) }
  })
  audits.push({ page: label, width: page.viewportSize().width, ...r })
  return r.violations
}
const shot = (page, name, full = false) => page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png`, fullPage: full })
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const settle = (page) => page.waitForTimeout(400)
const day = (offset = 0) => new Date(Date.now() - 3 * 3600e3 + offset * 864e5).toISOString().slice(0, 10)

try {
  hospital = randomUUID()
  assert.ifError((await admin.from("hospitals").insert({ id: hospital, name: "Centro Médico Ficticio" })).error)
  const doctor = await account("medica", "Dra. Paula Ficticia", { role: "doctor", license: "MP 00000" })
  // Los pacientes se comparten dentro del hospital: la cuenta nueva usa otro hospital ficticio.
  otherHospital = randomUUID()
  assert.ifError((await admin.from("hospitals").insert({ id: otherHospital, name: "Centro Médico Ficticio 2" })).error)
  const fresh = await account("nueva", "Dr. Nuevo Ficticio", { role: "doctor", license: "MP 33333", at: otherHospital })
  const secretary = await account("secretaria", "Lucía Demo", { role: "secretary" })
  assert.ifError((await client.auth.signInWithPassword({ email: doctor.email, password: doctor.password })).error)
  const id = { c1: randomUUID(), c2: randomUUID(), d1: randomUUID() }
  const lucia = await rpc("voice_start", { p_operation: id.c1, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  await rpc("voice_start", { p_operation: id.c2, p_identity: { first_name: "Marcos", last_name: "Ficticio", full_name: "Marcos Ficticio", no_last_name: false, dni: "28999111", document_type: "dni", document_country: "AR", birth_date: "1958-06-12" } })
  const doc = { ...emptyDocument(), reason: "Control de presión arterial", summary: "Consulta de control ficticia.", diagnoses: [{ name: "Hipertensión arterial en seguimiento", status: "confirmado", basis: "Registros ficticios." }], followUp: "Control en un mes con registros.", triage: { level: 4, rationale: "Fundamento ficticio.", missing: [] } }
  await command(id.c1, { kind: "save", document: doc })
  await command(id.c1, { kind: "finalize", reviewed: true })
  await rpc("voice_start", { p_operation: id.d1, p_patient: lucia.patientId })
  await command(id.d1, { kind: "save", document: { ...emptyDocument(), reason: "Tos y fiebre de 48 horas", summary: "Borrador ficticio." } })
  sql(`update consultations set follow_up_required=true, follow_up_date='${day()}', follow_up_notes='Control de presión con registros' where id='${id.c1}'; update consultations set follow_up_required=true, follow_up_date='${day(6)}', follow_up_notes='Reevaluar en una semana' where id='${id.c2}';`)
  await client.auth.signOut()

  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  const { context, page } = await open(1440)
  await login(page, doctor)

  // 1. Inicio: título sin franja, un solo «Nueva consulta», filas con acción de texto y DNI con puntos.
  {
    await page.goto(base + "/inicio")
    await page.getByRole("heading", { name: "Tu día", level: 1 }).waitFor()
    await page.getByText("Lucía Ejemplo").first().waitFor()
    await settle(page)
    assert.equal(await page.locator("main").getByRole("button", { name: "Nueva consulta", exact: true }).count(), 0, "Inicio no repite «Nueva consulta»")
    const pending = page.getByRole("region", { name: "Por terminar" })
    await pending.getByRole("link", { name: /^Continuar la consulta de/ }).first().waitFor()
    assert.equal(await pending.locator(".tag", { hasText: "Por terminar" }).count(), 0, "Las filas no repiten la etiqueta del bloque")
    await pending.getByText("DNI 30.123.456", { exact: false }).first().waitFor()
    assert.match(await pending.getByRole("link", { name: /^Continuar/ }).first().getAttribute("href"), /returnTo=%2Finicio$/)
    await page.getByRole("region", { name: "Confirmadas recientemente" }).getByRole("link", { name: /^Ver la consulta de/ }).first().waitFor()
    assert.equal(await page.getByText("Son fechas sugeridas en consultas anteriores, no turnos confirmados.", { exact: true }).count(), 1)
    await shot(page, "inicio", true)
    assert.deepEqual(await axe(page, "inicio"), [])
    // Seguimiento: panel con fecha, nota y consulta de origen; el foco vuelve al cerrar.
    const follow = page.getByRole("button", { name: /^Ver el seguimiento de Lucía Ejemplo/ })
    await follow.click()
    const sheet = page.getByRole("dialog", { name: "Lucía Ejemplo" })
    await sheet.getByText("Control de presión con registros", { exact: true }).waitFor()
    await sheet.getByText("Es una fecha sugerida en la consulta, no un turno confirmado.", { exact: true }).waitFor()
    await settle(page)
    await shot(page, "inicio-seguimiento")
    assert.deepEqual(await axe(page, "inicio-seguimiento"), [])
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => document.activeElement?.textContent?.startsWith("Ver"))
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 }); await settle(page)
      assert(await noOverflow(page), `Inicio desborda a ${width}`)
    }
    await shot(page, "inicio", true)
    assert.deepEqual(await axe(page, "inicio-320"), [])
    await page.setViewportSize({ width: 1440, height: 900 })
    ok("Inicio: «Tu día» sin franja ni segundo «Nueva consulta», filas con acción de texto, DNI con puntos, seguimiento en panel y sin desborde")
  }

  // 2. Búsqueda en Inicio: el número con puntos encuentra el documento; el error conserva lo escrito.
  {
    await page.getByLabel("Buscar paciente por nombre o DNI").fill("30.123")
    const results = page.getByRole("region", { name: "Resultados de la búsqueda" })
    await results.getByText("1 paciente encontrado", { exact: true }).waitFor()
    await results.getByText(/Nació el 1 de enero de 1986/).waitFor()
    assert.match(await results.getByRole("link", { name: /^Ver ficha/ }).getAttribute("href"), new RegExp(`/patients/${lucia.patientId}\\?returnTo=%2Finicio$`))
    await page.route("**/api/patients/search", (r) => r.fulfill({ status: 500, contentType: "application/json", body: "{}" }))
    await page.getByLabel("Buscar paciente por nombre o DNI").fill("Error ficticio")
    await page.getByRole("alert").filter({ hasText: "No pudimos buscar pacientes." }).waitFor()
    assert.equal(await page.getByLabel("Buscar paciente por nombre o DNI").inputValue(), "Error ficticio")
    await shot(page, "inicio-busqueda-error")
    await page.unroute("**/api/patients/search")
    await page.getByRole("button", { name: "Reintentar" }).click()
    await results.getByText(/Ningún paciente coincide/).waitFor()
    ok("Búsqueda en Inicio: «30.123» encuentra el DNI guardado sin puntos; el error se explica, conserva lo escrito y se reintenta")
  }

  // 3. Primera vez: guía con «Nueva consulta» solo cuando no hay nada.
  {
    const second = await open(1440)
    await login(second.page, fresh)
    await second.page.getByRole("heading", { name: "Empezá tu primera consulta" }).waitFor()
    await second.page.getByRole("region", { name: "Por terminar" }).getByText("No tenés consultas por terminar.").waitFor()
    await shot(second.page, "inicio-primera-vez")
    assert.deepEqual(await axe(second.page, "inicio-primera-vez"), [])
    await second.page.goto(base + "/patients")
    await second.page.getByText("Todavía no hay pacientes", { exact: true }).waitFor()
    await second.context.close()
    ok("Primera vez: Inicio guía con «Empezá tu primera consulta» y Pacientes explica cómo crear la primera ficha")
  }

  // 4. Pacientes: listado a todo el ancho; el nombre abre la ficha y «Vista rápida» abre un panel que devuelve el foco.
  {
    await page.goto(base + "/patients")
    await page.getByRole("heading", { name: "Pacientes", level: 1 }).waitFor()
    await page.getByRole("link", { name: "Marcos Ficticio" }).first().waitFor()
    assert.equal(await page.locator("#quick-patient").count(), 0, "Sin columna fija vacía")
    assert.equal(await page.getByRole("link", { name: "Lucía Ejemplo" }).first().getAttribute("href"), `/patients/${lucia.patientId}`)
    assert.equal(await page.getByRole("button", { name: "Todos" }).getAttribute("aria-pressed"), "true")
    await page.getByText("1 por terminar").first().waitFor()
    await shot(page, "pacientes")
    assert.deepEqual(await axe(page, "pacientes"), [])
    const quick = page.getByRole("button", { name: "Vista rápida de Marcos Ficticio" }).first()
    await quick.click()
    const panel = page.getByRole("dialog", { name: "Marcos Ficticio" })
    await panel.getByRole("link", { name: "Ver el historial en la ficha" }).waitFor()
    await panel.getByText("Fecha sugerida en la consulta, no es un turno confirmado.").waitFor()
    await panel.getByRole("link", { name: "Ver ficha completa" }).waitFor()
    await settle(page)
    await shot(page, "pacientes-vista-rapida")
    assert.deepEqual(await axe(page, "pacientes-vista-rapida"), [])
    // Editar desde la vista rápida: segunda capa como máximo, guardar confirma después del servidor.
    await panel.getByRole("button", { name: "Editar datos del paciente" }).click()
    const edit = page.getByRole("dialog", { name: "Editar datos de Marcos Ficticio" })
    await edit.getByText("Guardar cambia la ficha administrativa; no cambia el paciente de las consultas existentes.").waitFor()
    assert.equal(await edit.locator('input[type="date"]').count(), 0, "Sin selector de fecha del navegador")
    assert.equal(await edit.getByLabel("Día").inputValue(), "12")
    await edit.getByLabel("Localidad").fill("Yerba Buena")
    await edit.getByRole("radio", { name: "Sin cobertura" }).check()
    await edit.getByRole("checkbox", { name: "Sin contacto disponible" }).check()
    await edit.getByRole("button", { name: "Guardar cambios" }).click()
    // Las reglas vigentes no cambian: un domicilio pide el país, y el resumen lleva al campo.
    await edit.getByRole("alert").getByRole("link", { name: "Seleccioná el país del domicilio" }).click()
    await page.waitForFunction(() => document.activeElement?.id === "edit-country")
    await page.keyboard.type("Argen"); await page.keyboard.press("Enter")
    await edit.getByRole("button", { name: "Guardar cambios" }).click()
    await page.getByText("Datos del paciente guardados.").waitFor()
    await edit.waitFor({ state: "detached" })
    await page.waitForFunction(() => document.activeElement?.id === "quick-edit-data")
    await panel.getByText("Yerba Buena").waitFor()
    await page.keyboard.press("Escape")
    await page.waitForFunction(() => document.activeElement?.textContent?.startsWith("Vista rápida"))
    // Filtros: activo con tilde; sin resultados dice qué filtro y cómo quitarlo.
    await page.getByRole("button", { name: "Con consultas por terminar" }).click()
    await page.getByLabel("Buscar por nombre, apellido o documento").fill("Gómez")
    await page.getByText("Ningún paciente coincide", { exact: true }).waitFor()
    await page.getByText("No hay pacientes con consultas por terminar que coincidan con «Gómez».").waitFor()
    await shot(page, "pacientes-sin-resultados")
    await page.getByRole("button", { name: "Quitar filtros" }).click()
    await page.getByRole("link", { name: "Marcos Ficticio" }).first().waitFor()
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 }); await settle(page)
      assert(await noOverflow(page), `Pacientes desborda a ${width}`)
    }
    await shot(page, "pacientes")
    assert.deepEqual(await axe(page, "pacientes-390"), [])
    await page.getByRole("button", { name: "Vista rápida de Lucía Ejemplo" }).last().click()
    await page.getByRole("dialog", { name: "Lucía Ejemplo" }).getByRole("link", { name: "Ver ficha completa" }).waitFor()
    await settle(page)
    await shot(page, "pacientes-vista-rapida")
    await page.keyboard.press("Escape")
    await page.setViewportSize({ width: 1440, height: 900 })
    ok("Pacientes: listado completo, nombre → ficha, vista rápida en panel con foco devuelto, edición en segunda capa y filtros con salida")
  }

  // 5. Alta completa: una página con índice, resumen de errores, fecha en tres campos y documento repetido explícito.
  {
    await page.getByRole("button", { name: "Nuevo paciente" }).first().click()
    const dlg = page.getByRole("dialog", { name: "Nuevo paciente" })
    await dlg.getByRole("navigation", { name: "Secciones del formulario" }).waitFor()
    assert.equal(await dlg.getByRole("button", { name: "Continuar" }).count(), 0, "Sin pasos")
    assert.equal(await dlg.locator("select").count() <= 1, true, "Solo el prefijo del teléfono queda como lista")
    await dlg.getByRole("button", { name: "Guardar paciente" }).click()
    const summary = dlg.getByRole("alert").filter({ hasText: /Revisá \d+ datos? para guardar/ })
    await summary.waitFor()
    await page.waitForFunction(() => document.activeElement?.textContent?.startsWith("Revisá"))
    await summary.getByRole("link", { name: "Ingresá el nombre" }).click()
    await page.waitForFunction(() => document.activeElement?.id === "new-firstName")
    await settle(page)
    await shot(page, "alta-errores")
    assert.deepEqual(await axe(page, "alta-errores"), [])
    await dlg.getByLabel("Nombre", { exact: false }).first().fill("Lucía")
    await dlg.getByLabel(/^Apellido/).fill("Ejemplo")
    await dlg.getByLabel(/^Número/).fill("30123456")
    await dlg.getByText("Ya hay una ficha con DNI 30.123.456").waitFor()
    await dlg.getByRole("button", { name: "Usar esta ficha" }).waitFor()
    assert.equal(await dlg.getByRole("button", { name: "Guardar paciente" }).isDisabled(), true)
    await settle(page)
    await shot(page, "alta-coincidencia")
    await dlg.getByRole("button", { name: "crear una ficha separada" }).click()
    await page.getByRole("alertdialog", { name: "¿Crear una ficha separada?" }).getByRole("button", { name: "Confirmar ficha separada" }).click()
    await dlg.getByText(/Ficha separada confirmada/).waitFor()
    await dlg.getByLabel(/^Número/).fill("31222333")
    await dlg.getByText(/Ya hay una ficha/).waitFor({ state: "detached" })
    await dlg.getByLabel("Día").fill("25"); await dlg.getByLabel("Mes").fill("3"); await dlg.getByLabel("Año").fill("1990")
    await dlg.getByText("36 años", { exact: true }).waitFor()
    await dlg.getByRole("radio", { name: "Femenino" }).check()
    await dlg.getByRole("checkbox", { name: "Sin contacto disponible" }).check()
    await dlg.getByRole("radio", { name: "Sin cobertura" }).check()
    await dlg.getByRole("button", { name: "Guardar paciente" }).click()
    await dlg.waitFor({ state: "detached" })
    await page.getByRole("status").filter({ hasText: "Ficha disponible. Tus filtros se conservaron." }).waitFor()
    const created = sql(`select count(*) from patients where doctor_id='${doctor.id}' and dni='31222333' and birth_date='1990-03-25' and gender='female';`)
    assert.equal(created, "1")
    // Descartar pide confirmación y no cierra en silencio.
    await page.getByRole("button", { name: "Nuevo paciente" }).first().click()
    await dlg.getByLabel("Nombre", { exact: false }).first().fill("Borrador")
    await page.keyboard.press("Escape")
    await page.getByRole("alertdialog", { name: "¿Descartar el alta?" }).getByRole("button", { name: "Seguir editando" }).click()
    assert.equal(await dlg.getByLabel("Nombre", { exact: false }).first().inputValue(), "Borrador")
    await dlg.getByRole("button", { name: "Cancelar" }).click()
    await page.getByRole("alertdialog", { name: "¿Descartar el alta?" }).getByRole("button", { name: "Descartar y cerrar" }).click()
    await dlg.waitFor({ state: "detached" })
    ok("Alta completa: una página con índice, resumen de errores enlazado, documento repetido con «Usar esta ficha» o ficha separada confirmada, fecha día/mes/año con edad y descarte confirmado")
  }

  // 6. Ficha: encabezado con edad y documento, sin identificador a la vista, historial con filtros y volver a la ficha.
  {
    await page.goto(`${base}/patients/${lucia.patientId}?returnTo=%2Finicio`)
    await page.getByRole("heading", { name: "Lucía Ejemplo", level: 1 }).waitFor()
    await page.getByRole("link", { name: "Inicio" }).first().waitFor()
    await page.getByText(/40 años · DNI 30\.123\.456/).waitFor()
    await page.getByText("1 de enero de 1986", { exact: true }).waitFor()
    const text = await page.locator("main").innerText()
    assert(!UUID.test(text), "La ficha no muestra identificadores internos")
    assert(!/1986-01-01/.test(text), "Sin fechas ISO")
    await page.getByRole("button", { name: "Copiar identificador de la ficha" }).click()
    await page.getByText("Identificador copiado.").waitFor()
    const history = page.getByRole("region", { name: "Historial" })
    await history.getByRole("button", { name: /Tos y fiebre de 48 horas/ }).waitFor()
    await history.getByRole("button", { name: "Confirmadas" }).click()
    await history.getByRole("button", { name: /Control de presión arterial/ }).waitFor()
    assert.equal(await history.getByRole("button", { name: /Tos y fiebre/ }).count(), 0)
    const item = history.getByRole("button", { name: /Control de presión arterial/ })
    await item.click()
    assert.equal(await item.getAttribute("aria-expanded"), "true")
    await history.getByText("Hipertensión arterial en seguimiento").waitFor()
    await shot(page, "ficha", true)
    assert.deepEqual(await axe(page, "ficha"), [])
    await page.getByRole("button", { name: "Editar datos", exact: true }).click()
    await page.getByRole("dialog", { name: "Editar datos de Lucía Ejemplo" }).getByRole("button", { name: "Cancelar" }).click()
    await page.waitForFunction(() => document.activeElement?.textContent?.includes("Editar datos"))
    const href = await history.getByRole("link", { name: "Abrir consulta" }).getAttribute("href")
    assert.equal(href, `/consultations/${id.c1}?returnTo=${encodeURIComponent(`/patients/${lucia.patientId}`)}`)
    await page.goto(base + href)
    await page.getByRole("link", { name: "Ficha del paciente" }).first().waitFor()
    await page.goto(`${base}/patients/${lucia.patientId}`)
    await page.getByRole("link", { name: "Pacientes" }).first().waitFor()
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 }); await settle(page)
      assert(await noOverflow(page), `La ficha desborda a ${width}`)
    }
    await shot(page, "ficha", true)
    assert.deepEqual(await axe(page, "ficha-390"), [])
    await page.setViewportSize({ width: 1440, height: 900 })
    ok("Ficha: edad y DNI con puntos, fechas en palabras, sin UUID a la vista (Copiar), historial filtrable y desplegable, volver respeta el origen")
  }

  // 7. Resúmenes del cuidado: un solo <main>, aviso de procedencia y estado sin acceso que explica.
  {
    await page.goto(`${base}/patients/${lucia.patientId}/care-summaries`)
    await page.getByRole("heading", { name: "Resúmenes del cuidado", level: 1 }).waitFor()
    assert.equal(await page.locator("main").count(), 1, "Un solo <main> (OBS-11)")
    await page.getByText(/Leerlos no modifica consultas ni los convierte en documento clínico confirmado/).waitFor()
    await page.getByRole("heading", { name: "No hay resúmenes disponibles para tu cuenta" }).waitFor()
    await page.getByRole("button", { name: "Volver a comprobar" }).waitFor()
    await shot(page, "resumenes-sin-acceso")
    assert.deepEqual(await axe(page, "resumenes-sin-acceso"), [])
    // Con resúmenes: la respuesta se simula en el navegador (sin fixtures de cuidado) para ver versiones y estados.
    const pub = (n, state, at) => ({ id: randomUUID(), summaryId: randomUUID(), version: n, from: "2026-10-01", to: "2026-10-20", name: "Camila Prueba", at, recipient: "Dra. Paula Ficticia", authorizationId: randomUUID(), state, replacesId: null, affected: false })
    await page.route(`**/api/patients/${lucia.patientId}/care-summaries`, (r) =>
      r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ publications: [pub(2, "active", "2026-10-20T21:30:00Z"), pub(1, "replaced", "2026-10-15T12:10:00Z")] }) }))
    await page.reload()
    await page.getByRole("button", { name: "Abrir versión 2" }).waitFor()
    await page.getByText("Sustituida por otra versión", { exact: true }).waitFor()
    await page.getByText(/Versión 2 · Compartió Camila Prueba el/).waitFor()
    await shot(page, "resumenes")
    assert.deepEqual(await axe(page, "resumenes"), [])
    await page.unroute(`**/api/patients/${lucia.patientId}/care-summaries`)
    ok("Resúmenes del cuidado: un solo elemento principal, procedencia explicada, versiones con estado (respuesta simulada) y estado sin acceso con «Volver a comprobar»")
  }

  // 8. Alta breve al iniciar consulta: el mismo formulario reducido; «Usar esta ficha» no duplica pacientes.
  {
    await page.goto(base + "/consultations")
    await page.getByRole("banner").getByRole("button", { name: "Nueva consulta" }).click()
    await page.getByRole("dialog", { name: "Nueva consulta" }).getByRole("button", { name: "Nuevo paciente" }).click()
    const brief = page.getByRole("dialog", { name: "Nuevo paciente" })
    await brief.getByText("Para iniciar la consulta").waitFor()
    assert.equal(await brief.getByLabel("Teléfono").count(), 0, "Sin contacto en el alta breve")
    await brief.getByRole("button", { name: "Crear ficha e iniciar consulta" }).click()
    await brief.getByRole("alert").filter({ hasText: /Revisá/ }).waitFor()
    await settle(page)
    await shot(page, "alta-breve-errores")
    assert.deepEqual(await axe(page, "alta-breve"), [])
    await brief.getByLabel("Nombre", { exact: false }).first().fill("Lucía")
    await brief.getByLabel(/^Apellido/).fill("Ejemplo")
    await brief.getByLabel(/^Número/).fill("30.123.456")
    await brief.getByText("Ya hay una ficha con DNI 30.123.456").waitFor()
    await settle(page)
    await shot(page, "alta-breve-coincidencia")
    const before = sql(`select count(*) from patients where doctor_id='${doctor.id}' and dni='30123456';`)
    await brief.getByRole("button", { name: "Usar esta ficha" }).click()
    await page.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
    assert.equal(sql(`select count(*) from patients where doctor_id='${doctor.id}' and dni='30123456';`), before)
    // Edición en la consulta: el mismo formulario, con el aviso del borrador.
    await page.getByRole("button", { name: "Ver o editar datos" }).click()
    const read = page.getByRole("dialog", { name: "Lucía Ejemplo" })
    await read.getByRole("button", { name: "Editar datos" }).click()
    await page.getByText("Los cambios quedan en la ficha. El borrador de la consulta sigue guardado.").waitFor()
    await settle(page)
    await shot(page, "edicion-consulta")
    await page.getByRole("button", { name: "Cancelar" }).click()
    await page.keyboard.press("Escape")
    ok("Alta breve: mismo formulario reducido, errores resumidos, documento con puntos detectado y «Usar esta ficha» sin duplicar; la edición en consulta usa el mismo formulario")
  }
  await context.close()

  // 9. Secretaría: el mismo diseño, con datos administrativos y «Agendar turno».
  {
    const sec = await open(1440)
    await login(sec.page, secretary)
    await sec.page.goto(base + "/patients")
    await sec.page.getByRole("heading", { name: "Pacientes", level: 1 }).waitFor()
    const row = sec.page.getByRole("listitem").filter({ hasText: "DNI 30.123.456" })
    await row.getByRole("link", { name: "Agendar turno para Lucía Ejemplo" }).waitFor()
    await row.getByRole("button", { name: "Ver datos de Lucía Ejemplo" }).click()
    const data = sec.page.getByRole("dialog", { name: "Lucía Ejemplo" })
    await data.getByText("Identificación").waitFor()
    assert.equal(await data.getByText("Información complementaria").count(), 0, "La secretaría no ve información complementaria")
    await settle(sec.page)
    await shot(sec.page, "secretaria-datos")
    assert.deepEqual(await axe(sec.page, "secretaria-datos"), [])
    await sec.page.keyboard.press("Escape")
    await sec.page.setViewportSize({ width: 390, height: 844 }); await settle(sec.page)
    assert(await noOverflow(sec.page))
    await shot(sec.page, "secretaria")
    await sec.context.close()
    ok("Secretaría: mismo diseño, «Ver datos» administrativos sin información complementaria y «Agendar turno»")
  }
  assert.deepEqual(errors, [])
  passed = true
} finally {
  if (!passed) for (const [i, p] of opened.entries()) if (!p.isClosed()) await p.screenshot({ path: `${out}/fallo-${i}.png`, fullPage: true }).catch(() => {})
  if (browser) await browser.close()
  const ids = Object.values(users).map((u) => `'${u.id}'`).join(",")
  if (ids) {
    try {
      sql(`begin; select set_config('request.jwt.claim.sub','${users.medica?.id}',true); delete from consultations where doctor_id in (${ids}); delete from patient_registration_attempts where doctor_id in (${ids}); delete from patients where doctor_id in (${ids}); delete from audit_logs where actor_id in (${ids}); delete from doctors where id in (${ids}); delete from staff_profiles where user_id in (${ids}); commit;`)
      for (const h of [hospital, otherHospital].filter(Boolean)) sql(`delete from hospitals where id='${h}';`)
    } catch (e) { console.error("Limpieza parcial:", e.message.split("\n")[0]) }
    for (const u of Object.values(users)) {
      const r = await admin.auth.admin.deleteUser(u.id).catch((e) => ({ error: e }))
      if (r?.error) console.error("No se pudo eliminar la cuenta de prueba", r.error.message)
    }
  }
  await client.auth.signOut().catch(() => {})
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, errors, audits }, null, 2))
}
console.log(`L2: ${checks.length} comprobaciones correctas.`)
