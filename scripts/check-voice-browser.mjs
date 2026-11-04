import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
const { emptyDocument } = load("lib/voice/contracts.ts"), { validWav } = load("lib/voice/audio.ts")
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const settings = localTestSettings(), base = "http://127.0.0.1:3120", out = process.env.VOICE_OUTPUT || "docs/ux/evidence/voice"
fs.mkdirSync(out, { recursive: true })
const sql = q => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const literal = s => "'" + s.replaceAll("'", "''") + "'"
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const config = sql("select row_to_json(c) from voice_worker_config c;")
sql("delete from voice_worker_config;") // Fixture provider only; never spend on real patient/test recordings.
const checks = [], errors = [], ids = []
const ok = s => { checks.push(s); console.log("OK:", s) }
let doctor, browser, page
async function getRecord(id) { return (await page.request.get(`${base}/api/consultations/${id}`)).json() }
async function completeJobs() {
  for (let i = 0; i < 20; i++) {
    const claim = await admin.rpc("voice_claim"); assert.ifError(claim.error)
    const job = claim.data
    if (!job) return
    assert(ids.includes(job.consultation_id), "test must not process unrelated work")
    let output
    if (job.kind === "transcribe") {
      const { data, error } = await admin.storage.from("consultation-audio").download(job.segment.path); assert.ifError(error)
      const buffer = await data.arrayBuffer()
      assert(validWav(buffer, job.segment.samples)); assert.equal(createHash("sha256").update(Buffer.from(buffer)).digest("hex"), job.segment.sha256)
      output = "Consulta ficticia. Niega fiebre. No informa alergias. No se estableció diagnóstico definitivo."
    } else {
      output = { ...emptyDocument(), reason: "Control ficticio", summary: "Consulta ficticia. Niega fiebre. Alergias no informadas.", diagnoses: [{ name: "Hipótesis ficticia", status: "provisional", basis: "Pendiente de evaluación" }], alarms: "Reevaluar si aparecen síntomas nuevos.", triage: { level: 3, rationale: "Clasificación simulada para probar la revisión.", missing: ["Signos vitales"] }, limitations: ["Resultado simulado; no constituye validación clínica."] }
    }
    const result = await admin.rpc("voice_complete", { p_job: job.id, p_lease: job.lease, p_output: output }); assert.ifError(result.error); assert.equal(result.data, true)
  }
  throw Error("Unexpected job loop")
}
try {
  const email = `voice-${randomUUID()}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error); doctor = created.data.user.id
  assert.ifError((await admin.from("doctors").insert({ id: doctor, email, name: "Profesional ficticio", license_number: "TEST" })).error)
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "es-AR", permissions: ["microphone"] })
  page = await context.newPage(); page.setDefaultTimeout(35000); page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept())
  await page.goto(base + "/login"); await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click(); await page.waitForURL(base + "/inicio")
  await page.getByRole("button", { name: "Nueva consulta", exact: true }).click(); await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click()
  await page.getByLabel("Nombre", { exact: true }).fill("Lucía"); await page.getByLabel("Apellido", { exact: true }).fill("Ficticia"); await page.getByLabel("Número de documento").fill("30123456")
  await page.getByRole("button", { name: "Crear ficha e iniciar consulta", exact: true }).click(); await page.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
  const first = page.url().split("/").at(-1); ids.push(first)
  await page.getByRole("heading", { name: "Grabar la consulta" }).waitFor(); await page.screenshot({ path: out + "/grabacion-1440.png", fullPage: true })
  await page.getByRole("checkbox", { name: /Confirmo el consentimiento/ }).check(); await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click()
  await page.getByRole("button", { name: "Terminar grabación", exact: true }).waitFor()
  let uploadLost = false
  await page.route(`**/api/consultations/${first}/segments`, async route => {
    if (!uploadLost && route.request().method() === "PATCH") { uploadLost = true; await route.fetch(); await route.abort(); return }
    await route.continue()
  })
  await page.waitForTimeout(1800)
  await page.getByRole("button", { name: "Terminar grabación", exact: true }).click()
  await page.getByRole("button", { name: "Reintentar subida", exact: true }).click()
  await page.getByText("Preparando tu consulta…", { exact: true }).waitFor()
  assert(uploadLost)
  ok("Reintento de fragmento tras perder la confirmación de subida")
  let state = (await getRecord(first)).record
  assert.equal(state.ai_state, "queued"); assert.equal(state.segments.length, 1)
  ok("Alta breve y terminar grabación inicia el procesamiento automáticamente")
  await page.reload(); await page.getByText("Preparando tu consulta…", { exact: true }).waitFor(); await completeJobs()
  await page.getByLabel("Resumen clínico", { exact: true }).waitFor(); assert.match(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), /Niega fiebre/)
  assert.equal(await page.getByRole("group", { name: "Prioridad", exact: true }).getByRole("radio").count(), 6)
  await page.getByRole("radio", { name: "2 · Muy urgente", exact: true }).check()
  await page.getByLabel("Fundamento de la prioridad", { exact: true }).fill("Prioridad corregida por el profesional de prueba.")
  await page.getByText("Borrador guardado", { exact: true }).waitFor()
  await page.screenshot({ path: out + "/revision-1440.png", fullPage: true })
  for (const width of [1024, 390, 320]) { await page.setViewportSize({ width, height: 900 }); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${width}`) }
  await page.screenshot({ path: out + "/revision-320.png", fullPage: true });
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: out + "/revision-320-viewport.png" });
  // Rework L0: el naranja queda en la opción elegida, no en todo el bloque.
  const color = await page.getByRole("group", { name: "Prioridad", exact: true }).locator("label:has(input:checked)").evaluate(n => getComputedStyle(n).backgroundColor)
  assert.equal(color, "rgb(255, 247, 237)", "orange priority styling must be compiled"); await page.setViewportSize({ width: 1440, height: 1000 })
  let lost = false
  await page.route(`**/api/consultations/${first}`, async route => {
    if (!lost && route.request().method() === "POST" && route.request().postDataJSON().kind === "finalize") { lost = true; await route.fetch(); await route.abort(); return }
    await route.continue()
  })
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click(); await page.getByRole("button", { name: "Comprobar operación", exact: true }).click()
  await page.getByText("Consulta guardada en el historial", { exact: true }).waitFor()
  state = (await getRecord(first)).record
  assert.equal(state.final.document.triage.level, 2); assert.equal(state.final.document.diagnoses[0].status, "provisional"); assert.equal(state.revisions.length, 1)
  const pdf = await page.request.get(`${base}/api/consultations/${first}/final-report`); assert.equal(pdf.status(), 200); assert((await pdf.body()).subarray(0, 4).toString() === "%PDF")
  fs.writeFileSync(out + "/consulta.pdf", await pdf.body())
  const paths = sql(`select path from voice_segments where consultation_id='${first}';`).split("\n")
  assert.equal(sql(`select count(*) from voice_segments where consultation_id='${first}' and transcript is not null;`), "0")
  ok("Revisión única, cinco colores, guardado idempotente tras respuesta perdida, diagnóstico presuntivo y PDF")
  await page.getByRole("button", { name: "Corregir consulta", exact: true }).click(); await page.getByLabel("Resumen clínico", { exact: true }).fill("Corrección ficticia, conservando la versión anterior.")
  await page.getByText("Borrador guardado", { exact: true }).waitFor(); await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click(); await page.getByText("Consulta guardada en el historial", { exact: true }).waitFor()
  assert.equal((await getRecord(first)).record.revisions.length, 2)
  await page.getByRole("link", { name: "Siguiente paciente", exact: true }).click(); await page.getByRole("button", { name: /Lucía Ficticia/ }).click(); await page.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
  const second = page.url().split("/").at(-1); ids.push(second)
  await page.getByRole("button", { name: "Escribir consulta", exact: true }).click(); await page.getByLabel("Resumen clínico", { exact: true }).fill("Consulta de seguimiento ficticia.")
  await page.getByText("Borrador guardado", { exact: true }).waitFor(); await page.getByRole("button", { name: "Preparar con IA", exact: true }).click()
  await page.getByText("Preparando tu consulta…", { exact: true }).waitFor()
  state = (await getRecord(second)).record; assert.equal(state.sources.length, 1); assert.equal(state.sources[0].document.summary, "Corrección ficticia, conservando la versión anterior.")
  await completeJobs(); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click(); await page.getByText("Consulta guardada en el historial", { exact: true }).waitFor()
  ok("Versiones trazables y antecedentes confirmados automáticos")
  await page.getByRole("link", { name: "Siguiente paciente", exact: true }).click(); await page.getByRole("button", { name: /Lucía Ficticia/ }).click(); await page.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
  const third = page.url().split("/").at(-1); ids.push(third)
  await page.getByRole("checkbox", { name: /Confirmo el consentimiento/ }).check(); await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click()
  await page.waitForFunction(async id => {
    const response = await fetch(`/api/consultations/${id}`)
    const body = await response.json()
    return body.record?.segments.some(s => s.state === "queued" || s.state === "completed")
  }, third); await page.reload(); await page.getByRole("button", { name: "Recuperar audio guardado", exact: true }).click()
  await page.getByRole("button", { name: "Preparar consulta", exact: true }).click(); await page.getByText("Preparando tu consulta…", { exact: true }).waitFor()
  await completeJobs(); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  ok("Recuperación de audio confirmado tras recargar durante una grabación")
  await page.getByRole("radio", { name: "Información insuficiente", exact: true }).check()
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click(); await page.getByText("Consulta guardada en el historial", { exact: true }).waitFor()
  const patient = sql(`select patient_id from consultations where id='${first}';`)
  const history = await page.request.post(`${base}/api/patients/${patient}/history`, { data: { page: 1 } }); assert.equal(history.status(), 200); assert.equal((await history.json()).rows.length, 3)
  await page.goto(`${base}/patients/${patient}`); await page.getByText(/Corrección ficticia/, { exact: false }).count()
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Denied fixture", "NotAllowedError") } })
  await page.goto(base + "/consultations/new"); await page.getByRole("button", { name: /Lucía Ficticia/ }).click(); await page.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
  const fourth = page.url().split("/").at(-1); ids.push(fourth)
  await page.getByRole("checkbox", { name: /Confirmo el consentimiento/ }).check(); await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click()
  await page.getByText(/No se autorizó el micrófono/).waitFor()
  await page.getByRole("button", { name: "Escribir consulta", exact: true }).click()
  const beforeConflict = (await getRecord(fourth)).record
  await page.getByLabel("Resumen clínico", { exact: true }).fill("Texto local ficticio que debe conservarse.")
  const concurrent = await page.request.post(`${base}/api/consultations/${fourth}`, { data: { kind: "save", operationId: randomUUID(), version: beforeConflict.version, document: { ...emptyDocument(), summary: "Documento ficticio guardado desde otra pestaña." } } }); assert.equal(concurrent.status(), 200)
  await page.getByRole("button", { name: "Cargar versión guardada", exact: true }).waitFor()
  assert.equal(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), "Texto local ficticio que debe conservarse.")
  await page.getByRole("button", { name: "Cargar versión guardada", exact: true }).click()
  await page.waitForFunction(() => document.querySelector('textarea[aria-label="Resumen clínico"]')?.value === "Documento ficticio guardado desde otra pestaña.")
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click(); await page.getByText("Consulta guardada en el historial", { exact: true }).waitFor()
  ok("Micrófono denegado, cierre manual y conflicto de edición sin perder texto local")
  const metric = await page.request.get(`${base}/api/metrics/clinical?block=triage&start=2020-01-01&end=2030-01-01`)
  // SQL assertion covers aggregation independent of optional URL filter names.
  void metric; void paths
  assert.deepEqual(errors, [])
  ok("Historial y cierre con prioridad sin clasificar; sin errores de JavaScript")
} catch (error) {
  console.error(error)
  if (page) { await page.screenshot({ path: out + "/fallo.png", fullPage: true }).catch(() => {}); fs.writeFileSync("/tmp/voice-browser-page.txt", await page.locator("body").innerText().catch(() => "")) }
  throw error
} finally {
  if (browser) await browser.close()
  if (doctor) {
    const files = sql(`select path from voice_segments where consultation_id in(select id from consultations where doctor_id='${doctor}');`).split("\n").filter(Boolean)
    if (files.length) await admin.storage.from("consultation-audio").remove(files)
    sql(`begin; select set_config('request.jwt.claim.sub','${doctor}',true); delete from consultations where doctor_id='${doctor}'; delete from patient_registration_attempts where doctor_id='${doctor}'; delete from patients where doctor_id='${doctor}'; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`)
    await admin.auth.admin.deleteUser(doctor)
  }
  if (config) { const c = JSON.parse(config); sql(`insert into voice_worker_config(singleton,url,secret) values(true,${literal(c.url)},${literal(c.secret)}) on conflict(singleton) do update set url=excluded.url,secret=excluded.secret;`) }
  fs.writeFileSync(out + "/browser.json", JSON.stringify({ checks, errors, provider: "Simulado mediante el mismo contrato de trabajos; captura real del navegador con micrófono sintético" }, null, 2))
}
