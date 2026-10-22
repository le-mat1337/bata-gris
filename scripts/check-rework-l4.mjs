// Verificación del lote L4 del rework (agenda, métricas y administración; docs/ux/rework, ADR-028) contra el
// build de producción local (127.0.0.1:3121, scripts/visual-test-server.mjs). Fixtures propios: un hospital,
// dos médicos (una con administración), secretaría, pacientes, turnos de hoy y consultas confirmadas. Se crean
// y eliminan en el script; sin proveedores de IA. Los turnos de hoy se dan a partir de las 22:00 para que estén
// en el futuro: correrlo antes de esa hora.
// Uso: node scripts/check-rework-l4.mjs [--out=docs/ux/evidence/rework-L4-agenda-admin/l4]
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
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L4-agenda-admin/l4"
fs.mkdirSync(out, { recursive: true })
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const { emptyDocument } = load("lib/voice/contracts.ts")
const sql = (q) => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const users = {}
const opened = []
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const ISO = /\b\d{4}-\d{2}-\d{2}\b/
const zone = "America/Argentina/Tucuman"
const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date())
let hospital, browser, passed = false

async function account(key, name, role, isAdmin = false) {
  const email = `rework-l4-${key}-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error)
  const id = created.data.user.id
  assert.ifError((await admin.from("staff_profiles").insert({ user_id: id, hospital_id: hospital, role, name, email })).error)
  if (role === "doctor") assert.ifError((await admin.from("doctors").insert({ id, email, name, license_number: `MP ${key.length}${key.length}${key.length}` })).error)
  if (isAdmin) assert.ifError((await admin.from("admin_users").insert({ user_id: id, email })).error)
  const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
  assert.ifError((await client.auth.signInWithPassword({ email, password })).error)
  users[key] = { id, email, password, name, client }
  return users[key]
}
async function rpc(client, name, a) { const r = await client.rpc(name, a); assert.ifError(r.error); assert.equal(r.data.status, 200, JSON.stringify(r.data).slice(0, 200)); return r.data }
async function command(client, id, payload) { const v = (await rpc(client, "voice_read", { p_id: id })).record.version; return rpc(client, "voice_command", { p_id: id, p_request: { ...payload, operationId: randomUUID(), version: v } }) }
const schedule = (client, kind, data) => rpc(client, "schedule_command", { p_request: { kind, data, operationId: randomUUID() } })
async function open(width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: zone })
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
  assert.deepEqual(r.violations, [], `${label}: ${JSON.stringify(r.violations)}`)
}
const shot = (page, name, full = false) => page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png`, fullPage: full })
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const settle = (page, ms = 400) => page.waitForTimeout(ms)
const narrow = async (page, label, sizes = [390, 320]) => {
  for (const width of sizes) {
    await page.setViewportSize({ width, height: 844 }); await settle(page)
    assert(await noOverflow(page), `${label} desborda a ${width}`)
  }
  await page.setViewportSize({ width: 1440, height: 900 }); await settle(page)
}
const agenda = (q = {}) => `${base}/schedule?${new URLSearchParams({ day: today, view: "day", tab: "calendar", ...q })}`

try {
  hospital = randomUUID()
  assert.ifError((await admin.from("hospitals").insert({ id: hospital, name: "Centro Médico Ficticio L4" })).error)
  const doctor = await account("medica", "Dra. Paula Ficticia", "doctor", true)
  const colleague = await account("colega", "Dr. Tomás Ejemplar", "doctor")
  const secretary = await account("secretaria", "Lucía Secretaria", "secretary")
  const id = { c1: randomUUID(), c2: randomUUID() }
  const lucia = await rpc(doctor.client, "voice_start", { p_operation: id.c1, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  const marcos = await rpc(doctor.client, "voice_start", { p_operation: id.c2, p_identity: { first_name: "Marcos", last_name: "Ficticio", full_name: "Marcos Ficticio", no_last_name: false, dni: "28999111", document_type: "dni", document_country: "AR", birth_date: "1958-06-12" } })
  const doc = { ...emptyDocument(), reason: "Control", summary: "Consulta de control ficticia.", diagnoses: [{ name: "Hipertensión arterial en seguimiento", status: "confirmado", basis: "Registros ficticios." }], followUp: "Control en un mes." }
  await command(doctor.client, id.c1, { kind: "save", document: { ...doc, triage: { level: 3, rationale: "Fiebre con buen estado general.", missing: [] } } })
  await command(doctor.client, id.c1, { kind: "finalize", reviewed: true })
  await command(doctor.client, id.c2, { kind: "save", document: { ...doc, triage: { level: 4, rationale: "Paciente estable.", missing: [] } } })
  await command(doctor.client, id.c2, { kind: "finalize", reviewed: true })
  // Agenda de hoy: dos turnos de la médica, uno del colega y un control pedido a secretaría.
  await schedule(secretary.client, "appointment", { id: randomUUID(), version: 0, doctorId: doctor.id, patientId: lucia.patientId, localStart: `${today}T22:00`, minutes: 30, room: "Consultorio 1" })
  const waitingId = randomUUID()
  await schedule(secretary.client, "appointment", { id: waitingId, version: 0, doctorId: doctor.id, patientId: marcos.patientId, localStart: `${today}T22:30`, minutes: 30, room: "Consultorio 1" })
  const waiting = (await rpc(secretary.client, "schedule_read", { p_day: today })).appointments.find((a) => a.id === waitingId)
  await schedule(secretary.client, "status", { id: waitingId, version: waiting.version, state: "waiting", reason: "" })
  await schedule(secretary.client, "appointment", { id: randomUUID(), version: 0, doctorId: colleague.id, patientId: lucia.patientId, localStart: `${today}T23:00`, minutes: 30, room: "Consultorio 2" })
  const due = new Date(`${today}T12:00:00Z`); due.setUTCDate(due.getUTCDate() + 7)
  await schedule(doctor.client, "request", { id: randomUUID(), consultationId: id.c1, dueDate: due.toISOString().slice(0, 10) })

  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  const { page } = await open(1440)
  await login(page, doctor)

  // 1. Calendario: título con la zona, pestañas con teclado, médicos, referencias arriba y turnos con estado escrito.
  {
    await page.goto(agenda())
    await page.getByRole("heading", { name: "Agenda", level: 1 }).waitFor()
    await page.getByText(/horarios en hora del hospital \(Tucumán\)/).waitFor()
    const tabs = page.getByRole("tablist", { name: "Secciones de la agenda" })
    assert.equal(await tabs.getByRole("tab").count(), 3)
    assert.equal(await tabs.getByRole("tab", { name: "Calendario" }).getAttribute("aria-selected"), "true")
    await page.locator(".rbc-event").filter({ hasText: "Lucía Ejemplo" }).first().waitFor()
    const event = page.locator(".rbc-event").filter({ hasText: "Lucía Ejemplo" }).first()
    assert.match(await event.innerText(), /22:00[\s\S]*Lucía Ejemplo[\s\S]*Programado/)
    await page.locator(".rbc-event").filter({ hasText: "Marcos Ficticio" }).filter({ hasText: "En espera" }).waitFor()
    assert.equal(await page.locator(".schedule-resource").count(), 1, "el médico ve su agenda")
    assert.equal(await page.getByRole("group", { name: "Médicos" }).count(), 0, "sin lista de médicos con uno solo")
    await page.getByRole("list", { name: "Referencias" }).getByText("Sin atención").waitFor()
    await page.getByLabel("Mostrar cancelados").waitFor()
    assert.equal(await page.getByText("Tocá un horario libre para reservar.").count(), 1)
    await axe(page, "agenda-dia")
    await shot(page, "agenda-dia")
    await tabs.getByRole("tab", { name: "Calendario" }).focus(); await page.keyboard.press("ArrowRight")
    await page.waitForFunction(() => document.activeElement?.textContent?.includes("Recepción"))
    assert.equal(await tabs.getByRole("tab", { name: /Recepción/ }).getAttribute("aria-selected"), "true")
    await page.goto(agenda())
    await narrow(page, "Agenda día")
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page)
    const dateButton = page.getByRole("button", { name: /^Elegir fecha/ })
    assert.equal(await dateButton.getAttribute("aria-expanded"), "false")
    await page.getByRole("button", { name: "Horarios", exact: true }).waitFor()
    await axe(page, "agenda-dia-movil")
    await shot(page, "agenda-dia")
    await page.setViewportSize({ width: 1440, height: 900 }); await settle(page)
    ok("Calendario: título con la zona en palabras, pestañas con flechas, referencias arriba y turnos con hora, paciente y estado escrito; sin lista de médicos con uno solo; móvil sin desborde")
  }

  // 2. Semana y mes: un médico por vez en la semana y «+N más» con objetivo suficiente.
  {
    await page.goto(agenda({ view: "week" }))
    await page.getByText("La semana muestra un médico por vez.").waitFor()
    await page.locator(".rbc-time-view").waitFor()
    await axe(page, "agenda-semana")
    await page.goto(agenda({ view: "month" }))
    await page.locator(".rbc-month-view").waitFor()
    await axe(page, "agenda-mes")
    await shot(page, "agenda-mes")
    ok("Semana y mes: «Agenda de» un médico por vez y vista mensual sin infracciones de axe")
  }

  // 3. Turno: estado, datos en lista con DNI, «Qué sigue» y cancelar con motivo sin información clínica.
  {
    await page.goto(agenda())
    await page.locator(".rbc-event").filter({ hasText: "Lucía Ejemplo" }).first().click()
    const panel = page.getByRole("dialog")
    await panel.getByRole("heading", { name: "Lucía Ejemplo" }).waitFor()
    await panel.getByText("DNI 30.123.456", { exact: true }).waitFor()
    await panel.getByText("22:00 a 22:30", { exact: true }).waitFor()
    await panel.getByRole("heading", { name: "Qué sigue" }).waitFor()
    await panel.getByRole("button", { name: "Registrar llegada", exact: true }).waitFor()
    await panel.getByRole("button", { name: "Reprogramar" }).waitFor()
    await axe(page, "agenda-turno")
    await shot(page, "agenda-turno")
    await panel.getByRole("button", { name: "Cancelar turno", exact: true }).click()
    await panel.getByText("Sin información clínica.").waitFor()
    assert(await panel.getByRole("button", { name: "Cancelar turno", exact: true }).isDisabled(), "Cancelar exige motivo")
    await panel.getByLabel("Motivo administrativo").fill("Prueba sin guardar")
    assert(!(await panel.getByRole("button", { name: "Cancelar turno", exact: true }).isDisabled()))
    await shot(page, "agenda-cancelar")
    await panel.getByRole("button", { name: "Volver", exact: true }).click()
    await panel.getByRole("heading", { name: "Qué sigue" }).waitFor()
    await page.keyboard.press("Escape"); await panel.waitFor({ state: "hidden" })
    ok("Turno: estado, datos en lista con DNI con puntos, «Qué sigue» con la acción del día y cancelar pide motivo sin información clínica")
  }

  // 4. Nuevo turno: paciente con DNI, fecha día/mes/año, duración y horarios libres como botones, resumen junto a guardar.
  {
    await page.getByRole("button", { name: "Nuevo turno", exact: true }).first().click()
    const panel = page.getByRole("dialog")
    await panel.getByRole("heading", { name: "Nuevo turno" }).waitFor()
    await panel.getByLabel("Buscar paciente").fill("30.123")
    await panel.getByRole("button", { name: /Lucía Ejemplo/ }).click()
    await panel.getByText("DNI 30.123.456").waitFor()
    const [y, m, d] = today.split("-")
    assert.deepEqual([await panel.locator("#turno-fecha").inputValue(), await panel.locator("#turno-fecha-month").inputValue(), await panel.locator("#turno-fecha-year").inputValue()], [String(+d), String(+m), y])
    assert(await panel.getByRole("group", { name: "Duración" }).getByRole("radio", { name: "30 min" }).isChecked())
    const free = panel.getByRole("group", { name: "Horarios libres" })
    await free.getByRole("radio").first().waitFor({ state: "attached" })
    assert.equal(await free.getByRole("radio", { name: "22:00", exact: true }).count(), 0, "un horario ocupado no se ofrece")
    await free.getByText("21:30", { exact: true }).click()
    await panel.getByText(/21:30 a 22:00 · Dra\. Paula Ficticia/).waitFor()
    await axe(page, "agenda-nuevo-turno")
    await shot(page, "agenda-nuevo-turno")
    await panel.getByRole("button", { name: "Cancelar", exact: true }).click(); await panel.waitFor({ state: "hidden" })
    ok("Nuevo turno: búsqueda con DNI con puntos, fecha en día/mes/año, duración y horarios libres como botones sin el ocupado y resumen junto a «Guardar turno»")
  }

  // 5. Recepción: grupos por estado con la acción en la fila; registrar la llegada sin abrir el turno.
  {
    await page.goto(agenda({ tab: "reception" }))
    await page.getByRole("heading", { name: /^Por llegar/ }).waitFor()
    await page.getByRole("heading", { name: /^En espera/ }).waitFor()
    const all = page.getByRole("group", { name: "Estado" }).getByRole("button", { name: /^Todos/ })
    assert.equal(await all.getAttribute("aria-pressed"), "true")
    await page.getByRole("button", { name: "Iniciar atención de Marcos Ficticio" }).waitFor()
    await axe(page, "agenda-recepcion")
    await shot(page, "agenda-recepcion")
    await page.getByRole("button", { name: "Registrar llegada de Lucía Ejemplo" }).first().click()
    await page.getByRole("heading", { name: /^En espera/ }).locator("xpath=..").getByText("Lucía Ejemplo").first().waitFor({ timeout: 15000 })
    await narrow(page, "Recepción")
    ok("Recepción: grupos por estado, filtros con cantidad e «Iniciar atención» y «Registrar llegada» en la fila; la llegada se registra sin abrir el turno")
  }

  // 6. Controles: fecha límite en palabras con el plazo, nota de coordinación y cierre con confirmación.
  {
    await page.goto(agenda({ tab: "requests" }))
    const card = page.getByRole("article").filter({ hasText: "Lucía Ejemplo" })
    await card.getByText(/^Antes del \d+ de \w+ de \d{4}$/).waitFor()
    await card.getByText("Faltan 7 días", { exact: true }).waitFor()
    await card.getByLabel("Nota de coordinación").waitFor()
    assert(!ISO.test(await page.locator("#agenda-panel").innerText()), "sin fechas ISO")
    await axe(page, "agenda-controles")
    await shot(page, "agenda-controles")
    await card.getByRole("button", { name: "Cerrar solicitud" }).click()
    await page.getByRole("alertdialog").getByText(/¿Cerrar la solicitud de control de Lucía Ejemplo\?/).waitFor()
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" }).click()
    ok("Controles: sin barra de fecha, «Antes del …» con «Faltan 7 días», nota de coordinación y cerrar la solicitud pide confirmación")
  }

  // 7. Horarios y ausencias: dos pestañas; el cambio puntual usa día, mes y año.
  {
    await page.goto(agenda())
    await page.getByRole("button", { name: "Horarios y ausencias" }).first().click()
    const panel = page.getByRole("dialog")
    const tabs = panel.getByRole("tablist", { name: "Horarios del médico" })
    await tabs.getByRole("tab", { name: "Horario semanal" }).waitFor()
    await panel.getByRole("radio", { name: /Cualquier día y horario/ }).waitFor()
    await axe(page, "agenda-horarios")
    await tabs.getByRole("tab", { name: /Ausencias y cambios/ }).click()
    await panel.getByRole("group", { name: "Fecha" }).getByLabel("Día").waitFor()
    await panel.getByRole("radio", { name: /No atiende/ }).waitFor()
    await axe(page, "agenda-ausencias")
    await shot(page, "agenda-ausencias")
    await page.keyboard.press("Escape"); await panel.waitFor({ state: "hidden" })
    ok("Horarios y ausencias: dos pestañas, horario semanal con su modo y cambio puntual con fecha en día, mes y año")
  }

  // 8. Secretaría: solo Agenda y Pacientes; sin iniciar atención; móvil sin desborde.
  {
    const { page: sp } = await open(1440)
    await login(sp, secretary)
    await sp.goto(agenda({ tab: "reception" }))
    await sp.getByRole("heading", { name: /^En espera/ }).waitFor()
    assert.equal(await sp.getByRole("link", { name: "Inicio", exact: true }).count(), 0)
    assert.equal(await sp.getByRole("button", { name: /^Iniciar atención/ }).count(), 0)
    await sp.goto(agenda())
    await sp.locator(".rbc-event").first().waitFor()
    assert.equal(await sp.locator(".schedule-resource").count(), 2, "columnas por médico")
    assert.equal(await sp.getByRole("group", { name: "Médicos" }).getByRole("checkbox").count(), 2)
    await axe(sp, "secretaria-agenda")
    await shot(sp, "secretaria-agenda")
    await sp.setViewportSize({ width: 390, height: 844 }); await settle(sp)
    assert(await noOverflow(sp))
    await sp.getByLabel("Médico de la agenda").first().waitFor()
    await axe(sp, "secretaria-agenda-movil")
    await shot(sp, "secretaria-agenda")
    ok("Secretaría: solo Agenda y Pacientes, columnas y lista de médicos, sin «Iniciar atención» y agenda móvil con elección de médico sin desborde")
  }

  // 9. Métricas: sin franja, prioridad con número y etiqueta, metodología desplegable, personalizar en panel, registros con paciente y sin datos.
  {
    await page.goto(base + "/metrics?period=all")
    await page.getByRole("heading", { name: "Métricas", level: 1 }).waitFor()
    await page.getByText("Tus consultas confirmadas · todo el historial").waitFor()
    await page.getByRole("list", { name: "Indicadores principales" }).waitFor()
    const triage = page.getByRole("region", { name: "Prioridad orientativa registrada" })
    await triage.getByText("No es Manchester formal", { exact: false }).waitFor()
    await triage.getByText(/^Prioridad: Información insuficiente$/).waitFor()
    await triage.getByText("Cómo se cuenta", { exact: true }).waitFor()
    assert.equal(await page.locator(".page-banner").count(), 0)
    const dx = page.getByRole("region", { name: "Diagnósticos registrados" })
    assert.equal(await dx.getByText(/Sin código/).count(), 0)
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'))
    await axe(page, "metricas")
    await shot(page, "metricas", true)
    await narrow(page, "Métricas")
    await page.getByRole("button", { name: "Personalizar", exact: true }).click()
    await page.getByRole("dialog", { name: "Personalizar Métricas" }).getByRole("button", { name: "Volver a la recomendada" }).waitFor()
    await axe(page, "metricas-personalizar")
    await page.keyboard.press("Escape")
    await triage.getByRole("link", { name: /Urgente/ }).first().click()
    await page.waitForURL(/metrics\/records/)
    await page.getByRole("heading", { level: 1, name: /Consultas con prioridad.*Urgente/ }).waitFor()
    await page.getByText("1 consulta · 1 paciente").waitFor()
    await page.getByText("DNI 30.123.456").first().waitFor()
    await page.getByText("Mostrando 1–1 de 1").waitFor()
    const text = await page.locator("main").innerText()
    assert(!UUID.test(text), "sin identificadores internos")
    assert(!/Paciente identificado|Categoría:/.test(text))
    await axe(page, "metricas-registros")
    await shot(page, "metricas-registros")
    await page.goto(base + "/metrics?period=custom&start=2020-01-01&through=2020-01-31")
    await page.getByText("No hay consultas confirmadas en este período", { exact: true }).waitFor()
    await page.getByRole("button", { name: "Ver todo el historial" }).waitFor()
    await axe(page, "metricas-sin-datos")
    ok("Métricas: sin franja, prioridad con número y etiqueta e «Información insuficiente», «Cómo se cuenta», Personalizar en panel, registros con paciente y DNI sin identificadores y un solo aviso sin datos")
  }

  // 10. Administración: secciones con pestañas, Personal con búsqueda y panel, Uso, Hospitales y Cuidado con la piel común.
  {
    await page.goto(base + "/admin?range=7d")
    await page.waitForURL(/\/admin\/uso\?range=7d/)
    await page.getByRole("navigation", { name: "Rango" }).getByRole("link", { name: "Últimos 7 días" }).waitFor()
    const scroll = page.getByRole("region", { name: /Uso por médico/ })
    assert.equal(await scroll.getAttribute("tabindex"), "0")
    await page.getByRole("list", { name: "Resumen de uso" }).waitFor()
    await axe(page, "admin-uso")
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page)
    assert(await noOverflow(page))
    await axe(page, "admin-uso-movil")
    await shot(page, "admin-uso")
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(base + "/admin")
    await page.getByRole("heading", { name: "Administración", level: 1 }).waitFor()
    const sections = page.getByRole("navigation", { name: "Secciones de administración" })
    assert.equal(await sections.getByRole("link", { name: "Personal" }).getAttribute("aria-current"), "page")
    await page.getByPlaceholder("Buscar por nombre, email o matrícula").fill(doctor.email)
    await page.getByText("Mostrando 1–1 de 1").waitFor()
    await page.getByRole("button", { name: `Gestionar la cuenta de ${doctor.name}` }).first().click()
    const manage = page.getByRole("dialog")
    await manage.getByRole("heading", { name: "Perfil profesional" }).waitFor()
    await manage.getByRole("heading", { name: "Contraseña" }).waitFor()
    await manage.getByRole("heading", { name: "Estado de la cuenta" }).waitFor()
    await axe(page, "admin-gestionar")
    await shot(page, "admin-gestionar")
    await page.keyboard.press("Escape"); await manage.waitFor({ state: "hidden" })
    await page.getByRole("button", { name: "Invitar personal" }).click()
    const invite = page.getByRole("dialog")
    await invite.getByRole("group", { name: "Rol" }).getByRole("radio", { name: /^Médico/ }).waitFor()
    await invite.getByLabel("Matrícula").waitFor()
    await invite.getByRole("group", { name: "Rol" }).getByRole("radio", { name: /^Secretaría/ }).check()
    assert.equal(await invite.getByLabel("Matrícula").count(), 0, "secretaría sin matrícula")
    await axe(page, "admin-invitar")
    await page.keyboard.press("Escape")
    await page.getByPlaceholder("Buscar por nombre, email o matrícula").fill("")
    await axe(page, "admin-personal")
    await shot(page, "admin-personal")
    await sections.getByRole("link", { name: "Hospitales" }).click()
    await page.waitForURL(/\/admin\/hospitals/)
    const row = page.getByRole("region", { name: /^Hospitales/ }).getByRole("listitem").filter({ hasText: "Centro Médico Ficticio L4" })
    await row.getByText(/Hora de Tucumán · 3 personas/).waitFor()
    await row.getByRole("button", { name: /^Editar/ }).click()
    const edit = page.getByRole("dialog")
    assert.equal(await edit.getByLabel("Zona horaria").inputValue(), "America/Argentina/Tucuman")
    await axe(page, "admin-hospital-editar")
    await page.keyboard.press("Escape")
    await page.getByRole("combobox", { name: /^Hospital/ }).selectOption(hospital)
    assert.equal(await page.getByRole("region", { name: /Equipo de cada hospital/ }).getByRole("listitem").count(), 3)
    await axe(page, "admin-hospitales")
    await shot(page, "admin-hospitales")
    await page.getByRole("navigation", { name: "Secciones de administración" }).getByRole("link", { name: "Cuidado" }).click()
    await page.waitForURL(/\/admin\/cuidado/)
    await page.reload() // carga completa: la hidratación no debe cambiar ningún texto
    assert.equal(await page.locator(".care-root, .app-frame").count(), 0, "sin la piel del portal de cuidado")
    await page.getByLabel("Hospital activo").selectOption(hospital)
    await page.getByLabel("Nombre o documento de la ficha").fill("30123456")
    await page.getByRole("button", { name: "Buscar fichas" }).click()
    await page.locator(`[data-patient-id="${lucia.patientId}"]`).click()
    const access = page.getByRole("region", { name: "Accesos de la ficha" })
    await access.getByRole("heading", { name: "Lucía Ejemplo" }).waitFor()
    await access.getByLabel("Correo de quien recibe").waitFor()
    await access.getByRole("group", { name: "Quién autorizó" }).getByRole("radio", { name: /^Representante/ }).waitFor()
    await access.getByRole("button", { name: "Copiar ID de la ficha" }).waitFor()
    assert(!UUID.test(await page.locator("main").innerText()), "sin identificadores a la vista")
    await axe(page, "admin-cuidado")
    await shot(page, "admin-cuidado", true)
    const { page: other } = await open(1440)
    await login(other, colleague)
    assert.equal((await other.goto(base + "/admin/uso")).status(), 404, "Uso solo para administración")
    ok("Administración: /admin?range redirige a Uso, tabla recorrible con teclado, Personal con búsqueda, «Gestionar» e «Invitar personal» en panel, hospitales con zona en palabras y Cuidado sin la piel del portal ni identificadores a la vista")
  }

  assert.deepEqual(errors, [])
  passed = true
} finally {
  if (!passed) for (const [i, p] of opened.entries()) if (!p.isClosed()) await p.screenshot({ path: `${out}/fallo-${i}.png`, fullPage: true }).catch(() => {})
  if (browser) await browser.close()
  const ids = Object.values(users).map((u) => `'${u.id}'`).join(",")
  if (ids) {
    try {
      sql(`begin; select set_config('request.jwt.claim.sub','${users.medica?.id}',true);
        delete from schedule_requests where hospital_id='${hospital}'; delete from schedule_appointments where hospital_id='${hospital}';
        delete from schedule_exceptions where hospital_id='${hospital}'; delete from schedule_rules where hospital_id='${hospital}';
        delete from schedule_operations where actor_id in (${ids});
        delete from consultations where doctor_id in (${ids}); delete from patient_registration_attempts where doctor_id in (${ids});
        delete from patients where hospital_id='${hospital}'; delete from audit_logs where actor_id in (${ids});
        delete from admin_users where user_id in (${ids}); delete from doctors where id in (${ids}); delete from staff_profiles where user_id in (${ids}); commit;`)
      if (hospital) sql(`delete from hospital_audit where hospital_id='${hospital}'; delete from hospitals where id='${hospital}';`)
    } catch (e) { console.error("Limpieza parcial:", e.message.split("\n")[0]) }
    for (const u of Object.values(users)) {
      const r = await admin.auth.admin.deleteUser(u.id).catch((e) => ({ error: e }))
      if (r?.error) console.error("No se pudo eliminar la cuenta de prueba", r.error.message)
    }
  }
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, errors, audits }, null, 2))
}
console.log(`L4: ${checks.length} comprobaciones correctas.`)
