// Verificación del lote L0 del rework (docs/ux/rework, ADR-028) contra el build de producción local (3121) y el
// portal de cuidado (3125). Fixtures propios, creados y eliminados por el script; sin proveedores de IA.
// Uso: node scripts/check-rework-l0.mjs [--out=docs/ux/evidence/rework-L0-fundamentos/l0]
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
const base = "http://127.0.0.1:3121", care = "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L0-fundamentos/l0"
fs.mkdirSync(out, { recursive: true })
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const { emptyDocument } = load("lib/voice/contracts.ts")
const sql = (q) => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const checks = [], errors = []
let nativeDialogs = 0
const ok = (s) => { checks.push(s); console.log("OK:", s) }
let doctor, browser, page, passed = false
async function rpc(name, a) { const r = await client.rpc(name, a); assert.ifError(r.error); assert.equal(r.data.status, 200, JSON.stringify(r.data).slice(0, 200)); return r.data }
async function command(id, payload) { const v = (await rpc("voice_read", { p_id: id })).record.version; return rpc("voice_command", { p_id: id, p_request: { ...payload, operationId: randomUUID(), version: v } }) }

try {
  const email = `rework-l0-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error); doctor = created.data.user.id
  assert.ifError((await admin.from("doctors").insert({ id: doctor, email, name: "Dra. Verificación Ficticia", license_number: "MP 00000" })).error)
  assert.ifError((await client.auth.signInWithPassword({ email, password })).error)
  const confirmed = randomUUID(), draft = randomUUID()
  const started = await rpc("voice_start", { p_operation: confirmed, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  const doc = { ...emptyDocument(), reason: "Control ficticio", summary: "Resumen ficticio para verificar L0.", diagnoses: [{ name: "Hipótesis ficticia", status: "provisional", basis: "Caso ficticio." }], triage: { level: 3, rationale: "Fundamento ficticio.", missing: [] } }
  await command(confirmed, { kind: "save", document: doc }); await command(confirmed, { kind: "finalize", reviewed: true })
  await rpc("voice_start", { p_operation: draft, p_patient: started.patientId }); await command(draft, { kind: "save", document: doc })

  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "es-AR" })
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("dialog", (d) => { nativeDialogs++; d.dismiss() })

  // 1. Tipografía: Inter en el lado médico; desde L9, Nunito Sans (texto) y Montserrat (títulos) en cuidado.
  await page.goto(base + "/login")
  await page.evaluate(() => document.fonts.ready)
  const medicalFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily)
  assert.match(medicalFont, /Inter/, medicalFont)
  assert(await page.evaluate(() => [...document.fonts].some((f) => /Inter/.test(f.family) && f.status === "loaded")), "Inter cargada")
  const carePage = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await carePage.goto(care + "/login/cuidado"); await carePage.evaluate(() => document.fonts.ready)
  assert.match(await carePage.locator(".care-root").first().evaluate((n) => getComputedStyle(n).fontFamily), /Nunito Sans/)
  assert.match(await carePage.locator("h1").first().evaluate((n) => getComputedStyle(n).fontFamily), /Montserrat/)
  await carePage.close()
  ok("Inter en el lado médico; Nunito Sans y Montserrat en el portal de cuidado (L9)")

  await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click(); await page.waitForURL(base + "/inicio")

  // 2. Vocabulario de estado.
  await page.goto(base + "/consultations"); await page.locator('text="Lucía Ejemplo" >> visible=true').first().waitFor()
  await page.getByRole("button", { name: /Confirmadas/ }).waitFor()
  assert.equal(await page.getByRole("button", { name: /^Validadas/ }).count(), 0)
  await page.locator("main").getByText("Por terminar", { exact: true }).first().waitFor()
  assert.equal(await page.locator("main").getByText("Pendiente", { exact: true }).count(), 0)
  await page.goto(base + "/metrics?period=all"); await page.getByRole("heading", { name: "Prioridad orientativa registrada", exact: true }).waitFor()
  ok("Estados «Por terminar» y «Confirmada»; Métricas usa «Prioridad orientativa»")

  // 3. Prioridad: seis opciones, color solo en la elegida, etiqueta con número y nombre.
  await page.goto(`${base}/consultations/${draft}`); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  const group = page.getByRole("group", { name: "Prioridad", exact: true })
  assert.equal(await group.getByRole("radio").count(), 6)
  // Desde L3 cada sección del documento es una tarjeta propia (mockup 09b).
  const block = page.locator("#sec-prioridad")
  assert.equal(await block.evaluate((n) => getComputedStyle(n).backgroundColor), "rgb(255, 255, 255)", "El bloque no se pinta entero")
  await group.getByRole("radio", { name: "4 · Menos urgente", exact: true }).check()
  await block.locator(".pri").filter({ hasText: "Menos urgente" }).waitFor()
  assert.match(await block.locator(".pri").innerText(), /^4\s*(Prioridad 4:\s*)?Menos urgente$/)
  assert.equal(await group.locator("label:has(input:checked)").evaluate((n) => getComputedStyle(n).backgroundColor), "rgb(240, 253, 244)")
  await page.screenshot({ path: `${out}/prioridad-1440.png`, clip: await block.boundingBox() })
  ok("Prioridad con seis opciones a la vista, color solo en la elegida y etiqueta con número")

  // 4. Guardado: el estado vive en la barra y el botón conserva «Finalizar consulta».
  const status = page.locator(".voice-finalize-bar [role=status]"), finalize = page.getByRole("button", { name: "Finalizar consulta", exact: true })
  await status.filter({ hasText: /^Borrador guardado$/ }).waitFor()
  await page.getByLabel("Resumen clínico", { exact: true }).fill("Resumen ficticio editado para verificar L0.")
  await status.filter({ hasText: /^Cambios pendientes$/ }).waitFor()
  assert(await finalize.isDisabled()); assert.equal(await finalize.count(), 1)
  await status.filter({ hasText: /^Borrador guardado$/ }).waitFor({ timeout: 15000 })
  assert(await finalize.isEnabled())
  ok("«Cambios pendientes» y «Borrador guardado» en el indicador; el botón siempre dice «Finalizar consulta»")

  // 5. Diagnóstico presuntivo: índigo con borde punteado.
  const presumptive = page.getByRole("region", { name: "Diagnósticos", exact: true }).locator("label:has(input[value=provisional]:checked)").first()
  assert.equal(await presumptive.evaluate((n) => getComputedStyle(n).borderStyle), "dashed")
  assert.equal(await presumptive.evaluate((n) => getComputedStyle(n).backgroundColor), "rgb(238, 242, 255)")
  ok("Presuntivo en índigo punteado, sin amarillo")

  // 6. Diálogos: cerrar de 44 px rotulado «Cerrar»; confirmación propia con retorno de foco.
  await page.getByRole("button", { name: "Ver o editar datos", exact: true }).click()
  // Desde L2 el diálogo lleva el nombre del paciente y la edición usa el formulario único (mockup 07).
  const modal = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: /Lucía Ejemplo/ }) }); await modal.waitFor()
  await modal.getByRole("button", { name: "Editar datos", exact: true }).click()
  await modal.locator("#edit-firstName").fill("Cambio que se descarta")
  const cancelEdit = modal.getByRole("button", { name: "Cancelar", exact: true })
  await cancelEdit.focus(); await page.keyboard.press("Enter")
  const confirm = page.getByRole("alertdialog"); await confirm.waitFor()
  assert.equal(await confirm.getByRole("heading").innerText(), "¿Descartar los cambios sin guardar?")
  await page.waitForTimeout(400); await page.screenshot({ path: `${out}/confirmacion-1440.png` })
  await confirm.getByRole("button", { name: "Seguir editando", exact: true }).click(); await confirm.waitFor({ state: "hidden" })
  await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Cancelar", null, { timeout: 2000 }) // el foco vuelve al botón de origen
  assert.equal(await modal.locator("#edit-firstName").inputValue(), "Cambio que se descarta", "Seguir editando conserva lo escrito")
  await cancelEdit.click(); await confirm.getByRole("button", { name: "Descartar cambios", exact: true }).click(); await confirm.waitFor({ state: "hidden" })
  await modal.getByRole("button", { name: "Editar datos", exact: true }).waitFor()
  const closeButton = page.getByRole("dialog").getByRole("button", { name: "Cerrar", exact: true }).last()
  const box = await closeButton.boundingBox()
  if (box) assert(box.width >= 44 && box.height >= 44, `Cerrar mide ${box.width}×${box.height}`)
  await page.keyboard.press("Escape"); await modal.waitFor({ state: "hidden" })
  assert.equal(nativeDialogs, 0, "Ninguna confirmación nativa del navegador")
  ok("Confirmación propia con el texto original, foco devuelto al origen y ninguna confirmación nativa")

  // 7. Documento confirmado: prioridad con etiqueta.
  await page.goto(`${base}/consultations/${confirmed}`); await page.getByText("Guardada en el historial", { exact: true }).waitFor()
  await page.locator(".pri").filter({ hasText: "Urgente" }).first().waitFor()
  ok("Documento confirmado muestra la prioridad con número y etiqueta")

  // 8. Navegación sin desborde entre 768 y 1023 px.
  for (const width of [1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto(base + "/consultations"); await page.locator('text="Lucía Ejemplo" >> visible=true').first().waitFor()
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${width}`)
  }
  ok("Sin desborde horizontal a 1440, 1024, 768, 390 y 320 px")
  assert.deepEqual(errors, [])
  passed = true
} finally {
  if (browser) await browser.close()
  if (doctor) {
    try {
      sql(`begin; select set_config('request.jwt.claim.sub','${doctor}',true); delete from consultations where doctor_id='${doctor}'; delete from patient_registration_attempts where doctor_id='${doctor}'; delete from patients where doctor_id='${doctor}'; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`)
      sql(`begin; create temp table own_hospitals on commit drop as select hospital_id from staff_profiles where user_id='${doctor}'; delete from staff_profiles where user_id='${doctor}'; delete from hospitals h where h.id in (select hospital_id from own_hospitals) and h.name like 'Centro ficticio%' and not exists (select 1 from staff_profiles s where s.hospital_id=h.id); commit;`)
    } catch (e) { console.error("Limpieza parcial:", e.message.split("\n")[0]) }
    const r = await admin.auth.admin.deleteUser(doctor)
    if (r.error) console.error("No se pudo eliminar la cuenta de prueba:", r.error.message)
  }
  await client.auth.signOut()
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, errors, nativeDialogs }, null, 2))
}
console.log(`L0: ${checks.length} comprobaciones correctas.`)
