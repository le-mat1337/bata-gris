// Verificación del lote L3 del rework (consulta; docs/ux/rework, ADR-028) contra el build de producción local
// (127.0.0.1:3121, scripts/visual-test-server.mjs). Fixtures propios, creados y eliminados por el script; sin
// proveedores de IA: la «propuesta de IA» se simula copiando el documento guardado en la base local.
// Uso: node scripts/check-rework-l3.mjs [--out=docs/ux/evidence/rework-L3-consulta/l3]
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
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L3-consulta/l3"
fs.mkdirSync(out, { recursive: true })
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const { emptyDocument } = load("lib/voice/contracts.ts")
const sql = (q) => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const users = {}
const opened = []
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
let hospital, browser, passed = false

async function account(key, name) {
  const email = `rework-l3-${key}-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error)
  const id = created.data.user.id
  users[key] = { id, email, password, name }
  assert.ifError((await admin.from("staff_profiles").insert({ user_id: id, hospital_id: hospital, role: "doctor", name, email })).error)
  assert.ifError((await admin.from("doctors").insert({ id, email, name, license_number: "MP 00000" })).error)
  return users[key]
}
async function rpc(name, a) { const r = await client.rpc(name, a); assert.ifError(r.error); assert.equal(r.data.status, 200, JSON.stringify(r.data).slice(0, 200)); return r.data }
async function command(id, payload) { const v = (await rpc("voice_read", { p_id: id })).record.version; return rpc("voice_command", { p_id: id, p_request: { ...payload, operationId: randomUUID(), version: v } }) }
async function open(width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman", permissions: ["microphone"] })
  const page = await context.newPage()
  opened.push(page)
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  // La protección de trabajo en curso pide confirmar al salir con audio sin terminar: se acepta como haría quien recarga.
  page.on("dialog", (d) => { if (d.type() === "beforeunload") return d.accept(); errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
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
const widths = async (page, label) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 }); await settle(page)
    assert(await noOverflow(page), `${label} desborda a ${width}`)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

try {
  hospital = randomUUID()
  assert.ifError((await admin.from("hospitals").insert({ id: hospital, name: "Centro Médico Ficticio" })).error)
  const doctor = await account("medica", "Dra. Paula Ficticia")
  const other = await account("otro", "Dr. Tomás Ejemplar")
  assert.ifError((await client.auth.signInWithPassword({ email: doctor.email, password: doctor.password })).error)
  const id = { c1: randomUUID(), c2: randomUUID(), d1: randomUUID(), f1: randomUUID() }
  const lucia = await rpc("voice_start", { p_operation: id.c1, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  await rpc("voice_start", { p_operation: id.f1, p_identity: { first_name: "Marcos", last_name: "Ficticio", full_name: "Marcos Ficticio", no_last_name: false, dni: "28999111", document_type: "dni", document_country: "AR", birth_date: "1958-06-12" } })
  const confirmedDoc = { ...emptyDocument(), reason: "Control de presión arterial", summary: "Consulta de control ficticia.", diagnoses: [{ name: "Hipertensión arterial en seguimiento", status: "confirmado", basis: "Registros ficticios." }], doctorTreatment: "Continúa con la medicación habitual.", followUp: "Control en un mes.", triage: { level: 4, rationale: "Paciente estable.", missing: [] } }
  await command(id.c1, { kind: "save", document: confirmedDoc })
  await command(id.c1, { kind: "finalize", reviewed: true })
  await rpc("voice_start", { p_operation: id.c2, p_patient: lucia.patientId })
  await command(id.c2, { kind: "save", document: { ...confirmedDoc, reason: "Consulta de otro control", summary: "Segundo control ficticio." } })
  await command(id.c2, { kind: "finalize", reviewed: true })
  await rpc("voice_start", { p_operation: id.d1, p_patient: lucia.patientId })
  const reviewDoc = {
    ...emptyDocument(),
    reason: "Tos y fiebre de 48 horas",
    summary: "Paciente que consulta por tos productiva y fiebre de hasta 38,5 °C desde hace dos días.",
    findings: "Temperatura 38,1 °C. Faringe congestiva.",
    diagnoses: [
      { name: "Infección respiratoria alta", status: "provisional", basis: "Tos, fiebre y faringe congestiva." },
      { name: "Bronquitis aguda", status: "provisional", basis: "Tos productiva." },
      { name: "Neumonía adquirida en la comunidad", status: "descartado", basis: "Sin crepitantes ni hipoxemia." },
    ],
    recommendations: "Hidratación abundante y reposo relativo.",
    medicationOptions: [{ name: "Antitérmico de primera línea", rationale: "Control sintomático de la fiebre.", references: [{ title: "Guía de práctica clínica (referencia ficticia)", url: "https://example.org/guia" }] }],
    alarms: "Consultar si aparece falta de aire.",
    followUp: "Control en 72 horas si persiste la fiebre.",
    triage: { level: 3, rationale: "Fiebre con estado general conservado.", missing: ["Frecuencia respiratoria"] },
    limitations: ["La transcripción no registró la frecuencia respiratoria."],
  }
  await command(id.d1, { kind: "save", document: reviewDoc })
  // Propuesta de IA simulada en la base local: el borrador queda igual a lo «propuesto».
  sql(`update voice_sessions set ai_output = document, ai_state = 'completed' where consultation_id = '${id.d1}';`)
  await client.auth.signOut()

  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] })
  const { page } = await open(1440)
  await login(page, doctor)

  // 1. Consultas: sin franja ni segundo «Nueva consulta», filtros con cantidad, DNI con puntos y acciones por estado.
  {
    await page.goto(base + "/consultations")
    await page.getByRole("heading", { name: "Consultas", level: 1 }).waitFor()
    await page.getByText("DNI 30.123.456").first().waitFor()
    assert.equal(await page.locator("main").getByRole("button", { name: "Nueva consulta", exact: true }).count(), 0)
    const all = page.getByRole("group", { name: "Estado" }).getByRole("button", { name: /^Todas/ })
    assert.equal(await all.getAttribute("aria-pressed"), "true")
    assert.match(await all.innerText(), /4$/)
    await page.getByRole("link", { name: /^Continuar la consulta de Marcos Ficticio/ }).first().waitFor()
    await page.getByRole("link", { name: /^Ver la consulta de Lucía Ejemplo/ }).first().waitFor()
    await page.getByRole("button", { name: /^PDF de la consulta de Lucía Ejemplo/ }).first().waitFor()
    assert(!UUID.test(await page.locator("main").innerText()), "Sin identificadores internos en la lista")
    await shot(page, "consultas")
    assert.deepEqual(await axe(page, "consultas"), [])
    await page.getByRole("button", { name: /^Por terminar/ }).click()
    await page.getByRole("link", { name: /^Ver la consulta/ }).first().waitFor({ state: "detached" })
    await page.getByLabel("Buscar por nombre, apellido o documento").fill("Gómez")
    await page.getByText("Ninguna consulta coincide", { exact: true }).waitFor()
    await page.getByRole("button", { name: "Quitar filtros" }).click()
    await page.getByText("DNI 30.123.456").first().waitFor()
    await widths(page, "Consultas")
    ok("Consultas: título sin franja, filtros con cantidad, DNI con puntos, «Continuar» o «Ver» y PDF por estado, sin resultados con salida y sin desborde")
  }

  // 2. Nueva consulta: elegir marca al paciente; la consulta empieza al confirmar.
  {
    const before = Number(sql(`select count(*) from consultations where doctor_id='${doctor.id}';`))
    await page.getByRole("banner").getByRole("button", { name: "Nueva consulta" }).click()
    const dialog = page.getByRole("dialog", { name: "Nueva consulta" })
    await dialog.getByText("Elegí al paciente. La consulta empieza cuando confirmás.").waitFor()
    const row = dialog.getByRole("button", { name: /Lucía Ejemplo/ }).first()
    await row.click()
    assert.equal(await row.getAttribute("aria-pressed"), "true")
    await dialog.getByText("Vas a iniciar la consulta con").waitFor()
    assert.equal(Number(sql(`select count(*) from consultations where doctor_id='${doctor.id}';`)), before, "Elegir no crea la consulta")
    await settle(page)
    await shot(page, "nueva-consulta")
    assert.deepEqual(await axe(page, "nueva-consulta"), [])
    await dialog.getByRole("button", { name: "Iniciar consulta con Lucía" }).click()
    await page.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
    assert.equal(Number(sql(`select count(*) from consultations where doctor_id='${doctor.id}';`)), before + 1)
    ok("Nueva consulta: tocar un paciente lo marca y muestra «Vas a iniciar la consulta con…»; la consulta se crea solo con «Iniciar consulta con Lucía»")
  }

  // 3. Grabar: encabezado compacto, consentimiento, estado con texto, pausa e interrupción con recuperación.
  {
    const fresh = `${base}/consultations/${id.f1}`
    await page.goto(fresh)
    await page.locator('.voice-head[data-phase="ready"]').waitFor()
    await page.getByRole("heading", { name: "Consulta", level: 1 }).waitFor()
    assert.equal(await page.locator('.voice-head [aria-current="step"] [data-step-title]').innerText(), "Grabar")
    assert(await page.getByRole("button", { name: "Iniciar grabación" }).isDisabled())
    await page.getByText("Se habilita al confirmar el consentimiento.").waitFor()
    await page.getByRole("button", { name: "Escribir consulta" }).waitFor()
    await page.getByText("Privacidad y grabación").click()
    await page.getByText(/se borra al finalizar la consulta o a las 24 horas del inicio/).waitFor()
    await shot(page, "grabar")
    assert.deepEqual(await axe(page, "grabar"), [])
    await page.getByLabel(/Confirmo el consentimiento/).check()
    await page.getByRole("button", { name: "Iniciar grabación" }).click()
    await page.getByRole("button", { name: "Terminar y preparar" }).waitFor()
    await page.locator('.voice-head[data-phase="recording"]').waitFor()
    await page.locator(".voice-head .tag", { hasText: "Grabando" }).waitFor()
    await page.waitForTimeout(1200)
    await shot(page, "grabando")
    await page.getByRole("button", { name: "Pausar", exact: true }).click()
    await page.getByRole("status").filter({ hasText: "En pausa" }).first().waitFor()
    await page.getByText("¿Preferís terminarla por escrito?").waitFor()
    await page.reload()
    await page.getByRole("heading", { name: "Retomar grabación" }).waitFor()
    await page.locator('.voice-head[data-phase="interrupted"]').waitFor()
    await page.getByText("El audio que no llegó a guardarse antes de cerrar no se puede recuperar.").waitFor()
    await shot(page, "recuperacion")
    // Móvil: la ficha va en la barra de contexto y los antecedentes quedan contraídos arriba.
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page)
    assert.equal(await page.getByRole("region", { name: "Ficha del paciente" }).count(), 0, "Sin tarjeta repetida en móvil")
    await page.locator(".consultation-bar").getByText("Marcos Ficticio").waitFor()
    assert.equal(await page.getByRole("button", { name: /^Antecedentes · / }).getAttribute("aria-expanded"), "false")
    await shot(page, "recuperacion")
    await widths(page, "Grabar")
    ok("Grabar: encabezado con pasos, consentimiento obligatorio con ayuda, privacidad a la vista, estado con texto, pausa e interrupción con recuperación; en móvil ficha en la barra y antecedentes contraídos")
  }

  // 4. Preparando y sin preparar (respuestas simuladas en el navegador).
  {
    const fresh = `${base}/consultations/${id.f1}`, api = `${base}/api/consultations/${id.f1}`
    assert.ifError((await client.auth.signInWithPassword({ email: doctor.email, password: doctor.password })).error)
    const snapshot = (await rpc("voice_read", { p_id: id.f1 })).record
    // Solo esta sesión del script: cerrar todas sacaría también al navegador.
    await client.auth.signOut({ scope: "local" })
    for (const ai_state of ["processing", "failed"]) {
      await page.route(api, (route) => (route.request().method() === "GET" ? route.fulfill({ json: { record: { ...snapshot, ai_state } } }) : route.continue()))
      await page.goto(fresh)
      if (ai_state === "processing") {
        await page.getByRole("heading", { name: "Preparando tu consulta" }).waitFor()
        await page.getByRole("button", { name: "Completar manualmente" }).waitFor()
        await page.getByRole("link", { name: "Ir a Consultas" }).waitFor()
        await shot(page, "preparando")
      } else {
        await page.getByRole("heading", { name: "No pudimos preparar el documento" }).waitFor()
        await page.getByRole("button", { name: "Reintentar preparación" }).waitFor()
        await page.getByRole("button", { name: "Completar por escrito" }).waitFor()
        await page.locator('.voice-head[data-phase="failed"]').waitFor()
        await shot(page, "sin-preparar")
        assert.deepEqual(await axe(page, "sin-preparar"), [])
      }
      await page.unroute(api)
    }
    ok("Preparando: qué pasa y que se puede salir, sin barra inventada; sin preparar: reintentar o completar por escrito")
  }

  // 5. Revisión: índice, «Propuesta de IA» / «Editado», aviso de la IA, descartados contraídos y barra con motivo del bloqueo.
  {
    const draft = `${base}/consultations/${id.d1}`
    await page.goto(draft)
    await page.getByRole("heading", { name: "Revisar consulta", level: 1 }).waitFor()
    const index = page.getByRole("navigation", { name: "Secciones del documento" })
    assert.equal(await index.getByRole("link").count(), 5)
    await page.getByText("Antes de revisar, la IA avisa:").waitFor()
    assert.equal(await page.locator("main .tag", { hasText: "Propuesta de IA" }).count(), 5)
    const discarded = page.locator("details", { hasText: "1 descartado · Neumonía adquirida en la comunidad" })
    assert.equal(await discarded.evaluate((n) => n.open), false)
    await page.getByText("Lo que indicaste vos. Se registra aparte de las sugerencias.").waitFor()
    await page.getByText("Escala de cinco niveles inspirada en Manchester. No es Manchester formal.").waitFor()
    await shot(page, "revision", true)
    assert.deepEqual(await axe(page, "revision"), [])
    await page.getByLabel("Motivo de consulta", { exact: true }).fill("Tos y fiebre de 48 horas, sin disnea")
    await page.locator("#sec-relato .tag", { hasText: "Editado" }).waitFor()
    await index.getByRole("link", { name: /Relato \(editado\)/ }).waitFor()
    const status = page.locator(".voice-finalize-bar [role=status]")
    await status.filter({ hasText: /^Cambios pendientes$/ }).waitFor()
    await status.filter({ hasText: /^Borrador guardado$/ }).waitFor({ timeout: 15000 })
    // Descartar un diagnóstico no lo esconde: sigue en su lugar hasta la próxima carga.
    await page.getByRole("group", { name: "Estado del diagnóstico 2", exact: true }).getByRole("radio", { name: "Descartado", exact: true }).check()
    await page.getByRole("heading", { name: "Bronquitis aguda", exact: true }).waitFor()
    assert(await page.getByRole("heading", { name: "Bronquitis aguda", exact: true }).isVisible())
    const summary = page.getByLabel("Resumen clínico", { exact: true })
    const text = await summary.inputValue()
    await summary.fill("")
    await page.locator(".voice-finalize-bar").getByText("Completá el resumen clínico para finalizar.").waitFor()
    assert(await page.getByRole("button", { name: "Finalizar consulta" }).isDisabled())
    await summary.fill(text)
    await status.filter({ hasText: /^Borrador guardado$/ }).waitFor({ timeout: 15000 })
    await widths(page, "Revisión")
    await page.setViewportSize({ width: 390, height: 844 }); await settle(page)
    assert.deepEqual(await axe(page, "revision-390"), [])
    await shot(page, "revision")
    await page.setViewportSize({ width: 1440, height: 900 })
    ok("Revisión: índice de 5 secciones, «Propuesta de IA» que pasa a «Editado» al cambiar, aviso de la IA arriba, descartados contraídos, tratamiento del médico destacado y motivo del bloqueo en la barra")
  }

  // 6. Finalizar, confirmada y corrección.
  {
    await page.getByRole("button", { name: "Finalizar consulta" }).click()
    await page.getByText("Guardada en el historial", { exact: true }).waitFor()
    await page.getByRole("heading", { name: "Consulta confirmada", level: 1 }).waitFor()
    await page.locator('.voice-head [data-state="complete"]').nth(2).waitFor()
    for (const name of ["Siguiente paciente", "Entregar al cuidado"]) await page.getByRole("link", { name }).waitFor()
    for (const name of ["Descargar PDF", "Corregir consulta"]) await page.getByRole("button", { name }).waitFor()
    await page.getByRole("heading", { name: "Próximo control" }).waitFor()
    assert.equal(await page.locator('input[type="date"]').count(), 0, "Sin selector de fecha del navegador")
    await page.getByLabel("Día").fill("5")
    await page.getByRole("button", { name: "Pedir a secretaría" }).click()
    await page.getByText("Escribí una fecha completa: día, mes y año.").waitFor()
    assert(!UUID.test(await page.locator("main").innerText()), "Sin identificadores internos en la confirmada")
    await shot(page, "confirmada", true)
    assert.deepEqual(await axe(page, "confirmada"), [])
    await page.getByRole("button", { name: "Corregir consulta" }).click()
    await page.getByRole("heading", { name: "Corregir consulta", level: 1 }).waitFor()
    await page.getByText("Estás corrigiendo la versión 1").waitFor()
    await page.getByText(/Versiones confirmadas anteriores · 1/).waitFor()
    await shot(page, "correccion")
    ok("Confirmada: resumen con versión y autor, acciones arriba, documento en lectura y próximo control con fecha día/mes/año; corrección explica que la versión confirmada se conserva")
  }

  // 7. Entregas al cuidado: sin identificadores, reglas resumidas y sin círculo explicado.
  {
    await page.goto(`${base}/consultations/${id.c1}/care-deliveries`)
    await page.getByRole("heading", { name: "Entregar al cuidado", level: 1 }).waitFor()
    await page.getByText("Qué recibe el círculo de cuidado").waitFor()
    await page.getByText(/no tiene un círculo de cuidado habilitado/).waitFor()
    await page.getByText("Todavía no entregaste textos de esta consulta.").waitFor()
    assert(!UUID.test(await page.locator("main").innerText()))
    await shot(page, "entregas")
    assert.deepEqual(await axe(page, "entregas"), [])
    await widths(page, "Entregas")
    ok("Entregas al cuidado: encabezado con paciente y versión, reglas en un desplegable, sin círculo explicado y sin identificadores internos")
  }

  // 8. Consulta de otro profesional: solo lectura dentro de la app.
  {
    const second = await open(1440)
    await login(second.page, other)
    await second.page.goto(`${base}/consultations/${id.c2}?returnTo=${encodeURIComponent(`/patients/${lucia.patientId}`)}`)
    await second.page.getByRole("heading", { name: "Consulta de Lucía Ejemplo", level: 1 }).waitFor()
    await second.page.getByText(/Solo quien la registró puede corregirla/).waitFor()
    await second.page.getByRole("link", { name: "Ficha del paciente" }).waitFor()
    assert.equal(await second.page.getByRole("button", { name: "Corregir consulta" }).count(), 0)
    await second.page.getByRole("navigation", { name: "Secciones del documento" }).waitFor()
    await shot(second.page, "otro-profesional")
    assert.deepEqual(await axe(second.page, "otro-profesional"), [])
    await widths(second.page, "Consulta de otro profesional")
    await second.context.close()
    ok("Consulta de otro profesional: dentro de la app, autor y «solo lectura», volver al origen y sin «Corregir consulta»")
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
      // Abrir la consulta de otro profesional queda en la auditoría del hospital ficticio.
      if (hospital) sql(`delete from hospital_audit where hospital_id='${hospital}'; delete from hospitals where id='${hospital}';`)
    } catch (e) { console.error("Limpieza parcial:", e.message.split("\n")[0]) }
    for (const u of Object.values(users)) {
      const r = await admin.auth.admin.deleteUser(u.id).catch((e) => ({ error: e }))
      if (r?.error) console.error("No se pudo eliminar la cuenta de prueba", r.error.message)
    }
  }
  await client.auth.signOut().catch(() => {})
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, errors, audits }, null, 2))
}
console.log(`L3: ${checks.length} comprobaciones correctas.`)
