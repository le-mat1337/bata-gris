// Fixtures propios: no pausa el worker ni procesa trabajos de otros usuarios.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const { emptyDocument, sameSources } = load("lib/voice/contracts.ts"), { validWav } = load("lib/voice/audio.ts")
const settings = localTestSettings(), base = "http://127.0.0.1:3121", out = process.env.VOICE_CONTEXT_OUTPUT || "docs/ux/evidence/voice-context"
fs.mkdirSync(out, { recursive: true })
const sql = q => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const checks = [], errors = [], ids = [], files = [], historical = []
const ok = s => { checks.push(s); console.log("OK:", s) }
let doctor, browser, page, trigger
async function rpc(name, args) { const r = await client.rpc(name, args); assert.ifError(r.error); assert.equal(r.data.status, 200, JSON.stringify(r.data)); return r.data }
const read = async id => (await rpc("voice_read", { p_id: id })).record
async function command(id, payload) { return rpc("voice_command", { p_id: id, p_request: { ...payload, version: (await read(id)).version, operationId: randomUUID() } }) }
async function waitState(id, condition) { for (let i = 0; i < 60; i++) { const record = await read(id); if (condition(record)) return record; await page.waitForTimeout(250) } throw Error("Fixture state timeout") }
async function completeOwnJobs(id) {
  const jobs = JSON.parse(sql(`select coalesce(json_agg(j order by case when j.kind='transcribe' then 0 else 1 end,j.segment_index),'[]') from voice_jobs j where consultation_id='${id}' and state='queued';`))
  for (const job of jobs) {
    const lease = randomUUID()
    sql(`update voice_jobs set state='processing',attempts=attempts+1,lease='${lease}',lease_until=now()+interval '3 minutes' where id='${job.id}';`)
    let output
    if (job.kind === "transcribe") {
      const segment = JSON.parse(sql(`select row_to_json(g) from voice_segments g where consultation_id='${id}' and index=${job.segment_index};`)); files.push(segment.path)
      const { data, error } = await admin.storage.from("consultation-audio").download(segment.path); assert.ifError(error)
      const bytes = await data.arrayBuffer(); assert(validWav(bytes, segment.samples)); assert.equal(createHash("sha256").update(Buffer.from(bytes)).digest("hex"), segment.sha256)
      output = "Caso ficticio: niega fiebre, alergias no informadas."
    } else output = { ...emptyDocument(), reason: "Revisión ficticia", summary: "Relato clínico ficticio extenso para comprobar la lectura completa del contenido.\n".repeat(18), diagnoses: [{ name: "Hipótesis ficticia principal", status: "provisional", basis: "Fundamento ficticio extenso. ".repeat(12) + "\nSegunda línea conservada." }, { name: "Hipótesis ficticia alternativa", status: "provisional", basis: "Fundamento alternativo ficticio." }], triage: { level: 3, rationale: "Prioridad ficticia para prueba de interfaz.", missing: [] }, limitations: ["Prueba técnica, sin validación clínica."] }
    const r = await admin.rpc("voice_complete", { p_job: job.id, p_lease: lease, p_output: output }); assert.ifError(r.error); assert(r.data)
  }
}
try {
  const email = `voice-context-${randomUUID()}@example.test`, password = randomBytes(20).toString("hex")
  const user = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(user.error); doctor = user.data.user.id
  assert.ifError((await admin.from("doctors").insert({ id: doctor, email, name: "Profesional ficticio", license_number: "TEST" })).error)
  assert.ifError((await client.auth.signInWithPassword({ email, password })).error)
  trigger = "voice_fixture_" + doctor.replaceAll("-", "")
  sql(`create function public.${trigger}() returns trigger language plpgsql set search_path='' as $fixture$ begin if exists(select 1 from public.consultations where id=new.consultation_id and doctor_id='${doctor}') then new.available_at:=now()+interval '1 day'; end if; return new; end $fixture$; revoke all on function public.${trigger}() from public,anon,authenticated,service_role; create trigger ${trigger} before insert on public.voice_jobs for each row execute function public.${trigger}();`)
  const first = randomUUID(); ids.push(first)
  const started = await rpc("voice_start", { p_operation: first, p_identity: { first_name: "Lucía", last_name: "Ficticia Apellido Compuesto", full_name: "Lucía Ficticia Apellido Compuesto", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  const patientId = started.patientId
  sql(`update patients set coverage='Cobertura ficticia',coverage_status='with_coverage',phone='+5493815550000',email='paciente@example.invalid' where id='${patientId}';`)
  for (let i = 0; i < 7; i++) {
    const id = i === 0 ? first : randomUUID()
    if (i > 0) { ids.push(id); await rpc("voice_start", { p_operation: id, p_patient: patientId }) }
    historical.push(id)
    await command(id, { kind: "save", document: { ...emptyDocument(), reason: `Control ficticio ${i + 1}`, summary: `Antecedente ficticio número ${i + 1}. Síntomas y observaciones correspondientes a esa consulta, pendientes de reevaluación actual.`, diagnoses: [{ name: `Hipótesis histórica ${i + 1}`, status: i % 2 ? "confirmado" : "provisional", basis: "Solo fixture" }], followUp: "Seguimiento registrado en la consulta previa." } })
    await command(id, { kind: "finalize", reviewed: true })
    sql(`update consultations set created_at=now()-interval '${70 - i * 7} days' where id='${id}';`)
  }
  const current = randomUUID(); ids.push(current); await rpc("voice_start", { p_operation: current, p_patient: patientId })
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] })
  const context = await browser.newContext({ viewport: { width: 1860, height: 1000 }, locale: "es-AR", permissions: ["microphone"] })
  page = await context.newPage(); page.setDefaultTimeout(30000); page.on("pageerror", e => errors.push(e.message)); page.on("dialog", d => d.accept())
  // Rework L0: las confirmaciones son un diálogo propio (alertdialog) en lugar de window.confirm.
  const confirmDialog = async label => { const dialog = page.getByRole("alertdialog"); await dialog.waitFor(); await dialog.getByRole("button", { name: label, exact: true }).click(); await dialog.waitFor({ state: "hidden" }) }
  await page.goto(base + "/login"); await page.getByLabel("Email", { exact: true }).fill(email); await page.getByLabel("Contraseña", { exact: true }).fill(password); await page.getByRole("button", { name: "Ingresar", exact: true }).click(); await page.waitForURL(base + "/inicio")
  await page.goto(base + "/consultations/new"); await page.getByRole("dialog").waitFor(); await page.getByRole("button", { name: /Lucía Ficticia Apellido Compuesto/ }).waitFor(); assert.equal(await page.getByText(/Atender a /).count(), 0); await page.screenshot({ path: out + "/seleccion-paciente.png" })
  await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click(); await page.getByRole("dialog", { name: "Nuevo paciente", exact: true }).getByText("Para iniciar la consulta").waitFor(); await page.screenshot({ path: out + "/alta-paciente.png" })
  // Alta breve con el formulario único (rework L2, mockup 07): género como opciones a la vista.
  await page.getByLabel(/^Nombre/).fill("Alta")
  await page.getByLabel(/^Apellido/).fill("Rápida ficticia")
  await page.getByLabel(/^Número/).fill("32123457")
  await page.getByRole("radio", { name: "Femenino", exact: true }).check()
  await page.getByRole("button", { name: "Crear ficha e iniciar consulta", exact: true }).click()
  await page.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
  const quickId = page.url().split("/").at(-1); ids.push(quickId)
  const quickPatientId = (await admin.from("consultations").select("patient_id").eq("id", quickId).single()).data.patient_id
  assert.equal((await admin.from("patients").select("gender").eq("id", quickPatientId).single()).data.gender, "female")
  await page.getByRole("button", { name: "Ver o editar datos", exact: true }).click()
  await page.getByRole("dialog", { name: "Alta Rápida ficticia", exact: true }).getByText("Femenino", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Cerrar", exact: true }).first().click()
  ok("Selector sin prefijo Atender a; alta rápida guarda el género seleccionado y la ficha compartida lo muestra")
  await page.goto(`${base}/consultations/${current}`)
  const sources = () => page.getByRole("region", { name: "Antecedentes para esta consulta", exact: true })
  await sources().getByText("7 de 7 incluidos", { exact: true }).waitFor()
  assert.equal(await sources().getByRole("checkbox").count(), 5)
  assert.equal(await page.getByText(/fragmentos guardados|Audio recuperable hasta/).count(), 0)
  await page.getByText("Cobertura ficticia", { exact: true }).waitFor()
  await page.screenshot({ path: out + "/inicio-1860.png", fullPage: true })
  // En móvil los antecedentes están contraídos (L3); en escritorio el botón no existe.
  const sourcesToggle = sources().getByRole("button", { name: /^Antecedentes · / })
  if ((await sourcesToggle.count()) && (await sourcesToggle.getAttribute("aria-expanded")) === "false") await sourcesToggle.click()
  await sources().getByRole("button", { name: /Mostrar más/ }).click(); assert.equal(await sources().getByRole("checkbox").count(), 7)
  await sources().getByRole("button", { name: "Quitar todos", exact: true }).click(); await sources().getByText("Ningún antecedente incluido en el análisis.", { exact: true }).waitFor()
  await sources().getByRole("button", { name: "Incluir todos", exact: true }).click(); await sources().getByText("7 de 7 incluidos", { exact: true }).waitFor()
  let selectionLost = false
  await page.route(`**/api/consultations/${current}`, async route => {
    if (!selectionLost && route.request().method() === "POST" && route.request().postDataJSON().kind === "context") { selectionLost = true; await route.fetch(); await route.abort(); return }
    await route.continue()
  })
  await sources().getByRole("checkbox").first().click(); await page.getByRole("button", { name: "Comprobar operación", exact: true }).click(); await sources().getByText("6 de 7 incluidos", { exact: true }).waitFor()
  let selected = (await read(current)).selected_sources
  await page.reload(); await sources().getByText("6 de 7 incluidos", { exact: true }).waitFor(); assert(sameSources(selected, (await read(current)).selected_sources))
  ok("Ficha visible, siete antecedentes antes de grabar, paginación, selección vacía/parcial e idempotencia tras perder respuesta")
  // Las correcciones confirmadas requieren actualizar la selección antes de generar.
  await command(historical[0], { kind: "amend" }); await command(historical[0], { kind: "save", document: { ...emptyDocument(), summary: "Nueva versión no elegida por esta consulta." } }); await command(historical[0], { kind: "finalize", reviewed: true })
  await sources().getByRole("button", { name: "Actualizar antecedentes", exact: true }).click()
  await waitState(current, r => r.selected_sources.find(s => s.id === historical[0])?.revision === 2)
  assert.equal((await read(current)).selected_sources.length, 6)
  await page.getByRole("checkbox", { name: /Confirmo el consentimiento/ }).check(); await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click(); await page.getByRole("region", { name: "Grabar la consulta" }).getByText("Grabando", { exact: true }).waitFor()
  // Desde L3: «Ver o editar datos» en la ficha de escritorio; en móvil, «Ficha» en la barra de contexto.
  const patientButton = () => page.getByRole("button", { name: /^(Ver o editar datos|Ficha)$/ }).locator("visible=true").first()
  // Desde L2 el diálogo lleva el nombre del paciente y edita con el formulario único (mockup 07).
  const patientModal = () => page.getByRole("dialog")
  const captureBeforeEdit = (await read(current)).capture_id
  await patientButton().click()
  await patientModal().getByRole("button", { name: "Editar datos", exact: true }).click()
  await patientModal().locator("#edit-firstName").fill("")
  await patientModal().getByRole("button", { name: "Guardar cambios", exact: true }).click()
  assert.equal(await patientModal().locator("#edit-firstName").getAttribute("aria-invalid"), "true")
  await patientModal().locator("#edit-firstName").fill("Luciana")
  await patientModal().locator("#edit-birthDate").fill("1"); await patientModal().locator("#edit-birthDate-month").fill("1"); await patientModal().locator("#edit-birthDate-year").fill("1987")
  let failPatientSave = true
  await page.route(`**/api/patients/${patientId}`, async route => {
    if (failPatientSave && route.request().method() === "PATCH") {
      failPatientSave = false
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Fixture: no se pudo guardar la ficha" }) })
      return
    }
    await route.continue()
  })
  await patientModal().getByRole("button", { name: "Guardar cambios", exact: true }).click()
  await patientModal().getByText("Fixture: no se pudo guardar la ficha", { exact: true }).waitFor()
  assert.equal(await patientModal().locator("#edit-firstName").inputValue(), "Luciana")
  await patientModal().getByRole("button", { name: "Guardar cambios", exact: true }).click()
  await page.getByText("Datos del paciente guardados.", { exact: true }).waitFor()
  await page.screenshot({ path: out + "/ficha-modal-1860.png" })
  await patientModal().getByRole("button", { name: "Cerrar", exact: true }).first().click()
  await patientModal().waitFor({ state: "hidden" })
  await page.waitForFunction(node => node === document.activeElement, await patientButton().elementHandle())
  await page.getByRole("heading", { name: "Luciana Ficticia Apellido Compuesto", exact: true }).waitFor()
  await page.getByRole("region", { name: "Ficha del paciente" }).getByText("1 de enero de 1987", { exact: true }).waitFor()
  const { calculateAgeFromBirthDate } = load("lib/consultations/patient.ts")
  await page.getByRole("region", { name: "Ficha del paciente" }).getByText(new RegExp(`^${calculateAgeFromBirthDate("1987-01-01")} años · `)).waitFor()
  await page.getByRole("region", { name: "Grabar la consulta" }).getByText("Grabando", { exact: true }).waitFor()
  assert.equal((await read(current)).capture_id, captureBeforeEdit)
  await patientButton().click()
  await patientModal().getByRole("button", { name: "Editar datos", exact: true }).click()
  await patientModal().locator("#edit-firstName").fill("Cambio descartado")
  await patientModal().getByRole("button", { name: "Cancelar", exact: true }).click()
  await confirmDialog("Descartar cambios")
  await patientModal().getByRole("button", { name: "Editar datos", exact: true }).waitFor()
  await page.keyboard.press("Escape")
  await patientModal().waitFor({ state: "hidden" })
  await page.waitForFunction(node => node === document.activeElement, await patientButton().elementHandle())
  assert.equal((await admin.from("patients").select("first_name,birth_date").eq("id", patientId).single()).data.first_name, "Luciana")
  ok("Modal compartido: validación, error recuperable, guardado actualiza nombre/edad/ficha, cancelación y foco sin detener ni reemplazar la grabación")
  await sources().getByRole("button", { name: /Ver detalle de/ }).first().click(); await page.getByRole("dialog").waitFor(); await page.getByRole("dialog").getByRole("button", { name: /^Cerrar/ }).last().click(); await page.getByRole("region", { name: "Grabar la consulta" }).getByText("Grabando", { exact: true }).waitFor()
  let uploadLost = false
  await page.route(`**/api/consultations/${current}/segments`, async route => { if (!uploadLost && route.request().method() === "PATCH") { uploadLost = true; await route.fetch(); await route.abort(); return } await route.continue() })
  await page.getByRole("button", { name: "Pausar", exact: true }).click(); await page.getByRole("region", { name: "Grabar la consulta" }).getByText("En pausa", { exact: true }).waitFor(); await page.getByRole("button", { name: "Reintentar subida", exact: true }).click()
  await page.screenshot({ path: out + "/pausa-1860.png", fullPage: true })
  await sources().getByRole("checkbox").nth(1).uncheck(); await sources().getByText("5 de 7 incluidos", { exact: true }).waitFor(); selected = (await waitState(current, r => r.selected_sources.length === 5)).selected_sources
  await page.getByRole("button", { name: "Terminar y preparar", exact: true }).click(); await page.getByText("Preparando tu consulta", { exact: true }).waitFor()
  assert.equal(await page.getByRole("button", { name: "Finalizar consulta", exact: true }).count(), 0)
  assert.equal(await sources().getByRole("checkbox").count(), 0)
  await page.getByText("Cobertura ficticia", { exact: true }).waitFor(); await page.screenshot({ path: out + "/procesamiento-1860.png", fullPage: true })
  const record = await read(current); assert(sameSources(record.sources, selected)); assert.equal(record.sources.find(s => s.id === historical[0]).revision, 2)
  ok("Ficha y detalle no interrumpen el micrófono; pausa y subida recuperable sin contadores; procesamiento mantiene contexto sin botón de guardado")
  await completeOwnJobs(current); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  // New confirmed history after generation must not rewrite the analysis' provenance.
  await command(historical[0], { kind: "amend" })
  await command(historical[0], { kind: "save", document: { ...emptyDocument(), summary: "Tercera versión confirmada para nuevas generaciones." } })
  await command(historical[0], { kind: "finalize", reviewed: true })
  await page.getByRole("button", { name: "Volver a preparar con IA", exact: true }).click()
  await confirmDialog("Volver a preparar")
  await page.getByText("Un antecedente tiene una versión confirmada más reciente. Actualizá los antecedentes antes de preparar el análisis.", { exact: true }).waitFor()
  assert.equal((await read(current)).generation, 1)
  const usedSources = () => page.getByRole("region", { name: "Antecedentes utilizados", exact: true })
  await usedSources().getByText(/versión utilizada 2/).first().waitFor()
  const retainedSummary = await page.getByLabel("Resumen clínico", { exact: true }).inputValue()
  await page.getByRole("button", { name: "Actualizar antecedentes", exact: true }).click()
  await waitState(current, r => r.selected_sources.find(s => s.id === historical[0])?.revision === 3)
  const moreLatest = sources().getByRole("button", { name: /Mostrar más/ })
  if (await moreLatest.count()) await moreLatest.click()
  await sources().getByText(/última versión 3/).first().waitFor()
  assert.equal(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), retainedSummary)
  await page.screenshot({ path: out + "/ultima-version-seleccionada.png", fullPage: true })
  await page.getByRole("button", { name: "Cancelar cambios", exact: true }).click()
  await waitState(current, r => sameSources(r.selected_sources, selected))
  await usedSources().getByText(/versión utilizada 2/).first().waitFor()
  assert.equal(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), retainedSummary)
  await page.screenshot({ path: out + "/fuentes-originales-conservadas.png", fullPage: true })
  ok("Última revisión al seleccionar/generar, error recuperable de versión antigua, exclusiones conservadas, actualización explícita y cancelación con fuentes originales")

  const fits = () => page.locator(".voice-flow textarea").evaluateAll(nodes => nodes.every(n => n.scrollHeight <= n.clientHeight + 2 && n.scrollWidth <= n.clientWidth + 2))
  assert(await fits(), "Contenido precargado visible sin scroll interno")
  const summaryField = page.getByLabel("Resumen clínico", { exact: true }), originalSummary = await summaryField.inputValue()
  const originalHeight = await summaryField.evaluate(n => n.clientHeight)
  await summaryField.fill("Texto breve de prueba"); assert(await summaryField.evaluate(n => n.clientHeight) < originalHeight)
  await summaryField.fill(originalSummary); await summaryField.press("End"); await summaryField.pressSequentially(" Fin.")
  assert(await summaryField.evaluate(n => n.selectionStart === n.value.length && n === document.activeElement), "Foco y cursor conservados")
  assert(await fits()); await summaryField.fill(originalSummary)
  for (const [width, height, name] of [[1366,768,"1366"], [1860,838,"1860"], [910,512,"zoom-layout-150"], [683,384,"zoom-layout-200"]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150)
    assert(await fits(), `autoajuste ${name}`)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${name}`)
    const footer = await page.locator(".voice-flow > footer").boundingBox(); assert(footer && footer.y >= 0 && footer.y + footer.height <= height)
    await summaryField.scrollIntoViewIfNeeded(); await page.screenshot({ path: out + `/autoajuste-${name}.png` })
  }
  await page.setViewportSize({ width: 1860, height: 1000 }); await page.waitForTimeout(150)
  const rail = page.getByRole("complementary", { name: "Ficha y antecedentes" })
  const mainBefore = await summaryField.boundingBox()
  await rail.evaluate(n => n.scrollTop = n.scrollHeight)
  assert.equal((await summaryField.boundingBox()).y, mainBefore.y)
  await rail.evaluate(n => n.scrollTop = 0)
  ok("Campos autoexpandibles al cargar/escribir/borrar/cambiar ancho; foco conservado, columnas independientes y barra visible en alturas reducidas")
  await page.evaluate(() => window.scrollTo(0, 400))
  assert(await page.evaluate(() => window.scrollY > 0), "La revisión desplaza la página")
  assert(await summaryField.evaluate(node => { for (let el = node.parentElement; el && el !== document.body; el = el.parentElement) { if (["auto", "scroll"].includes(getComputedStyle(el).overflowY)) return false } return true }), "Sin contenedor de scroll alrededor del documento")
  let saveCount = 0, releaseFirst, releaseSecond
  const saveRequests = []
  let thirdArrived
  const thirdArrival = new Promise(resolve => { thirdArrived = resolve })
  const firstSave = new Promise(resolve => { releaseFirst = resolve }), secondSave = new Promise(resolve => { releaseSecond = resolve })
  let firstArrived, secondArrived
  const firstArrival = new Promise(resolve => { firstArrived = resolve }), secondArrival = new Promise(resolve => { secondArrived = resolve })
  const slowSave = async route => {
    if (route.request().method() === "POST" && route.request().postDataJSON().kind === "save") {
      saveCount++
      saveRequests.push({ at: Date.now(), document: route.request().postDataJSON().document })
      if (saveCount === 3) thirdArrived()
      if (saveCount === 1) { firstArrived(); await firstSave }
      if (saveCount === 2) { secondArrived(); await secondSave }
    }
    await route.fallback()
  }
  const saveStatus = () => page.locator(".voice-finalize-bar [role=status]")
  const finalizeButton = () => page.getByRole("button", { name: "Finalizar consulta", exact: true })
  const expectSave = async (text) => { await saveStatus().filter({ hasText: new RegExp(`^${text}$`) }).waitFor(); assert(await finalizeButton().isDisabled(), `Finalizar bloqueado con «${text}»`) }
  await page.route(`**/api/consultations/${current}`, slowSave)
  await summaryField.fill("Primera edición ficticia")
  await expectSave("Cambios pendientes")
  assert.equal(await page.locator(".voice-finalize-bar [role=status] .animate-spin, .voice-finalize-bar [role=status] [class*=animate-spin]").count(), 0, "Cambios pendientes sin indicador de carga")
  await page.waitForTimeout(800); await summaryField.pressSequentially(" continuada")
  await page.waitForTimeout(800)
  const lastChangeStart = Date.now()
  await page.getByLabel("Hallazgos", { exact: true }).fill("Hallazgos ficticios editados en otro campo")
  await page.waitForTimeout(1100); assert.equal(saveCount, 0, "Cada edición, incluso en otro campo, reinicia la espera")
  await firstArrival
  assert(saveRequests[0].at - lastChangeStart >= 2000, "No guarda antes de 2 segundos")
  assert.equal(saveRequests[0].document.summary, "Primera edición ficticia continuada")
  assert.equal(saveRequests[0].document.findings, "Hallazgos ficticios editados en otro campo")
  await expectSave("Guardando cambios")
  const secondChangeStart = Date.now()
  await summaryField.fill("Segunda edición ficticia")
  await page.waitForTimeout(300); releaseFirst()
  await expectSave("Cambios pendientes")
  await page.waitForTimeout(700); assert.equal(saveCount, 1)
  await secondArrival
  assert(saveRequests[1].at - secondChangeStart >= 2000)
  await expectSave("Guardando cambios")
  await summaryField.fill("Última edición ficticia")
  await page.waitForTimeout(2200); assert.equal(saveCount, 2, "Una única solicitud de guardado en curso")
  const releasedAt = Date.now(); releaseSecond(); await thirdArrival
  assert(saveRequests[2].at - releasedAt < 1800, "No agrega otros 2 segundos si la pausa ya se cumplió durante la solicitud anterior")
  await saveStatus().filter({ hasText: /^Borrador guardado$/ }).waitFor(); assert(await finalizeButton().isEnabled())
  assert.equal((await read(current)).document.summary, "Última edición ficticia")
  assert.equal(saveCount, 3)
  await page.unroute(`**/api/consultations/${current}`, slowSave)
  let failSave = true
  const lostSave = async route => {
    if (failSave && route.request().method() === "POST" && route.request().postDataJSON().kind === "save") { failSave = false; await route.fetch(); await route.abort(); return }
    await route.fallback()
  }
  await page.route(`**/api/consultations/${current}`, lostSave)
  await summaryField.fill(originalSummary)
  await expectSave("Cambios sin guardar")
  await page.getByRole("button", { name: "Comprobar operación", exact: true }).click()
  await saveStatus().filter({ hasText: /^Borrador guardado$/ }).waitFor(); assert(await finalizeButton().isEnabled())
  assert.equal((await read(current)).document.summary, originalSummary)
  await page.unroute(`**/api/consultations/${current}`, lostSave)
  ok("Debounce de 2 segundos reiniciado entre campos, estados pendiente/enviando, una solicitud en curso y última edición conservada ante demoras o respuesta perdida")
  const diagnoses = () => page.getByRole("region", { name: "Diagnósticos", exact: true })
  assert.equal(await diagnoses().getByRole("textbox").count(), 0)
  assert.equal(await diagnoses().locator("details[open]").count(), 0)
  await diagnoses().locator("summary").first().click()
  assert.equal(await diagnoses().locator("details[open]").count(), 1)
  assert(await diagnoses().getByText(/Segunda línea conservada/).isVisible())
  assert(!await diagnoses().getByText("Fundamento alternativo ficticio.", { exact: true }).isVisible())
  await page.getByRole("group", { name: "Estado del diagnóstico 1", exact: true }).getByRole("radio", { name: "Confirmado", exact: true }).check()
  await page.getByRole("group", { name: "Estado del diagnóstico 2", exact: true }).getByRole("radio", { name: "Descartado", exact: true }).check()
  const firstConfirmed = page.getByRole("group", { name: "Estado del diagnóstico 1", exact: true }).getByRole("radio", { name: "Confirmado", exact: true })
  await firstConfirmed.focus(); await firstConfirmed.press("ArrowRight")
  assert(await page.getByRole("group", { name: "Estado del diagnóstico 1", exact: true }).getByRole("radio", { name: "Presuntivo", exact: true }).isChecked())
  assert(await page.getByRole("group", { name: "Estado del diagnóstico 2", exact: true }).getByRole("radio", { name: "Descartado", exact: true }).isChecked())
  await page.keyboard.press("ArrowLeft")
  await waitState(current, r => r.document.diagnoses[0]?.status === "confirmado" && r.document.diagnoses[1]?.status === "descartado")
  await page.reload(); await diagnoses().getByRole("heading", { name: "Hipótesis ficticia principal", exact: true }).waitFor()
  // Desde L3 los descartados llegan contraídos al recargar (mockup 09b): se abren para comprobar su estado.
  await diagnoses().locator("summary", { hasText: /descartado/ }).click()
  assert(await page.getByRole("group", { name: "Estado del diagnóstico 1", exact: true }).getByRole("radio", { name: "Confirmado", exact: true }).isChecked())
  assert(await page.getByRole("group", { name: "Estado del diagnóstico 2", exact: true }).getByRole("radio", { name: "Descartado", exact: true }).isChecked())
  await page.getByRole("button", { name: "Cambiar antecedentes", exact: true }).click(); await page.getByRole("button", { name: "Quitar todos", exact: true }).click(); await page.getByText("Para usarlos, volvé a preparar el documento. Mientras tanto no se puede finalizar.", { exact: true }).waitFor()
  assert(await page.getByRole("button", { name: "Finalizar consulta", exact: true }).isDisabled())
  await page.reload(); await page.getByRole("button", { name: "Cancelar cambios", exact: true }).waitFor(); await page.getByRole("button", { name: "Cancelar cambios", exact: true }).click()
  await waitState(current, r => sameSources(r.selected_sources, selected))
  await page.getByRole("button", { name: "Cambiar antecedentes", exact: true }).click(); await page.getByRole("button", { name: "Quitar todos", exact: true }).click(); await page.getByRole("button", { name: "Volver a preparar", exact: true }).click(); await confirmDialog("Volver a preparar"); await page.getByText("Preparando tu consulta", { exact: true }).waitFor()
  assert.equal((await read(current)).sources.length, 0); await completeOwnJobs(current); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  assert.equal(await diagnoses().locator("details[open]").count(), 0)
  await page.getByRole("button", { name: "Agregar diagnóstico", exact: true }).click()
  assert(await page.getByRole("button", { name: "Finalizar consulta", exact: true }).isDisabled())
  assert(await page.getByRole("group", { name: "Estado del nuevo diagnóstico", exact: true }).getByRole("radio", { name: "Presuntivo", exact: true }).isChecked())
  await page.getByLabel("Nombre del diagnóstico", { exact: true }).fill("   ")
  assert(await page.getByRole("button", { name: "Agregar", exact: true }).isDisabled())
  await page.getByRole("button", { name: "Cancelar", exact: true }).click()
  assert.equal((await read(current)).document.diagnoses.length, 2)
  await page.getByRole("button", { name: "Agregar diagnóstico", exact: true }).click()
  await page.getByLabel("Nombre del diagnóstico", { exact: true }).fill("Diagnóstico propio ficticio")
  await page.getByLabel("Fundamento (opcional)", { exact: true }).fill("Fundamento propio.\nSegunda línea.")
  await page.getByRole("group", { name: "Estado del nuevo diagnóstico", exact: true }).getByRole("radio", { name: "Confirmado", exact: true }).check()
  await page.getByRole("button", { name: "Agregar", exact: true }).click()
  assert.equal(await diagnoses().getByRole("textbox").count(), 0)
  await diagnoses().locator("summary").first().click()
  await diagnoses().scrollIntoViewIfNeeded(); await page.screenshot({ path: out + "/diagnosticos-1860.png" })
  await waitState(current, r => r.document.diagnoses.length === 3)
  await page.screenshot({ path: out + "/revision-1860.png", fullPage: true })
  for (const width of [1024, 768, 390, 320]) { await page.setViewportSize({ width, height: 900 }); assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${width}`) }
  await page.locator(".consultation-bar").getByRole("button", { name: "Ficha", exact: true }).click(); await page.getByRole("dialog").getByText(/Cobertura ficticia/).first().waitFor(); await page.screenshot({ path: out + "/revision-320.png" }); await page.keyboard.press("Escape"); await page.getByRole("dialog").waitFor({ state: "hidden" })
  let releaseFinal, finalArrived
  const finalGate = new Promise(resolve => { releaseFinal = resolve }), finalArrival = new Promise(resolve => { finalArrived = resolve })
  await page.route(`**/api/consultations/${current}`, async route => { if (route.request().method() === "POST" && route.request().postDataJSON().kind === "finalize") { finalArrived(); await finalGate } await route.fallback() })
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click(); await finalArrival
  await expectSave("Finalizando consulta…")
  releaseFinal(); await page.getByText("Guardada en el historial", { exact: true }).waitFor(); assert.equal((await read(current)).final.sources.length, 0)
  const finalDiagnoses = (await read(current)).final.document.diagnoses
  assert.equal(finalDiagnoses[0].status, "provisional")
  assert(finalDiagnoses[0].basis.includes("\nSegunda línea conservada."))
  assert.deepEqual(finalDiagnoses[2], { name: "Diagnóstico propio ficticio", status: "confirmado", basis: "Fundamento propio.\nSegunda línea." })
  ok("Diagnósticos de solo lectura, fundamentos independientes, estados persistidos, regeneración contraída y alta manual con validación/cancelación")
  ok("Revisión con contexto lateral, cambiar/cancelar selección persistente, regeneración sin antecedentes y cierre con fuentes exactas")
  await page.setViewportSize({ width: 390, height: 900 })
  const fresh = randomUUID(); ids.push(fresh); await rpc("voice_start", { p_operation: fresh, p_patient: patientId }); await page.goto(`${base}/consultations/${fresh}`); await sources().waitFor()
  await page.screenshot({ path: out + "/inicio-390.png" }); await page.getByRole("checkbox", { name: /Confirmo el consentimiento/ }).check(); await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click(); await page.getByRole("button", { name: "Pausar", exact: true }).waitFor(); await page.waitForTimeout(600); await page.getByRole("button", { name: "Pausar", exact: true }).click()
  await waitState(fresh, r => r.segments.some(s => s.state === "queued")); await page.reload(); await page.getByRole("button", { name: "Recuperar audio guardado", exact: true }).click(); await page.getByRole("button", { name: "Continuar grabación", exact: true }).waitFor()
  assert(await page.getByRole("button", { name: "Continuar grabación", exact: true }).isEnabled())
  await page.getByRole("button", { name: "Continuar grabación", exact: true }).click(); await page.getByRole("region", { name: "Grabar la consulta" }).getByText("Grabando", { exact: true }).waitFor()
  // En móvil los antecedentes están contraídos (L3); en escritorio el botón no existe.
  const mobileSourcesToggle = sources().getByRole("button", { name: /^Antecedentes · / })
  if ((await mobileSourcesToggle.count()) && (await mobileSourcesToggle.getAttribute("aria-expanded")) === "false") await mobileSourcesToggle.click()
  await sources().getByRole("button", { name: /Mostrar más/ }).click(); await sources().getByRole("button", { name: /Ver detalle de/ }).last().scrollIntoViewIfNeeded()
  const recordingControl = await page.getByRole("button", { name: "Terminar y preparar", exact: true }).boundingBox(); assert(recordingControl && recordingControl.y >= 0 && recordingControl.y < 900)
  await page.getByRole("button", { name: "Pausar", exact: true }).click()
  await page.screenshot({ path: out + "/grabacion-390.png" })
  await page.getByRole("button", { name: "Continuar por escrito", exact: true }).click()
  await confirmDialog("Continuar por escrito")
  const mobileSummary = "Cierre manual ficticio después de recuperar audio."
  await page.getByLabel("Resumen clínico", { exact: true }).fill(mobileSummary)
  await patientButton().click()
  await patientModal().getByRole("button", { name: "Editar datos", exact: true }).click()
  await patientModal().getByRole("link", { name: "Cobertura", exact: true }).click()
  await patientModal().locator("#edit-coverage").fill("Cobertura actualizada ficticia")
  await patientModal().getByRole("button", { name: "Guardar cambios", exact: true }).click()
  await page.getByText("Datos del paciente guardados.", { exact: true }).waitFor()
  assert(await patientModal().evaluate(n => n.scrollWidth <= innerWidth))
  await page.screenshot({ path: out + "/ficha-modal-390.png" })
  await patientModal().getByRole("button", { name: "Cerrar", exact: true }).first().click()
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  assert.equal(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), mobileSummary)
  await waitState(fresh, r => r.document.summary === mobileSummary)
  await page.reload()
  await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  assert.equal(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), mobileSummary)
  await page.locator(".consultation-bar").getByText("Luciana Ficticia Apellido Compuesto", { exact: true }).waitFor()
  assert.equal((await admin.from("patients").select("coverage").eq("id", patientId).single()).data.coverage, "Cobertura actualizada ficticia")
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click()
  await page.getByText("Guardada en el historial", { exact: true }).waitFor()
  ok("Edición móvil persiste al recargar y conserva el borrador y su autoguardado independiente")
  ok("Anchos 1860/1024/768/390/320 sin overflow; controles móviles accesibles, recuperación con consentimiento conservado y cierre manual")
  const incomplete = randomUUID(); ids.push(incomplete)
  await rpc("voice_start", { p_operation: incomplete, p_identity: { first_name: "Caso", last_name: "Sin antecedentes", full_name: "Caso Sin antecedentes", no_last_name: false, dni: "31123456", document_type: "dni", document_country: "AR", birth_date: null } })
  let contextFailure = true
  await page.route(`**/api/consultations/${incomplete}`, async route => {
    if (contextFailure && route.request().method() === "GET") { await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "Fixture: servicio temporalmente no disponible" }) }); return }
    await route.continue()
  })
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Fixture", "NotAllowedError") } })
  await page.goto(`${base}/consultations/${incomplete}`); await page.getByRole("button", { name: "Reintentar", exact: true }).waitFor(); assert.equal(await page.getByText("Sin consultas previas confirmadas.", { exact: true }).count(), 0)
  contextFailure = false; await page.getByRole("button", { name: "Reintentar", exact: true }).click(); await page.getByText("Sin consultas previas confirmadas.", { exact: true }).waitFor({ state: "attached" }); await page.getByRole("alert").filter({ hasText: "No se pudo cargar la consulta" }).waitFor({ state: "hidden" })
  await page.locator("text=/^Edad no informada · / >> visible=true").first().waitFor()
  await page.getByRole("checkbox", { name: /Confirmo el consentimiento/ }).check(); await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click(); await page.getByText(/No se autorizó el micrófono/).waitFor()
  await page.getByRole("button", { name: "Escribir consulta", exact: true }).click(); await page.getByLabel("Resumen clínico", { exact: true }).fill("Consulta ficticia sin antecedentes, completada por escrito.")
  await page.getByRole("button", { name: "Agregar diagnóstico", exact: true }).click(); await page.getByLabel("Nombre del diagnóstico", { exact: true }).fill("Diagnóstico manual sin fundamento")
  await page.getByRole("button", { name: "Agregar", exact: true }).click(); await diagnoses().locator("summary").click(); await page.getByText("Sin fundamento registrado.", { exact: true }).waitFor()
  await diagnoses().scrollIntoViewIfNeeded(); await page.screenshot({ path: out + "/diagnosticos-390.png" })
  await page.getByRole("button", { name: "Finalizar consulta", exact: true }).click(); await page.getByText("Guardada en el historial", { exact: true }).waitFor()
  assert.deepEqual((await read(incomplete)).final.document.diagnoses, [{ name: "Diagnóstico manual sin fundamento", status: "provisional", basis: "" }])
  ok("Ficha incompleta, historial vacío, fallo de carga diferenciado de ausencia y micrófono denegado con cierre manual")
  assert.deepEqual(errors, [])
} catch (error) {
  console.error(error)
  if (page) { await page.screenshot({ path: out + "/fallo.png", fullPage: true }).catch(() => {}); fs.writeFileSync("/tmp/context-browser-page.txt", await page.locator("body").innerText().catch(() => "")) }
  throw error
} finally {
  if (browser) await browser.close()
  if (trigger) sql(`drop trigger if exists ${trigger} on public.voice_jobs; drop function if exists public.${trigger}();`)
  if (doctor) {
    const paths = sql(`select path from voice_segments where consultation_id in(select id from consultations where doctor_id='${doctor}');`).split("\n").filter(Boolean)
    if (paths.length) await admin.storage.from("consultation-audio").remove(paths)
    sql(`begin; select set_config('request.jwt.claim.sub','${doctor}',true); delete from consultations where doctor_id='${doctor}'; delete from patient_registration_attempts where doctor_id='${doctor}'; delete from patients where doctor_id='${doctor}'; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`)
    await admin.auth.admin.deleteUser(doctor)
  }
  await client.auth.signOut()
  fs.writeFileSync(out + "/browser.json", JSON.stringify({ checkedAt: new Date().toISOString(), checks, errors, provider: "Resultados controlados de fixture sobre cola real, micrófono sintético de Chromium; no modifica trabajos ajenos" }, null, 2))
}
