// Production-browser evidence with owned local fixtures; never calls an AI provider.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
import { checkPaletteContrast } from "./lib/visual-contrast.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const settings = localTestSettings(), base = "http://127.0.0.1:3121"
const stage = process.env.VISUAL_STAGE || "after"
assert(["before", "after"].includes(stage))
const out = process.env.VISUAL_OUTPUT || `docs/ux/evidence/visual-colors/${stage}`
fs.mkdirSync(out, { recursive: true })
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const { emptyDocument } = load("lib/voice/contracts.ts")
const sql = q => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const errors = [], captures = [], checks = [], contrast = []
let doctor, browser, page, passed = false
async function rpc(name, args) { const r = await client.rpc(name, args); assert.ifError(r.error); assert.equal(r.data.status, 200); return r.data }
async function command(id, payload) {
  const current = (await rpc("voice_read", { p_id: id })).record
  return rpc("voice_command", { p_id: id, p_request: { ...payload, operationId: randomUUID(), version: current.version } })
}
async function capture(name, widths = [1440, 390]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 960 })
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: !["ficha", "alta", "seleccion"].includes(name) })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${name} ${width}`)
    captures.push(`${name}-${width}`)
    if (stage === "after" && width === 1440) {
      await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
      const audit = await page.evaluate(async () => {
        const result = await window.axe.run(document.querySelector('[role="dialog"]') || document, { runOnly: ["color-contrast"] })
        return { violations: result.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) })), incomplete: result.incomplete.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })) }
      })
      contrast.push({ name, ...audit })
    }
  }
}
try {
  const email = `visual-${randomUUID()}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error); doctor = created.data.user.id
  assert.ifError((await admin.from("doctors").insert({ id: doctor, email, name: "Profesional de prueba visual", license_number: "VISUAL" })).error)
  assert.ifError((await admin.from("admin_users").insert({ user_id: doctor, email })).error)
  assert.ifError((await client.auth.signInWithPassword({ email, password })).error)
  const confirmed = randomUUID(), draft = randomUUID(), fresh = randomUUID()
  const started = await rpc("voice_start", { p_operation: confirmed, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  const doc = { ...emptyDocument(), reason: "Control de salud · Caso ficticio", summary: "Consulta de prueba para revisar la presentación del documento. La persona refiere mejoría desde el control anterior.\nSe acuerda seguimiento y revisión de los antecedentes.", findings: "Sin hallazgos adicionales informados en este ejemplo.", diagnoses: [{ name: "Hipótesis de ejemplo", status: "provisional", basis: "Caso ficticio para comprobar la interfaz." }], triage: { level: 3, rationale: "Clasificación ficticia para revisar colores y etiquetas.", missing: [] }, followUp: "Control según evolución.", doctorTreatment: "Indicaciones registradas por el profesional de prueba." }
  await command(confirmed, { kind: "save", document: doc }); await command(confirmed, { kind: "finalize", reviewed: true })
  await rpc("voice_start", { p_operation: draft, p_patient: started.patientId }); await command(draft, { kind: "save", document: doc })
  await rpc("voice_start", { p_operation: fresh, p_patient: started.patientId })
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: "es-AR" })
  page.on("pageerror", e => errors.push(e.message)); page.setDefaultTimeout(30000)
  await page.goto(base + "/login"); await capture("acceso")
  if (stage === "after") {
    fs.writeFileSync(out + "/palette-contrast.json", JSON.stringify(await checkPaletteContrast(page), null, 2))
    const signIn = page.getByRole("button", { name: "Ingresar", exact: true })
    const color = await signIn.evaluate(n => getComputedStyle(n).backgroundColor)
    await signIn.hover()
    await page.waitForFunction(({ node, color }) => getComputedStyle(node).backgroundColor !== color, { node: await signIn.elementHandle(), color })
    assert.notEqual(await signIn.evaluate(n => getComputedStyle(n).backgroundColor), color)
    // Desde L1 el campo de contraseña tiene el botón «Mostrar contraseña» antes del envío.
    await page.getByRole("button", { name: "Mostrar contraseña" }).focus(); await page.keyboard.press("Tab")
    assert(await signIn.evaluate(n => n === document.activeElement && n.matches(":focus-visible")))
    await page.screenshot({ path: out + "/foco-acceso.png" })
    checks.push("Paleta, superficies, bordes, hover y foco de teclado verificados")
  }
  await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click(); await page.waitForURL(base + "/")
  await page.getByText("Lucía Ejemplo", { exact: true }).first().waitFor(); await capture("inicio", [1440, 1024, 390, 320])
  if (stage === "after") {
    await page.route("**/api/patients/search", route => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }))
    await page.getByRole("textbox", { name: "Buscar paciente por nombre o DNI" }).fill("Error ficticio")
    await page.getByText("No se pudieron buscar pacientes.", { exact: false }).waitFor()
    await capture("busqueda-error", [1440])
    await page.unroute("**/api/patients/search")
    await page.getByRole("textbox", { name: "Buscar paciente por nombre o DNI" }).fill("Sincoincidenciaficticia")
    await page.getByText("No hay pacientes que coincidan con la búsqueda.", { exact: true }).waitFor()
    await capture("busqueda-vacia", [390])
  }
  await page.goto(base + "/patients"); await page.getByText("Lucía Ejemplo", { exact: true }).first().waitFor(); await capture("pacientes", [1440, 1024, 390, 320])
  await page.goto(`${base}/patients/${started.patientId}`); await page.getByRole("heading", { name: "Historial de este paciente" }).waitFor(); await capture("historial-paciente")
  await page.goto(base + "/patients/new"); await page.getByRole("dialog").waitFor(); await capture("alta-completa")
  await page.goto(base + "/consultations"); await page.getByText("Lucía Ejemplo", { exact: true }).first().waitFor(); await capture("consultas", [1440, 1024, 390, 320])
  await page.goto(base + "/metrics?period=all"); await page.getByRole("heading", { name: "Métricas", exact: true }).waitFor(); await page.waitForFunction(() => ![...document.querySelectorAll("[role=status]")].some(n => n.textContent === "Cargando…")); await capture("metricas", [1440, 1024, 390, 320])
  if (stage === "after") {
    await page.getByRole("link", { name: "Urgente", exact: true }).click()
    await page.getByRole("link", { name: /Consulta 1/ }).waitFor(); await capture("registros-metricas")
    await page.goto(base + "/metrics?period=previous")
    await page.waitForFunction(() => ![...document.querySelectorAll("[role=status]")].some(n => n.textContent === "Cargando…"))
    await capture("metricas-vacias", [390])
  }
  await page.goto(base + "/profile"); await page.getByLabel("Nombre y apellido", { exact: true }).waitFor(); await capture("perfil")
  await page.goto(base + "/admin"); await page.getByRole("heading", { name: "Administración de BataGris" }).waitFor()
  // Screenshot only the owned fixture rows; retain page structure and headers.
  await page.evaluate(email => { for (const row of document.querySelectorAll("tbody tr")) if (!row.textContent.includes(email) && !row.textContent.includes("Profesional de prueba visual")) row.hidden = true }, email)
  await capture("administracion", [1440, 390, 320])
  await page.goto(`${base}/consultations/${fresh}`); await page.getByRole("heading", { name: "Grabar la consulta", exact: true }).waitFor(); await capture("grabacion")
  await page.goto(`${base}/consultations/${draft}`); await page.getByLabel("Resumen clínico", { exact: true }).waitFor(); await capture("revision", [1440, 1024, 390, 320])
  if (stage === "after") {
    await capture("revision-zoom-equivalente-200", [683])
    // Rework L0: el color queda en la opción elegida y en la etiqueta, no en todo el bloque.
    const group = page.getByRole("group", { name: "Prioridad", exact: true })
    const backgrounds = []
    for (const name of ["1 · Inmediata", "2 · Muy urgente", "3 · Urgente", "4 · Menos urgente", "5 · No urgente", "Información insuficiente"]) {
      await group.getByRole("radio", { name, exact: true }).check()
      backgrounds.push(await group.locator("label:has(input:checked)").evaluate(n => getComputedStyle(n).backgroundColor))
    }
    assert.deepEqual(backgrounds, ["rgb(254, 242, 242)", "rgb(255, 247, 237)", "rgb(254, 252, 232)", "rgb(240, 253, 244)", "rgb(239, 246, 255)", "rgb(248, 250, 252)"])
    await group.getByRole("radio", { name: "3 · Urgente", exact: true }).check()
    await page.getByText("Borrador guardado", { exact: true }).waitFor()
    checks.push("Cinco colores clínicos y estado sin información conservados; viewport equivalente a zoom 200 %")
  }
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.getByRole("button", { name: "Ver / editar ficha", exact: true }).click(); await page.getByRole("dialog", { name: "Datos del paciente", exact: true }).waitFor(); await capture("ficha")
  await page.keyboard.press("Escape"); await page.getByRole("dialog").waitFor({ state: "hidden" })
  await page.goto(`${base}/consultations/${confirmed}`); await page.getByText("Consulta guardada en el historial", { exact: true }).waitFor(); await capture("confirmada")
  const pdf = await page.request.get(`${base}/api/consultations/${confirmed}/final-report`); assert.equal(pdf.status(), 200); fs.writeFileSync(`${out}/consulta.pdf`, await pdf.body())
  await page.goto(base + "/consultations/new"); await page.getByRole("dialog").waitFor(); await page.getByRole("button", { name: /Lucía Ejemplo/ }).waitFor(); await capture("seleccion")
  await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click(); await page.getByRole("heading", { name: "Crear ficha e iniciar consulta" }).waitFor(); await capture("alta")
  await page.goto(base + "/invite/invalid-visual-token"); await capture("invitacion-invalida")
  await page.goto(base + "/reset-password/invalid-visual-token"); await capture("recuperacion-invalida")
  checks.push("Pantallas activas, modales y PDF con fixtures locales propios; sin overflow")
  if (stage === "after") {
    assert.equal(contrast.reduce((n, p) => n + p.violations.length, 0), 0, "Sin infracciones de contraste en las pantallas auditadas")
    checks.push("Sin infracciones de contraste axe-core; colores y superficies comprobados por paleta")
  }
  assert.deepEqual(errors, [])
  passed = true
} catch (error) {
  if (page) await page.screenshot({ path: out + "/fallo.png", fullPage: true }).catch(() => {})
  throw error
} finally {
  if (browser) await browser.close()
  if (doctor) {
    sql(`begin; select set_config('request.jwt.claim.sub','${doctor}',true); delete from consultations where doctor_id='${doctor}'; delete from patient_registration_attempts where doctor_id='${doctor}'; delete from patients where doctor_id='${doctor}'; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`)
    await admin.auth.admin.deleteUser(doctor)
  }
  await client.auth.signOut()
  fs.writeFileSync(out + "/contrast.json", JSON.stringify(contrast, null, 2))
  fs.writeFileSync(out + "/results.json", JSON.stringify({ stage, passed, captures, checks, errors }, null, 2))
}
