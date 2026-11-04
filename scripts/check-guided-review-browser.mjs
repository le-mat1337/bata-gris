import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { fixture } from "./fixtures/ux04b.mjs"
import { load } from "./lib/load-ts.mjs"
const { EVALUATION_GROUPS, EVALUATION_LABELS } = load("lib/consultations/evaluation-navigation.ts")
const { unpackReview } = load("lib/consultations/partial-review.ts"),
  { reviewRequest } = load("lib/consultations/review.ts")
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = JSON.parse(fs.readFileSync("/tmp/consultation-supabase.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = "http://localhost:3116",
  out = process.env.GUIDED_EVIDENCE_DIR || "/tmp/guided-evidence"
fs.mkdirSync(out, { recursive: true })
const sql = (q) =>
  execFileSync(
    "psql",
    ["postgresql://postgres:postgres@127.0.0.1:55322/postgres", "-At", "-v", "ON_ERROR_STOP=1", "-c", q],
    { encoding: "utf8" },
  ).trim()
const resultEnabled = sql("select enabled from clinical_result_activation") === "t",
  guidedEnabled = sql("select enabled from guided_review_activation") === "t"
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const checks = [],
  errors = []
let browser, page, doctor
const ok = (t) => {
  checks.push(t)
  console.log("OK:", t)
}
try {
  sql("update guided_review_activation set enabled=true")
  sql("update clinical_result_activation set enabled=true")
  const email = `guided-${randomUUID()}@example.test`,
    password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(created.error)
  doctor = created.data.user.id
  assert.ifError(
    (
      await admin
        .from("doctors")
        .insert({ id: doctor, email, name: "Profesional ficticio de edición", license_number: "TEST" })
    ).error,
  )
  const patient = await admin
    .from("patients")
    .insert({
      doctor_id: doctor,
      full_name: "Paciente Edición Ficticia",
      first_name: "Paciente",
      last_name: "Edición Ficticia",
      dni: "99112233",
      birth_date: "1990-01-01",
    })
    .select("id")
    .single()
  assert.ifError(patient.error)
  const create = async () => {
    const row = await admin
      .from("consultations")
      .insert({
        doctor_id: doctor,
        patient_id: patient.data.id,
        status: "ai_generated",
        clinical_summary: "Resumen fuente ficticio",
        ai_output: fixture,
        structured_data: fixture.structuredData,
      })
      .select("id")
      .single()
    assert.ifError(row.error)
    return row.data.id
  }
  const id = await create()
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  })
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: "es-AR" })
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("dialog", (d) => d.accept())
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL(base + "/inicio")
  await page.goto(base + "/consultations/" + id)
  const navigate = async (key) => {
    const group = EVALUATION_GROUPS.find((g) => g.keys.includes(key))
    await page
      .getByRole("navigation", { name: "Grupos de evaluación" })
      .getByRole("button", { name: new RegExp("^" + group.label) })
      .click()
    await page
      .getByRole("navigation", { name: "Secciones del grupo" })
      .getByRole("button", { name: new RegExp("^" + EVALUATION_LABELS[key]) })
      .click()
    return page.locator("#review-" + key)
  }
  const edit = async (key) => {
    const card = await navigate(key)
    await card.getByRole("button", { name: "Editar propuesta", exact: true }).click()
    return card
  }
  const confirm = async (card) => {
    await card.getByRole("button", { name: "Confirmar cambios", exact: true }).click()
    await card.getByText("Versión revisada por el médico", { exact: true }).waitFor()
  }
  let card = await edit("resumenClinico")
  assert.equal(await page.getByRole("progressbar").getAttribute("aria-valuenow"), "0")
  const summaryInput = card.getByLabel("Resumen para seleccionar un fragmento")
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  )
  await summaryInput.focus()
  await summaryInput.press("Control+Home")
  for (let i = 0; i < 4; i++) await summaryInput.press("Shift+ArrowRight")
  assert(await summaryInput.evaluate((el) => el.selectionEnd > el.selectionStart))
  await summaryInput.press("Tab")
  await page.keyboard.press("Enter")
  await card.getByLabel("Corrección del fragmento").fill("Caso corregido")
  await card.getByRole("button", { name: "Aplicar corrección", exact: true }).click()
  await card.getByRole("button", { name: "Cancelar edición", exact: true }).click()
  assert.equal(await card.getByText(fixture.analysis.resumenClinico, { exact: true }).count(), 1)
  card = await edit("resumenClinico")
  await card.getByLabel("Resumen para seleccionar un fragmento").evaluate((el) => {
    el.focus()
    el.setSelectionRange(0, 4)
  })
  await card.getByRole("button", { name: "Corregir fragmento seleccionado" }).click()
  await card.getByLabel("Corrección del fragmento").fill("Resumen corregido")
  await card.getByRole("button", { name: "Aplicar corrección", exact: true }).click()
  await confirm(card)
  ok("Resumen: corrección por fragmento, cancelación y confirmación; abrir edición no resuelve la sección")
  await card.getByRole("button", { name: "Descartar propuesta", exact: true }).click()
  await card
    .getByLabel("Motivo del descarte de la sección", { exact: true })
    .selectOption("Información insuficiente")
  await page.getByRole("button", { name: "Guardar revisión", exact: true }).click()
  await page.getByText("Revisión pendiente guardada a las", { exact: false }).waitFor()
  await page.reload()
  card = await navigate("resumenClinico")
  assert.equal(
    await card.getByLabel("Motivo del descarte de la sección", { exact: true }).inputValue(),
    "Información insuficiente",
  )
  assert.equal(await page.getByRole("progressbar").getAttribute("aria-valuenow"), "0")
  await card.getByRole("button", { name: "Cancelar descarte", exact: true }).click()
  assert.equal(await page.getByRole("progressbar").getAttribute("aria-valuenow"), "1")
  await card.getByText(/Resumen corregido/).waitFor()
  await card.getByRole("button", { name: "Descartar propuesta", exact: true }).click()
  await card
    .getByLabel("Motivo del descarte de la sección", { exact: true })
    .selectOption("Información insuficiente")
  await card.getByRole("button", { name: "Confirmar descarte", exact: true }).click()
  await card.getByText("Sección descartada:", { exact: false }).waitFor()
  await card.getByRole("button", { name: "Deshacer", exact: true }).click()
  await card.getByRole("button", { name: "Cancelar descarte", exact: true }).click()
  await card.getByText(/Resumen corregido/).waitFor()
  ok(
    "Descarte: motivo pendiente recuperable, cancelación conserva edición confirmada y deshacer restaura la decisión",
  )
  card = await edit("datosClinicosEstructurados")
  await card.getByLabel("Estado de Motivo de consulta", { exact: true }).selectOption("informado")
  await card.getByLabel("Valor de Motivo de consulta").fill("Motivo corregido ficticio")
  await card.getByLabel("Estado de Alergias", { exact: true }).selectOption("negado_explicitamente")
  await card.getByLabel("Estado de Signos vitales", { exact: true }).selectOption("informado")
  await card.getByLabel("Temperatura", { exact: true }).fill("38 °C")
  await confirm(card)
  const transfer = async (label, state) => {
    await page.getByRole("button", { name: "Usar en mi evaluación", exact: true }).click()
    const d = page.getByRole("dialog")
    await page.keyboard.press("Escape")
    await d.waitFor({ state: "detached" })
    assert(
      await page
        .getByRole("button", { name: "Usar en mi evaluación", exact: true })
        .evaluate((el) => el === document.activeElement),
    )
    await page.keyboard.press("Enter")
    await d.getByRole("checkbox", { name: label, exact: true }).check()
    if (state) await d.getByLabel("Estado del diagnóstico a registrar").selectOption(state)
    await d.getByRole("button", { name: "Confirmar incorporación", exact: true }).click()
    await d.waitFor({ state: "detached" })
  }
  await transfer("Incorporar Motivo")
  assert.equal(await page.locator("#result-motivo").inputValue(), "Motivo corregido ficticio")
  ok("Datos: estados explícitos, signos separados y transferencia confirmada de motivo")
  card = await edit("diagnosticosDiferenciales")
  await card.getByLabel("Decisión del elemento 1").selectOption("exclude")
  await card.getByLabel("Motivo del elemento 1").selectOption("Información insuficiente")
  await card.getByRole("button", { name: "Confirmar cambios", exact: true }).click()
  await card.getByText("Excluiste todos los elementos.", { exact: false }).waitFor()
  await card.getByRole("button", { name: "Agregar hipótesis propia" }).click()
  await card.getByLabel("Hipótesis 2", { exact: true }).fill("Hipótesis propia ficticia")
  await card.getByLabel("Probabilidad de hipótesis 2").selectOption("alta")
  await card.getByText("Ajustar fundamento y evidencia", { exact: true }).click()
  await card.getByLabel("Fundamento de hipótesis 2").fill("Fundamento médico ficticio")
  await page.getByRole("button", { name: "Guardar revisión", exact: true }).click()
  await page.getByText("Revisión pendiente guardada a las", { exact: false }).waitFor()
  await page.reload()
  card = await navigate("diagnosticosDiferenciales")
  assert.equal(
    await card.getByLabel("Hipótesis 2", { exact: true }).inputValue(),
    "Hipótesis propia ficticia",
  )
  assert(await card.getByRole("button", { name: "Confirmar cambios" }).isVisible())
  assert.equal(await page.getByRole("progressbar").getAttribute("aria-valuenow"), "2")
  await confirm(card)
  await page.getByRole("button", { name: "Usar en mi evaluación", exact: true }).click()
  let d = page.getByRole("dialog")
  await d.getByRole("checkbox", { name: "Incorporar Hipótesis propia ficticia", exact: true }).check()
  assert(await d.getByRole("button", { name: "Confirmar incorporación" }).isDisabled())
  await d.getByLabel("Estado del diagnóstico a registrar").selectOption("provisional")
  await d.getByRole("button", { name: "Confirmar incorporación" }).click()
  assert.equal(
    await page.getByLabel("Diagnóstico 1", { exact: true }).inputValue(),
    "Hipótesis propia ficticia",
  )
  await page.getByRole("button", { name: "Usar en mi evaluación", exact: true }).click()
  d = page.getByRole("dialog")
  await d.getByRole("checkbox", { name: "Incorporar Hipótesis propia ficticia", exact: true }).check()
  await d.getByLabel("Estado del diagnóstico a registrar").selectOption("confirmado")
  await d.getByRole("button", { name: "Confirmar incorporación" }).click()
  await d.getByText("Los diagnósticos seleccionados ya están registrados.", { exact: false }).waitFor()
  await d.getByRole("button", { name: "Cancelar", exact: true }).click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: out + "/diferenciales.png", fullPage: true })
  ok(
    "Diferenciales: exclusión con motivo, hipótesis propia, recuperación de formulario abierto, diagnóstico explícito y prevención de duplicados",
  )
  card = await edit("triage")
  await card.getByLabel("Nivel orientativo revisado").selectOption("moderado")
  await card.getByLabel("Fundamento de la clasificación").fill("Clasificación médica ficticia")
  await confirm(card)
  await transfer("Incorporar Clasificación: moderado")
  card = await edit("sugerenciasMedicas")
  await card.getByRole("button", { name: "Agregar elemento", exact: true }).click()
  await card.getByLabel("Elemento 1", { exact: true }).fill("Conducta revisada ficticia")
  await confirm(card)
  await transfer("Incorporar Conducta revisada ficticia")
  card = await edit("pautasAlarma")
  await card.getByLabel("Elemento 1", { exact: true }).fill("Pauta revisada ficticia")
  await confirm(card)
  await transfer("Incorporar Pauta revisada ficticia")
  card = await edit("preguntasFaltantes")
  await card.getByLabel("Decisión del elemento 1").selectOption("answered")
  await card.getByRole("button", { name: "Confirmar cambios" }).click()
  await card.getByRole("alert").waitFor()
  await card.getByLabel("Respuesta 1", { exact: true }).fill("Respuesta médica ficticia")
  await confirm(card)
  card = await edit("limitaciones")
  await card.getByLabel("Decisión del elemento 1").selectOption("clarified")
  await card.getByLabel("Aclaración 1", { exact: true }).fill("Aclaración médica ficticia")
  await confirm(card)
  card = await edit("disclaimer")
  await card
    .getByLabel("Observación sobre el alcance (opcional)")
    .fill("Observación del profesional ficticio")
  await confirm(card)
  assert.equal(await page.getByRole("progressbar").getAttribute("aria-valuenow"), "9")
  ok(
    "Nueve decisiones confirmadas; triage, conducta y alarmas reutilizados explícitamente; preguntas y limitaciones conservan aclaraciones",
  )
  await page
    .getByRole("navigation", { name: "Grupos de evaluación" })
    .getByRole("button", { name: /^Seguimiento/ })
    .click()
  await page
    .getByRole("group", { name: "¿Requiere seguimiento?" })
    .getByRole("button", { name: "No", exact: true })
    .click()
  await page
    .getByRole("group", { name: "¿Indicás una derivación?" })
    .getByRole("button", { name: "No", exact: true })
    .click()
  await page.getByRole("button", { name: "Guardar revisión", exact: true }).click()
  await page.getByText("Revisión pendiente guardada a las", { exact: false }).waitFor()
  const saved = await (await page.request.get(base + `/api/consultations/${id}/review`)).json()
  assert.equal(saved.content.schemaVersion, "partial-review.v3")
  const rec = unpackReview(saved.content, saved.originalTexts)
  const validation = reviewRequest(fixture, rec.sections, rec.notes, rec.medicalResult)
  assert(validation)
  const token = { generation: saved.generation, version: saved.version, originalRef: saved.originalRef }
  const corrupt = structuredClone(validation)
  corrupt.sections.find((s) => s.sectionKey === "diagnosticosDiferenciales").guided.items[0].source = 999
  assert.equal(
    (
      await page.request.patch(base + `/api/consultations/${id}/validate`, {
        data: { reviewToken: token, validation: corrupt },
      })
    ).status(),
    409,
  )
  assert.equal(
    (
      await page.request.patch(base + `/api/consultations/${id}/validate`, {
        data: { reviewToken: { ...token, version: token.version - 1 }, validation },
      })
    ).status(),
    token.version > 1 ? 409 : 400,
  )
  await page.getByRole("button", { name: "Revisar y finalizar", exact: true }).click()
  await page.getByRole("heading", { name: "Revisar antes de finalizar" }).waitFor()
  await page.screenshot({ path: out + "/previa.png", fullPage: true })
  let failed = false
  await page.route("**/api/consultations/*/validate", async (route) => {
    if (!failed) {
      failed = true
      await route.fulfill({ status: 503, json: { error: "Fallo ficticio" } })
    } else {
      const response = await route.fetch()
      assert.equal(response.status(), 200)
      await route.fulfill({ status: 503, json: { error: "Respuesta perdida ficticia" } })
    }
  })
  await page.getByRole("button", { name: "Confirmar y finalizar consulta" }).click()
  await page.getByText(/^Fallo ficticio Las decisiones/).waitFor()
  await page.getByRole("button", { name: "Confirmar y finalizar consulta" }).click()
  await page.getByRole("heading", { name: "Consulta finalizada", exact: true }).waitFor()
  await page.unroute("**/api/consultations/*/validate")
  const final = (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation
  assert.equal(final.doctor_validated_output.validationVersion, "clinical-validation.v3")
  assert.equal(final.doctor_validated_output.sections.filter((s) => s.guided).length, 9)
  assert.equal(final.doctor_validated_output.medicalResult.triage.origen, "medico")
  assert.equal(final.doctor_validated_output.medicalResult.diagnosticos.length, 1)
  assert.equal(sql(`select count(*) from clinical_results where consultation_id='${id}'`), "1")
  const pdf = await page.request.get(base + `/api/consultations/${id}/final-report`)
  assert.equal(pdf.status(), 200)
  fs.writeFileSync(out + "/informe.pdf", await pdf.body())
  const pdfText = execFileSync("pdftotext", [out + "/informe.pdf", "-"], { encoding: "utf8" })
  assert.match(pdfText, /Hipótesis propia ficticia/)
  assert.match(pdfText, /Respuesta médica ficticia/)
  assert((await admin.from("consultations").update({ doctor_validated_output: {} }).eq("id", id)).error)
  ok(
    "Firma v3: rechaza fuentes alteradas y versiones atrasadas, recupera fallo y respuesta perdida; resultado inmutable, proyección médica y PDF reales",
  )
  sql("update clinical_result_activation set enabled=false")
  const legacy = await create()
  await page.goto(base + "/consultations/" + legacy)
  card = await edit("disclaimer")
  await card.getByLabel("Observación sobre el alcance (opcional)").fill("Revisión sin resultado estructurado")
  await confirm(card)
  for (const group of EVALUATION_GROUPS.filter((g) => g.keys.length))
    for (const key of group.keys) {
      if (key === "disclaimer") continue
      card = await navigate(key)
      await card.getByRole("button", { name: "Aceptar propuesta", exact: true }).click()
    }
  for (const width of [1440, 1024, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    card = await navigate("diagnosticosDiferenciales")
    await card.getByRole("button", { name: "Editar propuesta", exact: true }).click()
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.screenshot({ path: out + `/editor-${width}.png`, fullPage: true })
    await card.getByRole("button", { name: "Cancelar edición" }).click()
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.getByRole("button", { name: "Revisar y finalizar", exact: true }).click()
  await page.getByRole("button", { name: "Confirmar y finalizar consulta" }).click()
  await page.getByRole("heading", { name: "Consulta finalizada", exact: true }).waitFor()
  const final2 = (await (await page.request.get(base + `/api/consultations/${legacy}`)).json()).consultation
  assert.equal(final2.doctor_validated_output.validationVersion, "clinical-validation.v3")
  assert(!final2.doctor_validated_output.medicalResult)
  assert.equal(
    sql(`select public.clinical_source(c)->>'kind' from consultations c where id='${legacy}'`),
    "structured",
  )
  assert.match(
    sql(`select public.clinical_source_text(c) from consultations c where id='${legacy}'`),
    /Revisión sin resultado estructurado/,
  )
  ok(
    "V3 sin resultado médico: nueve decisiones, firma, contexto histórico legible y formularios responsive 1440/1024/390/320",
  )
  assert.deepEqual(errors, [])
  fs.writeFileSync(
    out + "/resultados.json",
    JSON.stringify(
      {
        checks,
        errors,
        providers: "Sin invocar proveedores externos; fixtures ficticios y APIs/SQL/PDF locales reales",
      },
      null,
      2,
    ),
  )
} catch (error) {
  if (page) {
    await page.screenshot({ path: out + "/fallo.png", fullPage: true }).catch(() => {})
    fs.writeFileSync(
      out + "/fallo.txt",
      await page
        .locator("body")
        .innerText()
        .catch(() => ""),
    )
  }
  throw error
} finally {
  if (browser) await browser.close()
  sql(`update guided_review_activation set enabled=${guidedEnabled}`)
  sql(`update clinical_result_activation set enabled=${resultEnabled}`)
  if (doctor) {
    sql(
      `begin; set local session_replication_role=replica; do $$ declare t record; begin for t in select table_name from information_schema.columns where table_schema='public' and column_name='doctor_id' loop execute format('delete from public.%I where doctor_id=$1',t.table_name) using '${doctor}'::uuid; end loop; end $$; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`,
    )
    await admin.auth.admin.deleteUser(doctor)
  }
}
