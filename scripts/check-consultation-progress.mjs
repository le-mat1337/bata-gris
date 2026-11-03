// Owned local fixtures, synthetic microphone, processing responses simulated without AI jobs.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
const { calculateAgeFromBirthDate } = load("lib/consultations/patient.ts")
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const settings = localTestSettings(), base = "http://127.0.0.1:3121", out = process.env.PROGRESS_OUTPUT || "docs/ux/evidence/consultation-progress"
fs.mkdirSync(out, { recursive: true })
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const checks = [], errors = [], audits = []
let doctor, browser, page, passed = false
async function rpc(name, args) {
  const result = await client.rpc(name, args)
  assert.ifError(result.error); assert.equal(result.data.status, 200)
  return result.data
}
// Desde L3 (mockups 09a y 09b): encabezado compacto con los pasos Grabar · Revisar · Finalizar.
async function phase(name, current) {
  await page.locator(`.voice-head[data-phase="${name}"]`).waitFor()
  const active = page.locator('.voice-head [aria-current="step"]')
  assert.equal(await active.count(), current ? 1 : 0)
  if (current) assert.equal(await active.locator("[data-step-title]").innerText(), current)
  checks.push(name)
}
async function capture(name, widths = [1440]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 960 })
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(() => window.scrollTo(0, 0))
    assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1)
    // Ficha visible (C-03): columna derecha alineada con el encabezado en escritorio; barra de contexto en móvil.
    const header = await page.locator(".voice-head").boundingBox()
    if (width >= 1024) {
      assert.equal(await page.getByRole("region", { name: "Ficha del paciente" }).count(), 1)
      const card = await page.getByRole("region", { name: "Ficha del paciente" }).boundingBox()
      assert(Math.abs(header.y - card.y) < 2, "Ficha alineada con el encabezado")
    } else {
      const bar = await page.locator(".consultation-bar").boundingBox()
      assert(bar && bar.y <= 1 && (await page.locator(".consultation-bar").innerText()).includes("Ejemplo"), "Identidad en la barra de contexto")
    }
    await page.screenshot({ path: `${out}/${name}-${width}.png` })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflow ${width}`)
    await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
    const violations = await page.evaluate(async () => (await window.axe.run({ include: [".voice-head", ".voice-rail", ".consultation-bar"] }, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] })).violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.failureSummary) })))
    audits.push({ name, width, violations }); assert.deepEqual(violations, [])
  }
}
try {
  const email = `progress-${randomUUID()}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(created.error); doctor = created.data.user.id
  assert.ifError((await admin.from("doctors").insert({ id: doctor, email, name: "Profesional ficticio", license_number: "TEST" })).error)
  assert.ifError((await client.auth.signInWithPassword({ email, password })).error)
  const id = randomUUID()
  await rpc("voice_start", { p_operation: id, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] })
  page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: "es-AR", permissions: ["microphone"] })
  page.on("pageerror", error => errors.push(error.message))
  page.on("dialog", dialog => dialog.accept())
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL(base + "/inicio")
  const url = `${base}/consultations/${id}`, api = `${base}/api/consultations/${id}`
  await page.goto(url); await phase("ready", "Grabar")
  await capture("inicio", [1440, 1024, 390, 320])
  await page.setViewportSize({ width: 1440, height: 960 })
  const card = page.getByRole("region", { name: "Ficha del paciente" })
  const editButton = card.getByRole("button", { name: "Ver o editar datos", exact: true })
  await editButton.click()
  // Desde L2 (mockup 07): el diálogo lleva el nombre del paciente, la fecha va en día, mes y año y guardar avisa con un mensaje breve.
  const modal = page.getByRole("dialog")
  await modal.getByRole("button", { name: "Editar datos", exact: true }).click()
  await modal.locator("#edit-firstName").fill("Luciana María de los Ángeles")
  await modal.locator("#edit-lastName").fill("Ejemplo Apellido Compuesto")
  await modal.locator("#edit-birthDate").fill("1"); await modal.locator("#edit-birthDate-month").fill("1"); await modal.locator("#edit-birthDate-year").fill("1987")
  await modal.getByRole("button", { name: "Guardar cambios", exact: true }).click()
  await page.getByText("Datos del paciente guardados.", { exact: true }).waitFor()
  await modal.getByRole("button", { name: "Cerrar", exact: true }).first().click()
  await modal.waitFor({ state: "hidden" })
  await page.waitForFunction(n => document.activeElement === n, await editButton.elementHandle())
  await card.getByRole("heading", { name: "Luciana María de los Ángeles Ejemplo Apellido Compuesto", exact: true }).waitFor()
  await card.getByText(new RegExp(`^${calculateAgeFromBirthDate("1987-01-01")} años · `)).waitFor()
  await card.getByText("1 de enero de 1987", { exact: true }).waitFor()
  await capture("ficha-nombre-largo", [1440, 1024, 390, 320])
  // En móvil la ficha se abre desde la barra de contexto y el foco vuelve a «Ficha».
  await page.setViewportSize({ width: 390, height: 960 })
  const fichaButton = page.locator(".consultation-bar").getByRole("button", { name: "Ficha", exact: true })
  await fichaButton.focus(); await page.keyboard.press("Enter")
  await page.getByRole("dialog").getByText("1 de enero de 1987", { exact: true }).waitFor()
  await page.screenshot({ path: `${out}/ficha-desplegada-390.png` })
  await page.keyboard.press("Escape"); await page.getByRole("dialog").waitFor({ state: "hidden" })
  await page.waitForFunction(n => document.activeElement === n, await fichaButton.elementHandle())
  assert.equal(await editButton.isVisible(), false)
  checks.push("Ficha única, nombre largo, edad y datos actualizados, foco restaurado y ficha por teclado en móvil")
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.getByRole("checkbox").check()
  await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click()
  await page.getByRole("button", { name: "Pausar", exact: true }).waitFor()
  await phase("recording", "Grabar")
  // Stop the synthetic clock immediately: no 15-second segment is uploaded.
  await page.getByRole("button", { name: "Pausar", exact: true }).click()
  await phase("paused", "Grabar"); await capture("pausa")
  await page.setViewportSize({ width: 390, height: 960 })
  await page.getByRole("region", { name: "Antecedentes para esta consulta", exact: true }).scrollIntoViewIfNeeded()
  const stopControl = await page.getByRole("button", { name: "Terminar y preparar", exact: true }).boundingBox()
  assert(stopControl && stopControl.y >= 0 && stopControl.y + stopControl.height <= 960, "Controles de grabación accesibles al consultar antecedentes")
  await page.reload(); await phase("interrupted", "Grabar")
  await page.getByRole("heading", { name: "Retomar grabación" }).waitFor()
  checks.push("Recuperación permanece en el paso de grabar")
  const snapshot = (await rpc("voice_read", { p_id: id })).record
  for (const ai_state of ["queued", "processing", "failed"]) {
    await page.route(api, route => route.request().method() === "GET" ? route.fulfill({ json: { record: { ...snapshot, ai_state } } }) : route.continue())
    await page.reload()
    await phase(ai_state === "failed" ? "failed" : "preparing", "Revisar")
    if (ai_state === "processing") {
      await capture("procesando")
      await page.emulateMedia({ reducedMotion: "reduce" })
      assert.equal(await page.locator(".voice-head .tag svg").first().evaluate(n => getComputedStyle(n).animationName), "none")
      await page.emulateMedia({ reducedMotion: "no-preference" })
      await page.getByRole("button", { name: "Completar manualmente", exact: true }).click()
      await phase("manual", "Revisar")
    }
    if (ai_state === "failed") await page.getByText("No pudimos preparar el documento", { exact: true }).waitFor()
    await page.unroute(api)
  }
  await page.reload()
  await page.getByRole("button", { name: "Continuar por escrito", exact: true }).click()
  await phase("manual", "Revisar")
  await page.getByLabel("Resumen clínico", { exact: true }).fill("Caso ficticio para verificar el progreso de la consulta.")
  await page.getByText("Borrador guardado", { exact: true }).waitFor()
  await phase("manual", "Revisar")
  await capture("revision", [1440, 1024, 390, 320])
  await page.reload(); await phase("review", "Revisar")
  let release
  const gate = new Promise(resolve => { release = resolve })
  await page.route(api, async route => {
    if (route.request().method() === "POST" && route.request().postDataJSON().kind === "finalize") await gate
    await route.continue()
  })
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click()
  try { await phase("finalizing", "Finalizar"); await capture("finalizando") } finally { release() }
  await phase("saved", null)
  assert.equal(await page.locator('.voice-head [data-state="complete"]').count(), 3)
  await capture("guardada", [1440, 390])
  await page.unroute(api)
  await page.getByRole("button", { name: "Corregir consulta", exact: true }).click()
  await phase("review", "Revisar")
  await page.getByRole("heading", { name: "Corregir consulta", level: 1 }).waitFor()
  checks.push("Autoguardado no completa; finalización confirmada completa; corrección reabre la revisión")
  await page.route(api, route => route.fulfill({ status: 503, json: { error: "Error ficticio de carga" } }))
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.reload()
  await page.locator('.voice-main [role="alert"]').waitFor()
  assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1)
  assert.equal(await card.count(), 1)
  await page.setViewportSize({ width: 320, height: 960 })
  await page.screenshot({ path: `${out}/error-carga-320.png` })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  checks.push("Ficha única con nombre visible ante un error de carga")
  await page.unroute(api)
  assert.deepEqual(errors, []); passed = true
} catch (error) {
  if (page) await page.screenshot({ path: out + "/fallo.png" }).catch(() => {})
  throw error
} finally {
  if (browser) await browser.close()
  if (doctor) {
    execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: `begin; select set_config('request.jwt.claim.sub','${doctor}',true); delete from consultations where doctor_id='${doctor}'; delete from patient_registration_attempts where doctor_id='${doctor}'; delete from patients where doctor_id='${doctor}'; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`, stdio: ["pipe", "ignore", "pipe"] })
    await admin.auth.admin.deleteUser(doctor)
  }
  await client.auth.signOut()
  fs.writeFileSync(out + "/results.json", JSON.stringify({ passed, checks, audits, errors }, null, 2))
}
console.log(`Progreso: ${checks.length} comprobaciones y ${audits.length} auditorías correctas.`)
