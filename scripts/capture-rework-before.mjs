// Relevamiento visual del lado médico para el rework UX/UI (docs/ux/rework).
// Build de producción en 127.0.0.1:3121 (scripts/visual-test-server.mjs) contra Supabase local.
// Crea y elimina sus propios fixtures ficticios; para la agenda usa la demo persistente en solo lectura.
// Nunca llama a proveedores de IA ni toca bases remotas.
// Uso: node scripts/capture-rework-before.mjs [--stage=before|after] [--only=inicio,consulta] [--out=dir]
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
import { parseArgs, createRecorder } from "./lib/rework-capture.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const args = parseArgs()
const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = "http://127.0.0.1:3121"
const out = args.out || `docs/ux/rework/${args.stage === "after" ? "despues" : "antes"}/medico`
const rec = createRecorder({ out, stage: args.stage, side: "medico", merge: args.only.length > 0 })
const want = (view) => !args.only.length || args.only.includes(view)
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const { emptyDocument } = load("lib/voice/contracts.ts")
const sql = (q) => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const hash = (t) => createHash("sha256").update(t).digest("hex")
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Tucuman" })
const plusDays = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Tucuman" })

let doctor, resetUser, hospital, browser
const pageErrors = []

async function rpc(name, a) {
  const r = await client.rpc(name, a)
  assert.ifError(r.error)
  assert.equal(r.data.status, 200, `${name}: ${JSON.stringify(r.data).slice(0, 200)}`)
  return r.data
}
async function command(id, payload) {
  const current = (await rpc("voice_read", { p_id: id })).record
  return rpc("voice_command", { p_id: id, p_request: { ...payload, operationId: randomUUID(), version: current.version } })
}
// Reemplaza en el DOM correos que no sean ficticios (p. ej. pruebas manuales en la base local).
async function sanitize(page) {
  await page.evaluate(() => {
    const re = /[A-Za-z0-9._%+-]+@(?!example\.(?:test|invalid)\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) n.nodeValue = n.nodeValue.replace(re, "persona@example.invalid")
    for (const i of document.querySelectorAll("input")) i.value = i.value.replace(re, "persona@example.invalid")
  }).catch(() => {})
}
async function settle(page, ms = 900) {
  await page.waitForFunction(() => !/Cargando…|Cargando consulta|Buscando pacientes…|Cargando calendario…/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {})
  await page.waitForTimeout(ms)
  await sanitize(page)
}
async function shot(page, view, state, opts = {}) {
  if (!want(view)) return
  await rec.capture(page, view, state, { ...opts, prepare: async (w) => { await settle(page, 400); if (opts.prepare) await opts.prepare(w) } })
  console.log(`✓ ${view}/${state}`)
}
async function crop(page, name, locator, opts) {
  if (!want("fundamentos")) return
  try { await rec.crop(page, name, locator, opts); console.log(`✓ fundamentos/${name}`) } catch (e) { rec.error("fundamentos", name, e.message.split("\n")[0]) }
}
async function newContext(extra = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman", ...extra })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => pageErrors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => d.accept())
  return { context, page }
}
async function login(page, email, password) {
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 })
}

try {
  // ── Fixtures propios ───────────────────────────────────────────────────────
  hospital = randomUUID()
  assert.ifError((await admin.from("hospitals").insert({ id: hospital, name: "Hospital de captura (ficticio)" })).error)
  const email = `rework-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(created.error)
  doctor = created.data.user.id
  assert.ifError((await admin.from("doctors").insert({ id: doctor, email, name: "Dra. Paula Ficticia", license_number: "MP 00000" })).error)
  assert.ifError((await admin.from("admin_users").insert({ user_id: doctor, email })).error)
  // Cuenta de personal para los enlaces válidos de invitación y recuperación.
  const resetEmail = `rework-reset-${randomUUID().slice(0, 8)}@example.test`
  const r2 = await admin.auth.admin.createUser({ email: resetEmail, password: randomBytes(20).toString("hex"), email_confirm: true })
  assert.ifError(r2.error)
  resetUser = r2.data.user.id
  assert.ifError((await admin.from("staff_profiles").insert({ user_id: resetUser, hospital_id: hospital, role: "doctor", name: "Dr. Julián Ficticio", email: resetEmail })).error)
  const inviteToken = randomBytes(32).toString("base64url"), resetToken = randomBytes(32).toString("base64url")
  const expires = new Date(Date.now() + 864e5).toISOString()
  assert.ifError((await admin.from("doctor_invitations").insert({ email: `rework-invitada-${randomUUID().slice(0, 8)}@example.test`, name: "Dra. Invitada Ficticia", license_number: "MP 11111", token_hash: hash(inviteToken), expires_at: expires, hospital_id: hospital, staff_role: "doctor", invited_by: doctor })).error)
  assert.ifError((await admin.from("password_reset_requests").insert({ doctor_id: resetUser, token_hash: hash(resetToken), expires_at: expires, created_by: doctor })).error)

  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] })

  // ── Sin sesión ─────────────────────────────────────────────────────────────
  {
    const { context, page } = await newContext()
    await rec.step("acceso", "normal", async () => { await page.goto(base + "/login"); await shot(page, "acceso", "normal") })
    await rec.step("acceso", "error", async () => {
      await page.goto(base + "/login")
      await page.getByLabel("Email", { exact: true }).fill(email)
      await page.getByLabel("Contraseña", { exact: true }).fill("contraseña-incorrecta")
      await page.getByRole("button", { name: "Ingresar", exact: true }).click()
      await page.getByRole("alert").first().waitFor()
      await shot(page, "acceso", "error")
    })
    await rec.step("invitacion", "valida", async () => { await page.goto(`${base}/invite/${inviteToken}`); await page.getByText("Activá tu cuenta", { exact: true }).first().waitFor(); await shot(page, "invitacion", "valida") })
    await rec.step("invitacion", "invalida", async () => { await page.goto(base + "/invite/enlace-ficticio-invalido"); await shot(page, "invitacion", "invalida") })
    await rec.step("recuperacion", "valida", async () => { await page.goto(`${base}/reset-password/${resetToken}`); await page.getByLabel(/Contraseña nueva|Nueva contraseña/).first().waitFor(); await shot(page, "recuperacion", "valida") })
    await rec.step("recuperacion", "invalida", async () => { await page.goto(base + "/reset-password/enlace-ficticio-invalido"); await shot(page, "recuperacion", "invalida") })
    await context.close()
  }

  // ── Médica ficticia: primero vacío, después con datos ─────────────────────
  const { page } = await newContext({ permissions: ["microphone"] })
  await login(page, email, password)
  await rec.step("inicio", "vacio", async () => { await page.goto(base + "/"); await shot(page, "inicio", "vacio") })
  await rec.step("pacientes", "vacio", async () => { await page.goto(base + "/patients"); await shot(page, "pacientes", "vacio", { widths: [1440] }) })
  await rec.step("consultas", "vacio", async () => { await page.goto(base + "/consultations"); await shot(page, "consultas", "vacio", { widths: [1440] }) })

  assert.ifError((await client.auth.signInWithPassword({ email, password })).error)
  const id = { c1: randomUUID(), c2: randomUUID(), d1: randomUUID(), d2: randomUUID(), f1: randomUUID() }
  const lucia = await rpc("voice_start", { p_operation: id.c1, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  const marcos = await rpc("voice_start", { p_operation: id.c2, p_identity: { first_name: "Marcos", last_name: "Ficticio", full_name: "Marcos Ficticio", no_last_name: false, dni: "28999111", document_type: "dni", document_country: "AR", birth_date: "1958-06-12" } })
  await rpc("voice_start", { p_operation: id.d2, p_identity: { first_name: "Elena", last_name: "Prueba", full_name: "Elena Prueba", no_last_name: false, dni: "40111222", document_type: "dni", document_country: "AR", birth_date: "1995-03-03" } })
  const confirmedDoc = { ...emptyDocument(), reason: "Control de presión arterial", summary: "Consulta de control. Refiere buena tolerancia a la medicación indicada y cefalea ocasional por la tarde.\nSe revisan registros domiciliarios de la última semana.", findings: "TA 138/86 mmHg sentada. FC 76 lpm. Sin edemas.", diagnoses: [{ name: "Hipertensión arterial en seguimiento", status: "confirmado", basis: "Antecedente documentado y registros de la semana." }], recommendations: "Registrar la presión dos veces por día durante una semana.", doctorTreatment: "Continúa con la medicación habitual indicada por el profesional.", alarms: "Consultar ante dolor de pecho, falta de aire o cefalea intensa.", followUp: "Control en un mes con registros.", triage: { level: 4, rationale: "Paciente estable, sin signos de alarma.", missing: [] } }
  await command(id.c1, { kind: "save", document: confirmedDoc })
  await command(id.c1, { kind: "finalize", reviewed: true })
  await command(id.c2, { kind: "save", document: { ...confirmedDoc, reason: "Dolor lumbar de 3 días", summary: "Dolor lumbar mecánico tras esfuerzo, sin irradiación.", findings: "Contractura paravertebral derecha. Lasègue negativo.", diagnoses: [{ name: "Lumbalgia mecánica", status: "confirmado", basis: "Examen físico compatible." }], triage: { level: 3, rationale: "Dolor moderado que limita la actividad.", missing: [] } } })
  await command(id.c2, { kind: "finalize", reviewed: true })
  await rpc("voice_start", { p_operation: id.d1, p_patient: lucia.patientId })
  const reviewDoc = {
    ...emptyDocument(),
    reason: "Tos y fiebre de 48 horas",
    summary: "Paciente de 40 años que consulta por tos productiva y fiebre de hasta 38,5 °C desde hace dos días. Refiere decaimiento y dolor de garganta. Niega falta de aire.\nAntecedente de hipertensión en control, con medicación habitual.",
    findings: "Temperatura 38,1 °C. FC 92 lpm. Saturación 97 % aire ambiente. Faringe congestiva. Auscultación con roncus aislados, sin crepitantes.",
    diagnoses: [
      { name: "Infección respiratoria alta", status: "provisional", basis: "Tos, fiebre y faringe congestiva sin foco pulmonar al examen." },
      { name: "Bronquitis aguda", status: "provisional", basis: "Tos productiva con roncus aislados." },
      { name: "Neumonía adquirida en la comunidad", status: "descartado", basis: "Sin crepitantes ni hipoxemia; se reevalúa si persiste la fiebre." },
    ],
    recommendations: "Hidratación abundante, reposo relativo y control de temperatura cada 8 horas.",
    doctorTreatment: "Paracetamol según indicación médica registrada en la receta.",
    medicationOptions: [{ name: "Antitérmico de primera línea", rationale: "Control sintomático de la fiebre.", references: [{ title: "Guía de práctica clínica (referencia ficticia)", url: "https://example.org/guia" }] }],
    alarms: "Consultar si aparece falta de aire, fiebre por más de 72 horas o dolor de pecho.",
    followUp: "Control en 72 horas si persiste la fiebre.",
    triage: { level: 3, rationale: "Fiebre con estado general conservado y sin signos de dificultad respiratoria.", missing: ["Frecuencia respiratoria", "Antecedente de vacunación antigripal"] },
    limitations: ["La transcripción no registró la frecuencia respiratoria."],
  }
  await command(id.d1, { kind: "save", document: reviewDoc })
  await command(id.d2, { kind: "save", document: { ...emptyDocument(), reason: "Control de rutina", summary: "Borrador iniciado sin completar." } })
  await rpc("voice_start", { p_operation: id.f1, p_patient: marcos.patientId })
  try {
    sql(`update consultations set follow_up_required=true, follow_up_date='${today}', follow_up_notes='Control de presión con registros' where id='${id.c1}'; update consultations set follow_up_required=true, follow_up_date='${plusDays(6)}', follow_up_notes='Reevaluar dolor lumbar' where id='${id.c2}';`)
  } catch (e) {
    rec.skip("inicio", "seguimientos", "No se pudieron fijar fechas de seguimiento ficticias: " + e.message.split("\n")[0])
  }

  // ── Inicio ────────────────────────────────────────────────────────────────
  await rec.step("inicio", "con-datos", async () => { await page.goto(base + "/"); await page.getByText("Lucía Ejemplo").first().waitFor(); await shot(page, "inicio", "con-datos")
    await crop(page, "titulo-inicio", page.locator("main h1"))
    await crop(page, "bloque-pendientes", page.getByRole("heading", { name: /Por terminar/ }).locator("xpath=ancestor::section[1]"), { maxHeight: 420 })
    await crop(page, "bloque-pendientes", page.getByRole("heading", { name: /Por terminar/ }).locator("xpath=ancestor::section[1]"), { width: 390, maxHeight: 560 }) })
  await rec.step("inicio", "seguimiento", async () => {
    await page.goto(base + "/"); await page.getByRole("button", { name: /^Ver el seguimiento/ }).first().click()
    await page.getByRole("dialog").waitFor(); await shot(page, "inicio", "seguimiento", { full: false })
  })
  await rec.step("inicio", "busqueda", async () => {
    await page.goto(base + "/"); await page.getByRole("textbox", { name: "Buscar paciente por nombre o DNI" }).fill("Luc")
    await page.getByText("Lucía Ejemplo").first().waitFor(); await shot(page, "inicio", "busqueda", { widths: [1440, 390], full: false })
  })
  await rec.step("inicio", "busqueda-error", async () => {
    await page.goto(base + "/")
    await page.route("**/api/patients/search", (r) => r.fulfill({ status: 503, contentType: "application/json", body: "{}" }))
    await page.getByRole("textbox", { name: "Buscar paciente por nombre o DNI" }).fill("Error ficticio")
    await page.getByText("No pudimos buscar pacientes.", { exact: false }).waitFor()
    await shot(page, "inicio", "busqueda-error", { widths: [1440], full: false })
    await page.unroute("**/api/patients/search")
  })
  // Desde L1 la cuenta vive en «Más» por debajo de 1024 px.
  const openAccount = async (w) => {
    const more = page.getByRole("navigation", { name: "Principal móvil" }).getByRole("button", { name: "Más" })
    if (w < 1024 && (await more.count())) { await more.click(); await page.getByRole("dialog").waitFor() }
    else { await page.getByRole("button", { name: /Mi cuenta/ }).first().click(); await page.getByRole("menu").waitFor() }
    await page.waitForTimeout(400)
  }
  await rec.step("cuenta", "menu", async () => {
    for (const w of [1440, 390]) {
      await page.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 })
      await page.goto(base + "/"); await openAccount(w)
      await shot(page, "cuenta", "menu", { widths: [w], full: false })
      await page.keyboard.press("Escape")
    }
  })
  await rec.step("cuenta", "salida-error", async () => {
    await page.route("**/logout", (r) => r.fulfill({ status: 503, body: "" }))
    try {
      for (const w of [1440, 390]) {
        await page.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 })
        await page.goto(base + "/"); await openAccount(w)
        await page.getByRole("menuitem", { name: "Salir" }).or(page.getByRole("dialog").getByRole("button", { name: "Salir" })).first().click()
        await page.getByRole("alertdialog").or(page.getByRole("alert")).first().waitFor(); await page.waitForTimeout(400)
        await shot(page, "cuenta", "salida-error", { widths: [w], full: false })
        await page.keyboard.press("Escape")
      }
    } finally { await page.unroute("**/logout") }
  })

  // ── Pacientes ─────────────────────────────────────────────────────────────
  await rec.step("pacientes", "lista", async () => { await page.goto(base + "/patients"); await page.locator('text="Lucía Ejemplo" >> visible=true').first().waitFor(); await shot(page, "pacientes", "lista")
    await crop(page, "titulo-pacientes", page.locator("main h1")) })
  for (const w of [1440, 390]) {
    await rec.step("pacientes", "vista-rapida", async () => {
      await page.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 })
      await page.goto(base + "/patients"); await page.locator('text="Lucía Ejemplo" >> visible=true').first().waitFor()
      // Desde L2: «Vista rápida» abre un panel; editar es la segunda capa y el historial completo vive en la ficha.
      await page.locator('button:has-text("Vista rápida") >> visible=true').first().click(); await page.getByText("Últimas consultas").first().waitFor(); await page.waitForTimeout(400)
      await shot(page, "pacientes", "vista-rapida", { widths: [w], full: false })
      await page.getByRole("button", { name: "Editar datos del paciente" }).click(); await page.getByRole("dialog", { name: /^Editar datos de/ }).waitFor(); await page.waitForTimeout(400)
      await shot(page, "pacientes", "datos", { widths: [w], full: false })
      await page.keyboard.press("Escape"); await page.waitForTimeout(400)
      await page.getByRole("link", { name: "Ver el historial en la ficha" }).click(); await page.getByRole("heading", { name: "Historial", exact: true }).waitFor(); await page.waitForTimeout(400)
      await shot(page, "pacientes", "historial", { widths: [w], full: false })
    })
  }
  await rec.step("pacientes", "alta", async () => { await page.goto(base + "/patients/new"); await page.getByRole("dialog").waitFor(); await shot(page, "pacientes", "alta", { full: false }) })
  await rec.step("paciente", "ficha", async () => { await page.goto(`${base}/patients/${lucia.patientId}`); await page.getByRole("heading", { name: "Historial", exact: true }).waitFor(); await shot(page, "paciente", "ficha")
    await crop(page, "titulo-paciente", page.locator("main h1").locator("xpath=.."), { maxHeight: 220 }) })
  await rec.step("paciente", "edicion", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`${base}/patients/${lucia.patientId}`); await page.getByRole("button", { name: "Editar datos", exact: true }).click(); await page.getByRole("dialog").waitFor(); await page.waitForTimeout(500)
    await shot(page, "paciente", "edicion", { widths: [1440] })
  })
  await rec.step("paciente", "resumenes-cuidado", async () => { await page.goto(`${base}/patients/${lucia.patientId}/care-summaries`); await shot(page, "paciente", "resumenes-cuidado") })

  // ── Consultas ─────────────────────────────────────────────────────────────
  await rec.step("consultas", "lista", async () => { await page.goto(base + "/consultations"); await page.locator('text="Lucía Ejemplo" >> visible=true').first().waitFor(); await shot(page, "consultas", "lista")
    await crop(page, "titulo-consultas", page.locator("main h1"))
    await crop(page, "filtros-consultas", page.locator("[aria-pressed]").first().locator("xpath=.."))
    await crop(page, "filtros-consultas", page.locator("[aria-pressed]").first().locator("xpath=.."), { width: 390 })
    await crop(page, "tabla-consultas", page.locator("main table"), { maxHeight: 360 }) })
  await rec.step("nueva-consulta", "seleccion", async () => {
    await page.goto(base + "/consultations/new"); await page.getByRole("dialog").waitFor(); await page.getByRole("button", { name: /Lucía Ejemplo/ }).first().waitFor()
    await shot(page, "nueva-consulta", "seleccion", { full: false })
    // Desde L3 elegir solo marca al paciente; la consulta empieza al confirmar.
    await page.getByRole("button", { name: /Lucía Ejemplo/ }).first().click(); await page.getByText("Vas a iniciar la consulta con").waitFor(); await page.waitForTimeout(300)
    await shot(page, "nueva-consulta", "paciente-elegido", { full: false })
    await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click(); await page.getByRole("dialog", { name: "Nuevo paciente" }).getByText("Para iniciar la consulta").waitFor(); await page.waitForTimeout(400)
    await shot(page, "nueva-consulta", "alta-breve", { full: false })
    await crop(page, "dialogo-alta-breve", page.getByRole("dialog"), { maxHeight: 900 })
  })

  // ── Consulta: registro ───────────────────────────────────────────────────
  const fresh = `${base}/consultations/${id.f1}`, freshApi = `${base}/api/consultations/${id.f1}`
  await rec.step("consulta", "inicial", async () => { await page.goto(fresh); await page.getByRole("button", { name: "Iniciar grabación", exact: true }).waitFor(); await shot(page, "consulta", "inicial")
    await crop(page, "progreso", page.locator(".voice-head"))
    await crop(page, "grabador", page.getByRole("button", { name: "Iniciar grabación", exact: true }).locator("xpath=ancestor::section[1]")) })
  await rec.step("consulta", "grabando", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(fresh); await page.getByLabel(/consentimiento/).check()
    await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click(); await page.getByRole("button", { name: "Pausar", exact: true }).waitFor()
    await page.waitForTimeout(1500)
    await rec.capture(page, "consulta", "grabando", { widths: [1440], full: false }); console.log("✓ consulta/grabando")
    await page.getByRole("button", { name: "Pausar", exact: true }).click(); await page.getByRole("button", { name: "Continuar", exact: true }).waitFor()
    await shot(page, "consulta", "pausa", { full: false })
    await page.reload(); await page.getByRole("heading", { name: "Retomar grabación" }).waitFor(); await page.waitForTimeout(300)
    await shot(page, "consulta", "recuperacion", { full: false })
  })
  await rec.step("consulta", "procesando", async () => {
    const snapshot = (await rpc("voice_read", { p_id: id.f1 })).record
    for (const ai_state of ["processing", "failed"]) {
      await page.route(freshApi, (route) => route.request().method() === "GET" ? route.fulfill({ json: { record: { ...snapshot, ai_state } } }) : route.continue())
      await page.goto(fresh)
      if (ai_state === "processing") { await page.getByText(/Preparando tu consulta/).first().waitFor(); await shot(page, "consulta", "procesando", { full: false }) }
      else { await page.getByText(/El análisis no está disponible|No pudimos preparar el documento/).first().waitFor(); await shot(page, "consulta", "error-analisis", { full: false }) }
      await page.unroute(freshApi)
    }
  })
  await rec.step("consulta", "manual", async () => {
    await page.goto(fresh); await page.getByRole("button", { name: /Continuar por escrito|Escribir consulta/ }).first().click()
    await page.getByLabel("Resumen clínico", { exact: true }).waitFor(); await shot(page, "consulta", "manual", { widths: [1440] })
  })

  // ── Consulta: revisión y confirmación ────────────────────────────────────
  const draft = `${base}/consultations/${id.d1}`, draftApi = `${base}/api/consultations/${id.d1}`
  await rec.step("consulta", "revision", async () => {
    await page.goto(draft); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
    await shot(page, "consulta", "revision")
    await shot(page, "consulta", "revision-pantalla", { full: false })
    await crop(page, "prioridad", page.getByRole("heading", { name: "Prioridad orientativa", exact: true }).locator("xpath=ancestor::section[1]"), { maxHeight: 900 })
    await crop(page, "prioridad", page.getByRole("heading", { name: "Prioridad orientativa", exact: true }).locator("xpath=ancestor::section[1]"), { width: 390, maxHeight: 1100 })
    await crop(page, "diagnosticos", page.getByRole("heading", { name: /^Diagnósticos/ }).locator("xpath=ancestor::section[1]"), { maxHeight: 900 })
    await crop(page, "barra-finalizar", page.locator(".voice-finalize-bar"))
    await crop(page, "barra-finalizar", page.locator(".voice-finalize-bar"), { width: 390 })
  })
  await rec.step("consulta", "ficha", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(draft); await page.getByRole("button", { name: /^(Ver \/ editar ficha|Ver o editar datos)$/ }).click()
    await page.getByRole("dialog").waitFor(); await page.waitForTimeout(400); await shot(page, "consulta", "ficha", { full: false })
    await page.keyboard.press("Escape")
  })
  await rec.step("consulta", "antecedente", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(draft); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
    await page.getByRole("region", { name: /^Antecedentes/ }).getByRole("button", { name: /Ver detalle/ }).first().click()
    await page.getByRole("dialog").waitFor(); await shot(page, "consulta", "antecedente", { widths: [1440], full: false })
    await page.keyboard.press("Escape")
  })
  await rec.step("consulta", "agregar-diagnostico", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(draft); await page.getByRole("button", { name: "Agregar diagnóstico" }).click()
    const form = page.getByRole("form", { name: "Agregar diagnóstico" }); await form.waitFor(); await form.scrollIntoViewIfNeeded()
    await rec.capture(page, "consulta", "agregar-diagnostico", { widths: [1440], full: false }); console.log("✓ consulta/agregar-diagnostico")
    await page.getByRole("button", { name: "Cancelar" }).first().click().catch(() => {})
  })
  await rec.step("consulta", "finalizando", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(draft); await page.getByRole("button", { name: "Finalizar consulta", exact: true }).waitFor()
    let release
    const gate = new Promise((r) => { release = r })
    await page.route(draftApi, async (route) => { if (route.request().method() === "POST" && route.request().postDataJSON()?.kind === "finalize") await gate; await route.continue() })
    await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click()
    try { await page.getByText(/Finalizando consulta/).first().waitFor(); await rec.capture(page, "consulta", "finalizando", { widths: [1440], full: false }); console.log("✓ consulta/finalizando") } finally { release() }
    await page.getByText(/^(Consulta guardada|Guardada) en el historial$/).waitFor()
    await page.unroute(draftApi)
    await shot(page, "consulta", "confirmada")
    await page.getByRole("button", { name: "Corregir consulta", exact: true }).click(); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
    await shot(page, "consulta", "correccion", { widths: [1440], full: false })
  })
  rec.skip("consulta", "no-autor", "Requiere una consulta confirmada de otro profesional del mismo hospital; se maqueta solo en Después.")
  await rec.step("entregas", "inicial", async () => { await page.goto(`${base}/consultations/${id.c1}/care-deliveries`); await page.getByRole("heading", { name: /Entrega al paciente|Entregar al cuidado/ }).waitFor(); await page.getByText(/Todavía no entregaste|Sin publicaciones/).first().waitFor(); await shot(page, "entregas", "inicial") })

  // ── Métricas ──────────────────────────────────────────────────────────────
  await rec.step("metricas", "con-datos", async () => { await page.goto(base + "/metrics?period=all"); await page.getByRole("heading", { name: "Métricas", exact: true }).waitFor(); await shot(page, "metricas", "con-datos")
    await crop(page, "titulo-metricas", page.locator("main h1"))
    await crop(page, "bloque-triage", page.getByRole("heading", { name: /Triage|Prioridad orientativa registrada/ }).locator("xpath=ancestor::section[1]"), { maxHeight: 560 }) })
  await rec.step("metricas", "personalizar", async () => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(base + "/metrics?period=all"); await page.getByRole("button", { name: "Personalizar", exact: true }).click(); await page.getByRole("dialog").waitFor(); await page.waitForTimeout(400)
    await shot(page, "metricas", "personalizar", { widths: [1440], full: false })
  })
  await rec.step("metricas", "registros", async () => {
    await page.goto(base + "/metrics?period=all"); await page.getByRole("link", { name: /Urgente/ }).first().click()
    await page.waitForURL(/metrics\/records/); await shot(page, "metricas", "registros")
  })
  await rec.step("metricas", "vacias", async () => { await page.goto(base + "/metrics?period=previous"); await page.waitForTimeout(1500); await shot(page, "metricas", "vacias", { widths: [390, 1440] }) })
  await rec.step("metricas", "periodo", async () => { await page.goto(base + `/metrics?period=custom&start=${today.slice(0, 8)}01&through=${today}`); await page.getByRole("button", { name: "Aplicar", exact: true }).waitFor(); await page.waitForTimeout(1200); await shot(page, "metricas", "periodo", { widths: [1440], full: false }) })

  // ── Perfil y administración ──────────────────────────────────────────────
  await rec.step("perfil", "medico", async () => { await page.goto(base + "/profile"); await page.getByLabel("Nombre y apellido", { exact: true }).waitFor(); await shot(page, "perfil", "medico") })
  const ownRows = async () => page.evaluate((e) => { for (const row of document.querySelectorAll("tbody tr")) if (!row.textContent.includes(e) && !row.textContent.includes("Ficticia") && !row.textContent.includes("Ficticio")) row.hidden = true }, email)
  const adminHeading = () => page.getByRole("heading", { name: /^Administración/, level: 1 }).waitFor()
  await rec.step("admin", "inicio", async () => { await page.goto(base + "/admin"); await adminHeading(); await shot(page, "admin", "inicio", { prepare: ownRows }) })
  await rec.step("admin", "invitar", async () => { await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(base + "/admin"); await adminHeading(); await page.getByRole("button", { name: "Invitar personal" }).click(); await page.getByRole("dialog").waitFor(); await page.waitForTimeout(400); await shot(page, "admin", "invitar", { widths: [1440], full: false }); await page.keyboard.press("Escape") })
  await rec.step("admin", "gestionar", async () => { await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(base + "/admin"); await adminHeading(); await page.getByRole("button", { name: /^Gestionar/ }).first().click(); await page.getByRole("dialog").waitFor(); await page.waitForTimeout(400); await shot(page, "admin", "gestionar", { widths: [1440], full: false }); await page.keyboard.press("Escape") })
  await rec.step("admin", "uso", async () => { await page.goto(base + "/admin/uso"); await adminHeading(); await shot(page, "admin", "uso", { prepare: ownRows, full: false }) })
  await rec.step("admin", "hospitales", async () => { await page.goto(base + "/admin/hospitals"); await adminHeading(); await shot(page, "admin", "hospitales", { full: false }) })
  await rec.step("admin", "hospital-editar", async () => { await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(base + "/admin/hospitals"); await adminHeading(); await page.getByRole("button", { name: /^Editar/ }).first().click(); await page.getByRole("dialog").waitFor(); await page.waitForTimeout(400); await shot(page, "admin", "hospital-editar", { widths: [1440], full: false }); await page.keyboard.press("Escape") })
  await rec.step("admin", "cuidado", async () => { await page.goto(base + "/admin/cuidado"); await adminHeading(); await page.waitForTimeout(800); await shot(page, "admin", "cuidado") })
  await rec.step("admin", "cuidado-ficha", async () => {
    await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(base + "/admin/cuidado"); await adminHeading()
    const center = await page.getByLabel("Hospital activo").locator("option", { hasText: "Paula Ficticia" }).first().getAttribute("value"); await page.getByLabel("Hospital activo").selectOption(center); await page.getByLabel("Nombre o documento de la ficha").fill("30123456")
    await page.getByRole("button", { name: "Buscar fichas" }).click(); await page.getByRole("group", { name: "Resultados de fichas" }).getByRole("button").first().click()
    await page.getByRole("region", { name: "Accesos de la ficha" }).waitFor(); await page.waitForTimeout(800); await shot(page, "admin", "cuidado-ficha", { widths: [1440] })
  })

  // ── Agenda y secretaría (demo persistente, solo lectura) ─────────────────
  const demoFile = ".env.hospital-demo.json"
  if (fs.existsSync(demoFile)) {
    const demo = JSON.parse(fs.readFileSync(demoFile, "utf8"))
    const day = demo.day
    const { context: dc, page: dp } = await newContext()
    await login(dp, demo.accounts.doctor.email, demo.accounts.doctor.password)
    const agenda = (q) => `${base}/schedule?${new URLSearchParams({ day, ...q })}`
    await rec.step("agenda", "dia", async () => { await dp.goto(agenda({ view: "day", tab: "calendar" })); await dp.locator(".rbc-calendar, .rbc-time-view").first().waitFor(); await shot(dp, "agenda", "dia", { full: false })
      await crop(dp, "titulo-agenda", dp.locator("main h1").locator("xpath=.."), { maxHeight: 200 })
      await crop(dp, "pestanas-agenda", dp.locator('[role="tablist"]').first()) })
    await rec.step("agenda", "semana", async () => { await dp.goto(agenda({ view: "week", tab: "calendar" })); await dp.locator(".rbc-calendar, .rbc-time-view").first().waitFor(); await shot(dp, "agenda", "semana", { widths: [1440], full: false }) })
    await rec.step("agenda", "mes", async () => { await dp.goto(agenda({ view: "month", tab: "calendar" })); await dp.locator(".rbc-month-view").first().waitFor(); await shot(dp, "agenda", "mes", { widths: [1440], full: false }) })
    await rec.step("agenda", "recepcion", async () => { await dp.goto(agenda({ view: "day", tab: "reception" })); await shot(dp, "agenda", "recepcion") })
    await rec.step("agenda", "controles", async () => { await dp.goto(agenda({ view: "day", tab: "requests" })); await shot(dp, "agenda", "controles", { widths: [1440] }) })
    for (const w of [1440, 390]) {
      await rec.step("agenda", "turno", async () => {
        await dp.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 })
        await dp.goto(agenda({ view: "day", tab: "calendar" })); await dp.locator(".rbc-event").filter({ hasText: "Bruno" }).first().click()
        await dp.getByRole("dialog").waitFor(); await shot(dp, "agenda", "turno", { widths: [w], full: false }); await dp.keyboard.press("Escape")
      })
      await rec.step("agenda", "cancelar", async () => {
        await dp.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 })
        await dp.goto(agenda({ view: "day", tab: "calendar" })); await dp.locator(".rbc-event").filter({ hasText: "Bruno" }).first().click()
        await dp.getByRole("dialog").getByRole("button", { name: "Cancelar turno" }).click(); await dp.getByLabel("Motivo administrativo").waitFor()
        await shot(dp, "agenda", "cancelar", { widths: [w], full: false }); await dp.keyboard.press("Escape")
      })
      await rec.step("agenda", "nuevo-turno", async () => {
        await dp.setViewportSize({ width: w, height: w > 1000 ? 900 : 844 })
        await dp.goto(agenda({ view: "day", tab: "calendar" })); await dp.getByRole("button", { name: "Nuevo turno" }).first().click()
        await dp.getByRole("dialog").waitFor(); await shot(dp, "agenda", "nuevo-turno", { widths: [w], full: false }); await dp.keyboard.press("Escape")
      })
    }
    await rec.step("agenda", "horarios", async () => {
      await dp.setViewportSize({ width: 1440, height: 900 })
      await dp.goto(agenda({ view: "day", tab: "calendar" })); await dp.getByRole("button", { name: "Horarios y ausencias" }).first().click()
      await dp.getByRole("dialog").waitFor(); await shot(dp, "agenda", "horarios", { widths: [1440], full: false })
    })
    await rec.step("agenda", "ausencias", async () => {
      await dp.goto(agenda({ view: "day", tab: "calendar" })); await dp.getByRole("button", { name: "Horarios y ausencias" }).first().click()
      await dp.getByRole("dialog").getByRole("tab", { name: /Ausencias y cambios/ }).click(); await dp.waitForTimeout(300); await shot(dp, "agenda", "ausencias", { widths: [1440], full: false })
    })
    await dc.close()
    const { context: sc, page: sp } = await newContext()
    await login(sp, demo.accounts.secretary.email, demo.accounts.secretary.password)
    await rec.step("secretaria", "agenda", async () => { await sp.goto(agenda({ view: "day", tab: "calendar" })); await sp.locator(".rbc-calendar, .rbc-time-view").first().waitFor(); await shot(sp, "secretaria", "agenda", { full: false }) })
    await rec.step("secretaria", "pacientes", async () => { await sp.goto(base + "/patients"); await shot(sp, "secretaria", "pacientes", { widths: [1440] }) })
    await rec.step("secretaria", "perfil", async () => { await sp.goto(base + "/profile"); await shot(sp, "secretaria", "perfil", { widths: [1440] }) })
    await sc.close()
  } else {
    rec.skip("agenda", "*", "Sin .env.hospital-demo.json: ejecutar scripts/seed-hospital-demo.mjs para capturar la agenda.")
  }
} finally {
  if (browser) await browser.close()
  rec.results.pageErrors = [...new Set(pageErrors)]
  rec.save()
  // Limpieza de fixtures propios (mismo criterio que check-visual-colors.mjs).
  const q = []
  if (doctor) q.push(`begin; select set_config('request.jwt.claim.sub','${doctor}',true); delete from doctor_invitations where invited_by='${doctor}'; delete from password_reset_requests where created_by='${doctor}'; delete from consultations where doctor_id='${doctor}'; delete from patient_registration_attempts where doctor_id='${doctor}'; delete from patients where doctor_id='${doctor}'; delete from audit_logs where actor_id='${doctor}'; delete from admin_users where user_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`)
  // voice_start crea un perfil de personal y un "Centro ficticio" para la médica sin hospital: se eliminan también.
  if (doctor) q.push(`begin; create temp table own_hospitals on commit drop as select hospital_id from staff_profiles where user_id='${doctor}'; delete from staff_profiles where user_id='${doctor}'; delete from hospitals h where h.id in (select hospital_id from own_hospitals) and h.name like 'Centro ficticio%' and not exists (select 1 from staff_profiles s where s.hospital_id=h.id); commit;`)
  if (resetUser) q.push(`delete from staff_profiles where user_id='${resetUser}';`)
  if (hospital) q.push(`delete from hospitals where id='${hospital}';`)
  for (const s of q) { try { sql(s) } catch (e) { console.error("Limpieza parcial:", e.message.split("\n")[0]) } }
  for (const u of [doctor, resetUser].filter(Boolean)) {
    const r = await admin.auth.admin.deleteUser(u).catch((e) => ({ error: e }))
    if (r?.error) console.error("No se pudo eliminar la cuenta de prueba", u, r.error.message)
  }
  await client.auth.signOut().catch(() => {})
  console.log(`Capturas: ${rec.results.captures.length} · omitidas: ${rec.results.skipped.length} · errores: ${rec.results.errors.length}`)
}
