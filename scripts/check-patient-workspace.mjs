// Solo Supabase local; datos ficticios. No imprime identificadores ni datos personales.
import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
const s = JSON.parse(fs.readFileSync("/tmp/patient-registration-supabase.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.PATIENT_WORKSPACE_URL || "http://127.0.0.1:3114"
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/)
const out = process.env.PATIENT_WORKSPACE_OUTPUT || "docs/ux/evidence/patient-workspace"
fs.mkdirSync(out, { recursive: true })
const results = []
const check = (label) => {
  results.push(label)
  console.log("OK:", label)
}
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const doctors = []
async function doctor() {
  const email = `registration-${randomUUID()}@example.test`,
    password = randomBytes(24).toString("hex")
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  assert.ifError(error)
  const id = data.user.id
  doctors.push(id)
  assert.ifError(
    (
      await admin
        .from("doctors")
        .insert({ id, email, name: "Profesional ficticio", license_number: "TEST" })
    ).error,
  )
  return { id, email, password }
}
let browser
try {
  const a = await doctor(),
    b = await doctor()
  const id = randomUUID(),
    other = randomUUID()
  const patient = {
    id,
    doctor_id: a.id,
    full_name: "Florencia Toledo",
    first_name: "Florencia",
    last_name: "Toledo",
    dni: "28450123",
    birth_date: "1983-03-12",
    email: "florencia@example.test",
    country: "AR",
    locality: "San Miguel de Tucumán",
    coverage_status: "with_coverage",
    coverage: "OSDE",
    nationalities: ["AR"],
    address: "Av. Sarmiento 123",
    apartment: "2° B",
  }
  assert.ifError(
    (
      await admin.from("patients").insert(
        [
          patient,
          { id: other, doctor_id: b.id, full_name: "Ajeno" },
          ...Array.from({ length: 12 }, (_, i) => ({
            doctor_id: a.id,
            full_name: `Paciente ficticio ${i}`,
          })),
        ],
        { defaultToNull: false },
      )
    ).error,
  )
  const statuses = ["draft", "summarized", "transcribed", "ai_generated", "validated"]
  const rows = Array.from({ length: 13 }, (_, i) => ({
    id: randomUUID(),
    doctor_id: a.id,
    patient_id: id,
    status: statuses[i % 5],
    created_at: `2026-09-${String(25 - i).padStart(2, "0")}T13:30:00Z`,
    clinical_summary: `Resumen guardado ficticio ${i}`,
    structured_data: { motivoConsulta: `Control ficticio ${i}` },
    follow_up_required: true,
    follow_up_date: "2026-10-28",
  }))
  assert.ifError((await admin.from("consultations").insert(rows)).error)
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(a.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(a.password)
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
  await page.waitForURL(base + "/")
  assert.equal(
    (await page.request.post(`${base}/api/patients/${other}/history`, { data: {} })).status(),
    404,
  )
  assert.equal(
    (await page.request.post(`${base}/api/patients/${id}/history`, { data: { page: 0 } })).status(),
    400,
  )
  for (const [status, count] of [
    ["all", 13],
    ["pending", 11],
    ["validated", 2],
  ]) {
    const r = await page.request.post(`${base}/api/patients/${id}/history`, { data: { status } })
    assert.equal(r.status(), 200)
    assert.equal((await r.json()).total, count)
  }
  check(
    "Historial real: conteos, estados explícitos, validación de filtros y aislamiento por médico",
  )
  await page.goto(base + "/patients")
  await page.addStyleTag({ content: "nextjs-portal { display:none !important }" })
  await page.getByRole("button", { name: "Ver ficha", exact: true }).first().click()
  await page.getByRole("heading", { name: "Florencia Toledo", exact: true }).waitFor()
  const scroll = page.getByTestId("quick-scroll")
  // A roomy viewport may fit the compact ficha: expand real followups to exercise overflow.
  if (await scroll.evaluate(el => el.scrollHeight <= el.clientHeight))
    await page.getByRole("button", { name: /Ver otros seguimientos/ }).click()
  await scroll.evaluate((el) => (el.scrollTop = 200))
  const position = await scroll.evaluate((el) => el.scrollTop)
  assert(position > 0)
  await scroll.hover()
  const y = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 2000)
  await page.waitForTimeout(200)
  assert.equal(await page.evaluate(() => scrollY), y)
  await page.locator("#quick-read-data").click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("heading", { name: "Datos del paciente", exact: true }).waitFor()
  await dialog.getByRole("tab", { name: "Contacto y domicilio", exact: true }).click()
  await dialog.getByText("florencia@example.test", { exact: true }).waitFor()
  await page.screenshot({ path: out + "/datos-lectura-desktop.png" })
  await dialog.getByRole("button", { name: "Editar datos", exact: true }).click()
  await page.getByLabel("Email", { exact: true }).fill("correo-invalido")
  await dialog.getByRole("tab", { name: "Cobertura", exact: true }).click()
  await dialog.getByRole("button", { name: "Guardar cambios", exact: true }).click()
  await page.getByText("Ingresá un email válido", { exact: true }).waitFor()
  assert.equal(await page.getByLabel("Email", { exact: true }).inputValue(), "correo-invalido")
  assert(await dialog.getByRole("tab", { name: /Contacto y domicilio.*Error/ }).count())
  let asked = false
  page.once("dialog", (d) => {
    asked = true
    return d.dismiss()
  })
  await page.mouse.click(10, 10)
  assert(asked)
  assert.equal(await dialog.count(), 1)
  page.once("dialog", (d) => d.dismiss())
  await page.keyboard.press("Escape")
  assert.equal(await dialog.count(), 1)
  await page.getByLabel("Email", { exact: true }).fill("actualizado@example.test")
  await dialog.getByRole("tab", { name: "Cobertura", exact: true }).click()
  await page.getByLabel("Obra social / prepaga", { exact: true }).fill("Cobertura editada")
  await dialog.getByRole("tab", { name: /Contacto y domicilio/ }).click()
  let calls = 0,
    fail = true,
    sent

  await page.route(`**/api/patients/${id}`, async (route) => {
    if (route.request().method() !== "PATCH") return route.continue()
    calls++
    sent = route.request().postDataJSON()
    if (fail) {
      fail = false
      return route.fulfill({ status: 500, json: { error: "Fallo recuperable de prueba" } })
    }
    return route.continue()
  })
  await dialog.getByRole("button", { name: "Guardar cambios", exact: true }).click()
  await page.getByText("Fallo recuperable de prueba").waitFor()
  assert.equal(
    await page.getByLabel("Email", { exact: true }).inputValue(),
    "actualizado@example.test",
  )
  await dialog.getByRole("button", { name: "Guardar cambios", exact: true }).dblclick()
  await page.getByText("Datos guardados.", { exact: true }).waitFor()
  assert.equal(calls, 2)
  await page.unroute(`**/api/patients/${id}`)
  const stored = (await admin.from("patients").select("email,admin_version").eq("id", id).single())
    .data
  assert.equal(stored.email, "actualizado@example.test")
  const invalid = await page.request.patch(`${base}/api/patients/${id}`, {
    data: { ...sent, registration: { ...sent.registration, email: "mal" } },
  })
  assert.equal(invalid.status(), 400)
  assert((await invalid.json()).errors.email)
  const repeated = await page.request.patch(`${base}/api/patients/${id}`, { data: sent })
  assert.equal(repeated.status(), 200)
  assert.equal((await repeated.json()).patient.admin_version, stored.admin_version)
  const conflict = await page.request.patch(`${base}/api/patients/${id}`, {
    data: { ...sent, registration: { ...sent.registration, email: "conflicto@example.test" } },
  })
  assert.equal(conflict.status(), 409)
  check(
    "Servidor: validación de campos, recuperación de respuesta perdida sin nueva escritura y conflicto de versión",
  )
  await dialog.getByRole("button", { name: "Cerrar", exact: true }).click()
  await page.locator("#quick-read-data:focus").waitFor()
  await page.getByText("actualizado@example.test", { exact: true }).waitFor()
  await page.getByRole("table").getByText("Cobertura editada", { exact: true }).waitFor()
  assert((await scroll.evaluate((el) => el.scrollTop)) >= 0)
  check(
    "Scroll independiente; lectura/edición; pestañas conservan cambios; validación; Escape protegido; reintento y doble envío; ficha actualizada y foco devuelto",
  )
  let historyFails = true
  await page.route(`**/api/patients/${id}/history`, async (route) => {
    if (historyFails) {
      return route.fulfill({ status: 500, json: { error: "Prueba" } })
    }
    return route.continue()
  })
  await page.locator("#quick-history").click()
  await dialog.getByRole("button", { name: "Reintentar historial" }).waitFor()
  historyFails = false
  await dialog.getByRole("button", { name: "Reintentar historial" }).click()
  await dialog.getByText("Control ficticio 0", { exact: true }).waitFor()
  await dialog.getByRole("button", { name: "Ver resumen", exact: true }).first().click()
  await dialog.getByText("Resumen guardado ficticio 0", { exact: true }).waitFor()
  await dialog.getByRole("button", { name: "Ver resumen", exact: true }).first().click()
  assert.equal(
    await dialog.getByRole("button", { name: "Ocultar resumen", exact: true }).count(),
    1,
  )
  await dialog.getByRole("button", { name: "Confirmadas", exact: true }).click()
  await dialog.getByText("Control ficticio 4", { exact: true }).waitFor()
  assert.equal(await dialog.locator("article").count(), 2)
  await dialog.getByRole("button", { name: "Todas", exact: true }).click()
  await dialog.getByText("Control ficticio 0", { exact: true }).waitFor()
  await dialog.getByRole("button", { name: "Siguiente", exact: true }).click()
  await dialog.getByText("Control ficticio 5", { exact: true }).waitFor()
  await dialog.getByRole("button", { name: "Ver resumen", exact: true }).first().click()
  const detail = dialog.getByRole("link", { name: "Ver detalle completo →", exact: true }).nth(3)
  await detail.scrollIntoViewIfNeeded()
  const historyScroll = await dialog.locator("[aria-busy]").evaluate((el) => el.scrollTop)
  await detail.click()
  await page.waitForURL(/\/consultations\//)
  await page.goBack()
  await page.getByRole("heading", { name: "Historial de consultas", exact: true }).waitFor()
  await dialog.getByText("Control ficticio 5", { exact: true }).waitFor()
  assert.equal(
    await dialog.getByRole("button", { name: "Ocultar resumen", exact: true }).count(),
    1,
  )
  await page.waitForFunction(
    (expected) =>
      Math.abs(document.querySelector('[role="dialog"] [aria-busy]').scrollTop - expected) < 2,
    historyScroll,
  )
  await page.unroute(`**/api/patients/${id}/history`)
  await page.screenshot({ path: out + "/historial-desktop.png" })
  await page.keyboard.press("Tab")
  assert(await page.evaluate(() => !!document.activeElement.closest('[role="dialog"]')))
  await page.keyboard.press("Escape")
  await page.locator("#quick-history:focus").waitFor()
  check(
    "Historial: filtros, paginación, resumen único, detalle y vuelta con página/expansión, teclado",
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addStyleTag({ content: "nextjs-portal { display:none !important }" })
  await page.getByRole("dialog").getByText("Florencia Toledo", { exact: true }).waitFor()
  await page.locator("#quick-edit-data").click()
  await dialog.getByRole("heading", { name: "Datos del paciente", exact: true }).waitFor()
  assert.equal(await dialog.count(), 1)
  await dialog.getByRole("tab", { name: "Contacto y domicilio", exact: true }).click()
  await page.getByLabel("Localidad", { exact: true }).fill("Localidad sin guardar")
  page.once("dialog", (d) => d.accept())
  await dialog.getByRole("button", { name: "Cancelar edición", exact: true }).click()
  await dialog.getByRole("button", { name: "Cerrar", exact: true }).click()
  await page.locator("#quick-edit-data:focus").waitFor()
  await page.locator("#quick-history").click()
  await dialog.getByRole("heading", { name: "Historial de consultas", exact: true }).waitFor()
  await dialog.getByText("Control ficticio 5", { exact: true }).waitFor()
  assert.equal(await dialog.count(), 1)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: out + "/historial-mobile.png" })
  await page.keyboard.press("Escape")
  await page.locator("#quick-history:focus").waitFor()
  await page.screenshot({ path: out + "/ficha-mobile.png" })
  check(
    "Móvil: un solo modal, cancelación con descarte, regreso a ficha y foco, sin desborde horizontal",
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  const choices = page.getByRole("button", { name: "Ver ficha", exact: true })
  const delayedId = (await choices.nth(1).getAttribute("id")).replace("quick-", "")
  const latestName = await choices
    .nth(2)
    .locator("xpath=ancestor::tr")
    .locator("td")
    .first()
    .locator("p")
    .first()
    .textContent()
  await page.route(`**/api/patients/${delayedId}/quick`, async (route) => {
    const response = await route.fetch()
    await new Promise((resolve) => setTimeout(resolve, 700))
    await route.fulfill({ response }).catch(() => {})
  })
  await choices.nth(1).click()
  await choices.nth(2).click()
  await page.getByRole("heading", { name: latestName, exact: true }).waitFor()
  await page.waitForTimeout(900)
  await page.getByRole("heading", { name: latestName, exact: true }).waitFor()
  assert.equal(await page.getByTestId("quick-scroll").evaluate((el) => el.scrollTop), 0)
  await page.getByText("Sin consultas", { exact: true }).last().waitFor()
  await page.screenshot({ path: out + "/ficha-desktop.png" })
  check("Cambio rápido de paciente: respuesta anterior ignorada, scroll reiniciado y estado vacío")
  assert.deepEqual(errors, [])
  fs.writeFileSync(out + "/resultados.json", JSON.stringify(results, null, 2) + "\n")
} finally {
  if (browser) await browser.close()
  for (const id of doctors) {
    execFileSync(
      "psql",
      [
        "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        `select set_config('request.jwt.claim.sub','${id}',false); delete from consultation_usage_events where doctor_id='${id}'; delete from partial_reviews where doctor_id='${id}'; delete from partial_review_cycles where consultation_id in (select id from consultations where doctor_id='${id}'); delete from consultations where doctor_id='${id}'; delete from patient_registration_attempts where doctor_id='${id}'; delete from patients where doctor_id='${id}'; delete from audit_logs where actor_id='${id}'; delete from doctors where id='${id}';`,
      ],
      { stdio: "pipe" },
    )
    assert.ifError((await admin.auth.admin.deleteUser(id)).error)
  }
}
