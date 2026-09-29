import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const settings = localTestSettings(),
  base = "http://127.0.0.1:3118"
const sql = (q) =>
  execFileSync("psql", [settings.DB_URL, "-v", "ON_ERROR_STOP=1", "-Atc", q], { encoding: "utf8" }).trim()
const literal = (s) => "'" + s.replaceAll("'", "''") + "'"
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const activation = sql("select enabled from record_runtime"),
  secretHash = sql("select coalesce(verification_secret_hash,'') from clinical_runtime")
const out = "docs/ux/evidence/single-record"
fs.mkdirSync(out, { recursive: true })
const checks = [],
  errors = []
const ok = (message) => {
  checks.push(message)
  console.log("OK:", message)
}
let doctor, browser, page
try {
  sql(
    "update record_runtime set enabled=true; update clinical_runtime set verification_secret_hash=encode(extensions.digest('record-test-secret-at-least-32-characters','sha256'),'hex')",
  )
  const email = `record-${randomUUID()}@example.test`,
    password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(created.error)
  doctor = created.data.user.id
  assert.ifError(
    (
      await admin
        .from("doctors")
        .insert({ id: doctor, email, name: "Profesional ficticio", license_number: "TEST" })
    ).error,
  )
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "es-AR",
    permissions: ["microphone"],
  })
  page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("dialog", (d) => d.accept())
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
  await page.waitForURL(base + "/")
  await page.getByRole("button", { name: "Nueva consulta", exact: true }).click()
  await page.waitForResponse((r) => r.url().endsWith("/api/record-start"))
  await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click()
  await page.keyboard.press("Tab")
  assert(
    await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')),
    "focus stays in patient dialog",
  )
  await page.getByLabel("Nombre", { exact: true }).fill("Lucía")
  await page.getByLabel("Apellido", { exact: true }).fill("Ficticia")
  await page.getByLabel("Número de documento").fill("33456789")
  await page.getByRole("button", { name: "Crear ficha e iniciar consulta", exact: true }).click()
  await page.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
  const first = page.url().split("/").at(-1),
    recordUrl = `/api/consultations/${first}/record`
  const note = page.getByLabel("Registro médico", { exact: true })
  await note.fill(
    "Consulta ficticia simple. Niega fiebre. Evaluación abierta; conducta expectante registrada.",
  )
  await page.getByText("Guardado", { exact: true }).waitFor()
  await page.reload()
  await note.waitFor()
  assert.match(await note.inputValue(), /Niega fiebre/)
  ok("Alta mínima coordinada y recuperación del primer texto sin confirmar resumen")
  assert(await page.getByRole("button", { name: "Finalizar registro revisado", exact: true }).isDisabled())
  await page.getByRole("button", { name: "Revisar con IA", exact: true }).click()
  await note.fill("Consulta ficticia simple. Niega fiebre. Corrección médica mientras responde la IA.")
  await page.getByText("Sin alertas pendientes", { exact: true }).waitFor()
  await page.getByText("Guardado", { exact: true }).waitFor()
  assert.match(await note.inputValue(), /Corrección médica/)
  await page.getByRole("button", { name: "Añadir control", exact: true }).click()
  await page.getByLabel("Plazo (por ejemplo, en dos semanas)").fill("En dos semanas")
  await page.getByText("Guardado", { exact: true }).waitFor()
  await page.screenshot({ path: out + "/registro-1440.png", fullPage: true })
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${width}`)
  }
  await page.screenshot({ path: out + "/registro-320.png", fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1000 })
  let droppedSignature = false
  await page.route("**/record", async (route) => {
    if (
      !droppedSignature &&
      route.request().method() === "POST" &&
      route.request().postDataJSON().kind === "finalize"
    ) {
      droppedSignature = true
      await route.fetch()
      await route.abort("failed")
    } else await route.continue()
  })
  await page.getByRole("button", { name: "Finalizar registro revisado", exact: true }).click()
  await page.getByText("Guardado sin confirmar", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Comprobar estado / reintentar guardado", exact: true }).click()
  await page
    .getByRole("heading", { name: "Consulta finalizada. Registro médico guardado.", exact: true })
    .waitFor()
  await page.unroute("**/record")
  const final = await page.request.get(base + recordUrl).then((r) => r.json())
  assert.equal(
    final.record.final.text,
    "Consulta ficticia simple. Niega fiebre. Corrección médica mientras responde la IA.\n\nControl: En dos semanas",
  )
  const pdf = await page.request.get(base + `/api/consultations/${first}/final-report`)
  assert.equal(pdf.status(), 200)
  fs.writeFileSync(out + "/informe-ficticio.pdf", await pdf.body())
  const extracted = execFileSync("pdftotext", [out + "/informe-ficticio.pdf", "-"], { encoding: "utf8" })
  assert.match(extracted, /Corrección médica/)
  assert.match(extracted, /En dos semanas/)
  assert(!extracted.includes("Resumen fuente"))
  assert(!extracted.includes("Caso ficticio simulado"))
  ok(
    "IA obligatoria sin nueve aceptaciones; edición durante respuesta, control relativo y PDF del registro visible",
  )
  await page.getByRole("button", { name: "Siguiente paciente", exact: true }).click()
  await page.getByRole("button", { name: /Atender a Lucía Ficticia/ }).click()
  await page.waitForURL((url) => url.pathname.startsWith("/consultations/") && !url.pathname.endsWith(first))
  const second = page.url().split("/").at(-1)
  await page
    .getByText(/^Consulta del /)
    .first()
    .click()
  await page.getByRole("button", { name: "Usar como antecedente", exact: true }).click()
  await note.fill("ALERTA_SIMULADA. Control ficticio. Alergias históricas no reevaluadas hoy.")
  await page.getByText("Guardado", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Revisar con IA", exact: true }).click()
  await page.getByText("Alerta sobre el caso", { exact: true }).waitFor()
  assert(await page.getByRole("button", { name: "Finalizar registro revisado", exact: true }).isDisabled())
  const differential = page.getByText("Diagnóstico diferencial propuesto", { exact: true }).locator("..")
  assert(await differential.getByRole("button", { name: "Incorporar al registro", exact: true }).isDisabled())
  await differential.getByLabel("Estado médico al incorporar").selectOption("provisional")
  await differential.getByRole("button", { name: "Incorporar al registro", exact: true }).click()
  assert.match(await note.inputValue(), /Diagnóstico médico \(provisional\): Hipótesis ficticia/)
  await page
    .getByLabel("Evaluación o motivo médico")
    .fill("Se registra evaluación ficticia del antecedente; no se afirma vigencia.")
  await page.getByRole("button", { name: "Registrar evaluación", exact: true }).click()
  await page.getByText("Guardado", { exact: true }).waitFor()
  await page.reload()
  await note.waitFor()
  assert.match(await note.inputValue(), /no se afirma vigencia/)
  assert(!(await note.inputValue()).includes("Sugerencia no elegida"))
  await page.getByRole("button", { name: "Finalizar registro revisado", exact: true }).click()
  await page
    .getByRole("heading", { name: "Consulta finalizada. Registro médico guardado.", exact: true })
    .waitFor()
  ok(
    "Historia y selección conjunta; alertas bloqueantes; incorporación única con estado diagnóstico y recuperación de decisiones",
  )
  await page.getByRole("button", { name: "Siguiente paciente", exact: true }).click()
  await page.getByRole("button", { name: "Iniciar con identificación pendiente", exact: true }).click()
  await page.waitForURL((url) => !url.pathname.endsWith(second))
  await note.fill("Texto ficticio recuperable. FALLO_SIMULADO")
  await page.getByText("Guardado", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Revisar con IA", exact: true }).click()
  await page
    .getByText("La IA no pudo completar la revisión. Tu borrador sigue guardado.", { exact: true })
    .waitFor()
  assert(await page.getByRole("button", { name: "Finalizar registro revisado", exact: true }).isDisabled())
  await page.getByRole("button", { name: "Asociar ficha de paciente", exact: true }).click()
  await page.getByRole("button", { name: /Asociar a Lucía Ficticia/ }).click()
  await page.getByRole("dialog").waitFor({ state: "detached" })
  await page.getByRole("heading", { name: "Lucía Ficticia", exact: true }).waitFor()
  ok("Fallo de IA permite guardar y deja pendiente; vinculación posterior explícita")
  let deniedWrites = 0
  await page.route("**/record", (route) => {
    if (route.request().method() === "POST") {
      deniedWrites++
      return route.fulfill({ status: 401, json: { error: "Sesión requerida" } })
    }
    return route.continue()
  })
  await note.fill("Texto ficticio conservado al vencer la sesión")
  await page
    .getByRole("link", { name: "Ingresar en otra pestaña y volver a comprobar el guardado", exact: true })
    .waitFor()
  await page.waitForTimeout(2000)
  assert.equal(deniedWrites, 1, "no automatic retry storm after session expiry")
  assert.equal(await note.inputValue(), "Texto ficticio conservado al vencer la sesión")
  await page.unroute("**/record")
  await page.getByRole("button", { name: "Comprobar estado / reintentar guardado", exact: true }).click()
  await page.getByText("Guardado", { exact: true }).waitFor()
  ok("Sesión vencida: texto conservado y reintento explícito sin solicitudes repetidas")
  await context.setOffline(true)
  await note.fill("Registro ficticio editado sin conexión")
  await page.getByText("Sin conexión: cambios pendientes", { exact: true }).waitFor()
  assert.equal(await note.inputValue(), "Registro ficticio editado sin conexión")
  await context.setOffline(false)
  await page.getByRole("button", { name: "Comprobar estado / reintentar guardado", exact: true }).click()
  await page.getByText("Guardado", { exact: true }).waitFor()
  let droppedSave = false
  await page.route("**/record", async (route) => {
    if (
      !droppedSave &&
      route.request().method() === "POST" &&
      route.request().postDataJSON().kind === "save"
    ) {
      droppedSave = true
      await route.fetch()
      await route.abort("failed")
    } else await route.continue()
  })
  await note.fill("Registro ficticio cuya respuesta de guardado se pierde")
  await page.getByText("Guardado sin confirmar", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Comprobar estado / reintentar guardado", exact: true }).click()
  await page.getByText("Guardado", { exact: true }).waitFor()
  await page.unroute("**/record")
  ok("Desconexión y respuesta de guardado perdida: cambios conservados y reconciliación idempotente")
  // A genuinely separate page races a stale version against the first editor.
  const tab = await context.newPage()
  tab.on("dialog", (d) => d.accept())
  await tab.goto(page.url())
  await tab.getByLabel("Registro médico", { exact: true }).waitFor()
  await note.fill("Edición nueva desde la primera pestaña")
  await page.getByText("Guardado", { exact: true }).waitFor()
  await tab
    .getByLabel("Registro médico", { exact: true })
    .fill("Edición concurrente que no debe pisar a la primera")
  await tab.getByRole("button", { name: /Cargar versión guardada/ }).waitFor()
  assert.equal(await note.inputValue(), "Edición nueva desde la primera pestaña")
  await tab.close()
  ok("Dos pestañas: conflicto visible sin sobrescritura")
  // Synthetic microphone, simulated transcription and synthesis. Never provider/mic validation.
  await page.getByText("Grabar para preparar un borrador", { exact: true }).click()
  await page.getByLabel("Confirmo consentimiento para grabar y procesar el audio").check()
  let transcriptionCalls = 0
  await page.route("**/api/transcriptions", (route) =>
    ++transcriptionCalls === 1
      ? route.fulfill({ status: 503, json: { error: "Fallo simulado" } })
      : route.fulfill({ json: { transcription: "Niega fiebre. No reevaluó alergias." } }),
  )
  await page.route("**/api/clinical-summary", (route) =>
    route.fulfill({ json: { clinicalSummary: "Niega fiebre. Alergias no reevaluadas hoy." } }),
  )
  await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click()
  await page.getByRole("button", { name: "Detener y preparar borrador", exact: true }).waitFor()
  await page.waitForTimeout(1200)
  await page.getByRole("button", { name: "Detener y preparar borrador", exact: true }).click()
  await page.getByRole("button", { name: "Reintentar transcripción", exact: true }).click()
  await page.getByLabel("Revisar texto preparado").waitFor()
  assert.equal(await note.inputValue(), "Edición nueva desde la primera pestaña")
  await page.getByRole("button", { name: "Revisé: incorporar al registro", exact: true }).click()
  await page.getByText("Guardado", { exact: true }).waitFor()
  assert.match(await note.inputValue(), /Niega fiebre. Alergias no reevaluadas hoy/)
  await page.reload()
  await note.waitFor()
  assert.equal(await page.locator("audio").count(), 0)
  ok(
    "Detener/preparar con micrófono sintético; incorporación explícita y audio/transcripción no recuperables",
  )
  assert.deepEqual(errors, [])
} catch (error) {
  if (page) {
    await page.screenshot({ path: out + "/fallo.png", fullPage: true }).catch(() => {})
    fs.writeFileSync(
      "/tmp/record-browser-page.txt",
      await page
        .locator("body")
        .innerText()
        .catch(() => ""),
    )
  }
  throw error
} finally {
  if (browser) await browser.close()
  sql(
    `update record_runtime set enabled=${activation === "t"}; update clinical_runtime set verification_secret_hash=${secretHash ? literal(secretHash) : "null"}`,
  )
  if (doctor) {
    sql(
      `begin; delete from record_operations where consultation_id in(select id from consultations where doctor_id='${doctor}'); set local session_replication_role=replica; do $$ declare t record; begin for t in select table_name from information_schema.columns where table_schema='public' and column_name='doctor_id' loop execute format('delete from public.%I where doctor_id=$1',t.table_name) using '${doctor}'::uuid; end loop; end $$; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`,
    )
    await admin.auth.admin.deleteUser(doctor)
  }
  fs.writeFileSync(
    out + "/results.json",
    JSON.stringify(
      { checks, errors, provider: "Simulado en servidor de pruebas local; micrófono sintético" },
      null,
      2,
    ),
  )
}
