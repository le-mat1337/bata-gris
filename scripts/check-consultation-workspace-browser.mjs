// Local UI + real authenticated APIs/SQL. AI provider responses are explicitly simulated.
import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { fixture } from "./fixtures/ux04b.mjs"
import { load } from "./lib/load-ts.mjs"
const { analysisContext } = load("lib/prompts/clinical-analysis.v3.ts")
const { EVALUATION_GROUPS, EVALUATION_LABELS } = load("lib/consultations/evaluation-navigation.ts")
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = JSON.parse(fs.readFileSync("/tmp/consultation-supabase.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = "http://localhost:3116",
  db = "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
  out = process.env.CONSULTATION_EVIDENCE_DIR || "docs/ux/evidence/consultation-workspace"
fs.mkdirSync(out, { recursive: true })
const sql = (q) =>
  execFileSync("psql", [db, "-v", "ON_ERROR_STOP=1", "-Atc", q], {
    encoding: "utf8",
  })
const enabled = sql("select enabled from public.clinical_result_activation").trim() === "t"
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const results = [],
  errors = []
const ok = (s) => {
  results.push(s)
  console.log("OK:", s)
}
let browser, doctor, page
async function assertPatientLayout(width) {
  const rail = page.locator(".consultation-patient-body")
  if (width >= 1024) {
    assert(await rail.isVisible(), `patient rail visible at ${width}`)
    const main = await page.locator(".consultation-main").boundingBox()
    const sidebar = await rail.boundingBox()
    assert(sidebar.x >= main.x + main.width, `patient rail beside workspace at ${width}`)
    assert(main.width >= 600, `usable consultation width at ${width}`)
  } else {
    assert(await page.getByRole("button", { name: /Paciente · Ver ficha/ }).isVisible())
    assert(!(await rail.isVisible()), `patient rail collapses below 1024 (${width})`)
  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${width}`)
}
try {
  sql("update public.clinical_result_activation set enabled=true")
  const email = `workspace-${randomUUID()}@example.test`,
    password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  assert.ifError(created.error)
  doctor = created.data.user.id
  assert.ifError(
    (
      await admin.from("doctors").insert({
        id: doctor,
        email,
        name: "Profesional ficticio",
        license_number: "TEST",
      })
    ).error,
  )
  const patient = await admin
    .from("patients")
    .insert({
      doctor_id: doctor,
      full_name: "Florencia Ficticia",
      first_name: "Florencia",
      last_name: "Ficticia",
      dni: "33450214",
      birth_date: "1987-03-12",
    })
    .select("id")
    .single()
  assert.ifError(patient.error)
  const pid = patient.data.id
  // Enough historical sources to exercise pagination and non-structured provenance.
  assert.ifError(
    (
      await admin.from("consultations").insert(
        Array.from({ length: 23 }, (_, i) => ({
          doctor_id: doctor,
          patient_id: pid,
          status: "validated",
          created_at: new Date(Date.UTC(2026, 7, 30 - i)).toISOString(),
          validated_at: new Date(Date.UTC(2026, 7, 30 - i, 15)).toISOString(),
          clinical_summary: `Control ficticio ${i}. Evolución histórica. Se omite IDENTIFICADOR-${i}.`,
        })),
      )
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
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("dialog", (d) => d.accept())
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL(base + "/inicio")
  // Open in place from each entry point. Cancellation must preserve URL and focus.
  for (const route of ["/", "/consultations"]) {
    await page.goto(base + route)
    if (route === "/consultations") {
      await page.getByText(/^Mostrando .+ consultas$/).waitFor()
      await page.getByRole("combobox", { name: "Período", exact: true }).selectOption("all")
    }
    const trigger = page.getByRole("button", {
      name: "Nueva consulta",
      exact: true,
    })
    await trigger.click()
    await page.getByRole("dialog").waitFor()
    assert.equal(page.url(), base + route)
    await page.keyboard.press("Escape")
    await page.getByRole("dialog").waitFor({ state: "detached" })
    await page.waitForFunction(() => document.activeElement?.textContent?.includes("Nueva consulta"))
    assert.equal(page.url(), base + route)
  }
  assert.equal(await page.getByRole("combobox", { name: "Período", exact: true }).inputValue(), "all")
  ok("Nueva consulta abre sobre Inicio/Consultas sin navegación; cancelar restaura foco y conserva filtros")
  await page.getByRole("button", { name: "Nueva consulta", exact: true }).click()
  await page.getByRole("dialog").waitFor()
  assert.equal(await page.getByRole("dialog").count(), 1)
  const search = page.getByRole("textbox", {
    name: "Buscar por nombre, apellido o documento",
  })
  await search.fill("No coincide")
  await page.getByText("No encontramos pacientes.", { exact: false }).waitFor()
  await search.fill("Florencia")
  await page.getByRole("button", { name: /Florencia Ficticia/ }).click()
  await page.screenshot({ path: out + "/01-seleccion.png" })
  let lostCreate = true
  await page.route("**/api/consultations", async (route) => {
    if (route.request().method() === "POST" && lostCreate) {
      lostCreate = false
      await route.fetch()
      await route.abort("failed")
    } else await route.continue()
  })
  await page.getByRole("button", { name: "Iniciar consulta", exact: true }).click()
  await page.getByRole("button", { name: "Comprobar y continuar" }).click()
  await page.waitForURL(/\/consultations\/[a-f0-9-]{36}$/)
  const id = page.url().split("/").pop()
  assert.equal(
    (await admin.from("consultations").select("id").eq("doctor_id", doctor).eq("status", "draft")).data
      .length,
    1,
  )
  await page.unroute("**/api/consultations")
  ok(
    "A: búsqueda automática, selección por identidad, inicio con respuesta perdida reconciliado sin duplicados",
  )
  await page.getByRole("heading", { name: "Registro de la consulta", exact: true }).waitFor()
  await page.locator("#quick-read-data").waitFor()
  await page.screenshot({ path: out + "/02-registro.png" })
  await page.getByRole("button", { name: "Escribir notas", exact: true }).click()
  await page
    .getByLabel("Notas de la consulta", { exact: true })
    .fill("Motivo ficticio. Síntesis redactada por el médico con evolución de dos días.")
  await page.locator("#quick-read-data").click()
  await page.getByRole("dialog").waitFor()
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "detached" })
  await page.waitForFunction(() => document.activeElement?.id === "quick-read-data")
  assert.equal(await page.evaluate(() => document.activeElement?.id), "quick-read-data")
  await page.locator("#quick-edit-data").click()
  await page.locator("#detail-firstName").fill("Nombre temporal")
  await page.keyboard.press("Escape")
  // First Escape discards only the administrative edits and returns to the read view.
  await page.getByRole("button", { name: "Guardar cambios", exact: true }).waitFor({ state: "detached" })
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "detached" })
  await page.locator("#quick-history").click()
  await page.getByRole("dialog").waitFor()
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "detached" })
  assert.match(await page.getByLabel("Notas de la consulta", { exact: true }).inputValue(), /Motivo ficticio/)
  ok(
    "H: ficha, edición administrativa con descarte protegido e historial en modales conservan notas y devuelven foco",
  )
  await page.getByRole("button", { name: "Revisar como resumen escrito por mí" }).click()
  assert.match(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), /Motivo ficticio/)
  await page.getByRole("button", { name: "Volver a registrar", exact: true }).click()
  assert.match(await page.getByLabel("Notas de la consulta", { exact: true }).inputValue(), /Motivo ficticio/)
  let resolveSummary
  await page.route("**/api/clinical-summary", async (route) => {
    await new Promise((r) => (resolveSummary = r))
    await route.fulfill({
      status: 200,
      json: {
        clinicalSummary: "Propuesta ficticia generada para comparación. No contiene datos reales.",
      },
    })
  })
  await page.getByRole("button", { name: "Preparar resumen con IA" }).click()
  await page
    .getByLabel("Resumen clínico", { exact: true })
    .fill("Edición médica durante la generación. Este texto debe conservarse.")
  await page.waitForTimeout(150)
  resolveSummary()
  await page.getByText("Propuesta para comparar", { exact: false }).waitFor()
  assert.match(
    await page.getByLabel("Resumen clínico", { exact: true }).inputValue(),
    /durante la generación/,
  )
  await page.getByRole("button", { name: "Reemplazar contenido", exact: true }).click()
  assert.match(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), /Propuesta ficticia/)
  await page.getByRole("button", { name: "Deshacer sustitución" }).click()
  assert.match(
    await page.getByLabel("Resumen clínico", { exact: true }).inputValue(),
    /durante la generación/,
  )
  await page.getByRole("button", { name: "Nueva propuesta", exact: true }).click()
  await page.waitForTimeout(150)
  resolveSummary()
  await page.getByRole("button", { name: "Descartar propuesta", exact: true }).click()
  assert.match(
    await page.getByLabel("Resumen clínico", { exact: true }).inputValue(),
    /durante la generación/,
  )
  await page.getByLabel("Resumen clínico", { exact: true }).fill("")
  await page.getByRole("button", { name: "Nueva propuesta", exact: true }).click()
  await page.waitForTimeout(150)
  resolveSummary()
  await page.waitForFunction(() =>
    document.querySelector("#clinical-summary")?.value.includes("Propuesta ficticia"),
  )
  assert.equal(await page.getByText("Propuesta para comparar", { exact: false }).count(), 0)
  await page.unroute("**/api/clinical-summary")
  ok(
    "D/E: entrada directa, notas conservadas al volver, generación vacía automática, escritura concurrente, comparar/reemplazar/descartar/deshacer",
  )
  await page.getByRole("button", { name: "Ver transcripción", exact: true }).click()
  await page.screenshot({ path: out + "/03-resumen.png" })
  await page.getByRole("button", { name: "Elegir antecedentes", exact: true }).click()
  const dialog = page.getByRole("dialog")
  await dialog.getByRole("checkbox").first().check()
  await dialog.getByRole("button", { name: "Cargar más consultas" }).click()
  await dialog.getByText("23 consultas cargadas", { exact: false }).waitFor()
  await dialog.getByRole("checkbox").last().check()
  await dialog.getByRole("textbox", { name: "Buscar en consultas cargadas" }).fill("Control ficticio 22")
  assert.equal(await dialog.getByRole("checkbox").count(), 1)
  await dialog.getByText("Revisar información a excluir", { exact: true }).click()
  await dialog
    .getByRole("textbox", { name: /Fragmentos exactos a excluir/ })
    .first()
    .fill("IDENTIFICADOR-0")
  const contextBounds = await dialog.boundingBox()
  assert(contextBounds.width > 1000 && contextBounds.height <= 920 && contextBounds.y >= 0)
  assert(await dialog.getByRole("heading", { name: "Elegir antecedentes", exact: true }).isVisible())
  await dialog
    .locator(".context-dialog-body, .context-dialog-body > section")
    .evaluateAll((nodes) => nodes.forEach((node) => (node.scrollTop = 0)))
  await page.screenshot({ path: out + "/04-antecedentes.png" })
  await dialog.getByRole("button", { name: "Usar 2 antecedentes" }).click()
  let failContext = true
  await page.route("**/api/consultations/*/context", async (route) => {
    if (route.request().method() === "POST" && failContext) {
      failContext = false
      await route.fulfill({
        status: 503,
        json: { error: "Fallo de preparación ficticio" },
      })
    } else await route.continue()
  })
  await page
    .getByRole("button", {
      name: "Guardar resumen y generar análisis",
      exact: true,
    })
    .click()
  await page.getByText("Resumen guardado. Fallo de preparación ficticio").waitFor()
  const saved = (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation
  assert.equal(saved.status, "summarized")
  assert.equal(await page.getByRole("button", { name: "Ver transcripción", exact: true }).isDisabled(), true)
  await page.getByRole("button", { name: "Reintentar preparación", exact: true }).click()
  await page
    .getByText("Resumen guardado. No se pudo generar el análisis.", {
      exact: false,
    })
    .waitFor()
  await page.unroute("**/api/consultations/*/context")
  const prepared = await (await page.request.get(base + `/api/consultations/${id}/context`)).json()
  assert.equal(prepared.context.sources.length, 2)
  assert.match(prepared.context.sources[0].preparedText, /\[dato omitido\]/)
  assert(!JSON.stringify(prepared.preview).includes("system"))
  ok(
    "F/G: paginación, filtro sobre historial cargado, selección conservada, exclusión con original intacto; falla de contexto recuperada, resumen guardado y descarte temporal; proveedor no configurado comunicado",
  )
  // Simulate provider output only. Summary, context, review and signature use real authenticated APIs.
  await page.route("**/api/clinical-analysis", async (route) => {
    const ctx = (await (await page.request.get(base + `/api/consultations/${id}/context`)).json()).context
    const generated = {
      ...fixture,
      metadata: { ...fixture.metadata, promptVersion: "clinical-analysis.v3" },
      longitudinalContext: analysisContext(ctx),
    }
    assert.ifError(
      (
        await admin
          .from("consultations")
          .update({
            status: "ai_generated",
            ai_output: generated,
            structured_data: generated.structuredData,
            prompt_version: "clinical-analysis.v3",
            model_used: generated.metadata.modelUsed,
            ai_generated_at: new Date().toISOString(),
          })
          .eq("id", id)
      ).error,
    )
    await route.fulfill({ status: 200, json: { success: true } })
  })
  await page.getByRole("button", { name: "Reintentar preparación", exact: true }).click()
  await page.getByRole("heading", { name: "Evaluación médica", exact: true }).waitFor()
  await page.unroute("**/api/clinical-analysis")
  // One active section, inline editing, protected decision changes and preserved draft buffers.
  await page.getByRole("button", { name: "Editar propuesta", exact: true }).click()
  await page
    .getByLabel("Versión editada por el médico")
    .fill("Edición médica ficticia conservada entre secciones.")
  await page
    .getByRole("navigation", { name: "Secciones del grupo" })
    .getByRole("button", { name: /^Datos y hallazgos/ })
    .click()
  await page
    .getByRole("navigation", { name: "Secciones del grupo" })
    .getByRole("button", { name: /^Resumen clínico/ })
    .click()
  assert.match(
    await page.getByLabel("Versión editada por el médico").inputValue(),
    /conservada entre secciones/,
  )
  await page.getByRole("button", { name: "Descartar propuesta", exact: true }).click()
  await page.getByRole("button", { name: "Cambiar decisión", exact: true }).click()
  assert.equal(
    await page.getByRole("progressbar", { name: "Progreso de revisión" }).getAttribute("aria-valuenow"),
    "0",
  )
  await page.getByLabel("Motivo del rechazo (obligatorio)").fill("Motivo ficticio de descarte")
  await page.getByRole("button", { name: "Editar propuesta", exact: true }).click()
  await page.getByRole("button", { name: "Conservar decisión", exact: true }).click()
  assert.equal(
    await page.getByLabel("Motivo del rechazo (obligatorio)").inputValue(),
    "Motivo ficticio de descarte",
  )
  await page.getByRole("button", { name: "Editar propuesta", exact: true }).click()
  await page.getByRole("button", { name: "Cambiar decisión", exact: true }).click()
  assert.match(
    await page.getByLabel("Versión editada por el médico").inputValue(),
    /conservada entre secciones/,
  )
  for (const group of EVALUATION_GROUPS.filter((g) => g.keys.length)) {
    await page
      .getByRole("navigation", { name: "Grupos de evaluación" })
      .getByRole("button", { name: new RegExp("^" + group.label) })
      .click()
    for (const key of group.keys) {
      await page
        .getByRole("navigation", { name: "Secciones del grupo" })
        .getByRole("button", { name: new RegExp("^" + EVALUATION_LABELS[key]) })
        .click()
      assert.equal(await page.locator('[id^="review-"]:visible').count(), 1)
      await page.getByRole("button", { name: "Aceptar propuesta", exact: true }).click()
      if (await page.getByRole("alertdialog").isVisible())
        await page.getByRole("button", { name: "Cambiar decisión", exact: true }).click()
      assert(await page.locator(`#heading-${key}`).isVisible(), "accepting does not auto-advance")
      if (key === "diagnosticosDiferenciales") {
        assert.equal(await page.getByLabel("Diagnóstico 1", { exact: true }).count(), 0)
        await page.getByRole("button", { name: "Agregar diagnóstico médico" }).click()
        await page.getByLabel("Diagnóstico 1", { exact: true }).fill("Diagnóstico ficticio")
        await page.getByText("Agregar código diagnóstico (opcional)", { exact: true }).click()
        await page.getByLabel("CIE-11 MMS · 2026-01 · español").fill("ZZ00")
        await page
          .getByRole("navigation", { name: "Secciones del grupo" })
          .getByRole("button", { name: /^Clasificación y urgencia/ })
          .click()
        await page
          .getByRole("navigation", { name: "Secciones del grupo" })
          .getByRole("button", { name: /^Diagnósticos diferenciales/ })
          .click()
        assert.equal(await page.getByLabel("CIE-11 MMS · 2026-01 · español").inputValue(), "ZZ00")
        await page.getByRole("button", { name: "Sin código", exact: true }).click()
        await page.getByText("Agregar código diagnóstico (opcional)", { exact: true }).click()
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.waitForFunction(
          () =>
            document.querySelector(".consultation-patient-body")?.getBoundingClientRect().top ===
            document.querySelector(".consultation-header")?.getBoundingClientRect().top,
        )
        await page.screenshot({
          path: out + "/05-evaluacion.png",
          fullPage: true,
        })
        await page.setViewportSize({ width: 1024, height: 900 })
        await assertPatientLayout(1024)
        assert.equal(
          await page
            .locator(".evaluation-comparison:visible")
            .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length),
          1,
        )
        await page.screenshot({ path: out + "/evaluacion-1024.png", fullPage: true })
        await page.setViewportSize({ width: 1440, height: 1000 })
        await page.getByLabel("Diagnóstico 1", { exact: true }).focus()
        await page.keyboard.press("Tab")
        assert(
          await page.getByLabel("Estado del diagnóstico 1").evaluate((el) => el === document.activeElement),
        )
        const fieldBounds = await page.getByLabel("Estado del diagnóstico 1").boundingBox()
        const actionBounds = await page.locator(".evaluation-workspace .consultation-actions").boundingBox()
        assert(
          fieldBounds.y + fieldBounds.height <= actionBounds.y,
          "keyboard-focused field stays above action bar",
        )
        assert(actionBounds.height <= 110, "desktop action bar remains compact")
      }
      if (key === "triage")
        await page
          .getByLabel("Fundamento del triage o de su ausencia")
          .fill("Sin clasificación definitiva en este caso ficticio.")
    }
  }
  await page.getByRole("button", { name: "Siguiente pendiente", exact: true }).click()
  await page.locator("#followup-title").waitFor()
  ok(
    "Evaluación guiada: una sección activa, edición/rechazo protegidos y conservados, sin diagnóstico automático; siguiente pendiente encuentra seguimiento",
  )
  await page
    .getByRole("navigation", { name: "Grupos de evaluación" })
    .getByRole("button", { name: /^Seguimiento/ })
    .click()
  await page
    .getByRole("group", { name: "¿Requiere seguimiento?" })
    .getByRole("button", { name: "Sí", exact: true })
    .click()
  await page.getByLabel("Fecha prevista", { exact: false }).fill("2026-12-30")
  await page.getByLabel("Nota de seguimiento", { exact: true }).fill("Control ficticio de evolución.")
  await page
    .getByRole("group", { name: "¿Indicás una derivación?" })
    .getByRole("button", { name: "Sí", exact: true })
    .click()
  await page.getByRole("combobox", { name: "Especialidad / destino (opcional)" }).click()
  await page.getByRole("option", { name: "Otorrinolaringología", exact: true }).click()
  await page.getByLabel("Motivo / nota médica", { exact: true }).fill("Valoración ficticia por especialista.")
  await page.getByRole("button", { name: "Guardar revisión", exact: true }).click()
  await page.getByText("Revisión pendiente guardada a las", { exact: false }).waitFor()
  await page.reload()
  await page
    .getByRole("navigation", { name: "Grupos de evaluación" })
    .getByRole("button", { name: /^Seguimiento/ })
    .click()
  assert.equal(await page.getByLabel("Fecha prevista", { exact: false }).inputValue(), "2026-12-30")
  assert.equal(
    await page.getByLabel("Nota de seguimiento", { exact: true }).inputValue(),
    "Control ficticio de evolución.",
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: out + "/06-seguimiento.png", fullPage: true })
  ok(
    "A: nueve decisiones reales, diagnóstico explícito, seguimiento y revisión parcial recuperados después de recarga",
  )
  await page.getByRole("button", { name: "Revisar y finalizar", exact: true }).click()
  await page.getByRole("heading", { name: "Revisar antes de finalizar" }).waitFor()
  let failValidation = true
  await page.route("**/api/consultations/*/validate", async (route) => {
    if (failValidation) {
      failValidation = false
      await route.fulfill({
        status: 503,
        json: { error: "Validación temporalmente no disponible" },
      })
    } else {
      const response = await route.fetch()
      assert.equal(response.status(), 200, await response.text())
      await route.abort("failed")
    }
  })
  await page.getByRole("button", { name: "Confirmar y finalizar consulta" }).click()
  await page.getByText("Validación temporalmente no disponible", { exact: false }).last().waitFor()
  await page.getByRole("button", { name: "Confirmar y finalizar consulta" }).click()
  await page.getByRole("heading", { name: "Consulta finalizada", exact: true }).waitFor()
  await page.unroute("**/api/consultations/*/validate")
  const final = (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation
  assert.equal(final.status, "validated")
  assert.equal(final.doctor_validated_output.medicalResult.carePlan.followUpDate, "2026-12-30")
  assert.equal(final.doctor_validated_output.medicalResult.diagnosticos.length, 1)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: out + "/07-finalizada.png", fullPage: true })
  const pdf = await page.request.get(base + `/api/consultations/${id}/final-report`)
  assert.equal(pdf.status(), 200)
  assert((await pdf.body()).subarray(0, 5).toString() === "%PDF-")
  fs.writeFileSync(out + "/informe-ficticio.pdf", await pdf.body())
  const pdfText = execFileSync("pdftotext", [out + "/informe-ficticio.pdf", "-"], { encoding: "utf8" })
  assert.match(pdfText, /Diagnóstico ficticio/)
  assert.match(pdfText, /Otorrinolaringología/)
  assert.match(pdfText, /2026-12-30|30 de diciembre de 2026/)
  assert(!pdfText.includes("Material de audio sintético"))
  await page.getByRole("button", { name: "Ver informe", exact: true }).click()
  await page.getByTitle("Informe clínico validado").waitFor()
  await page.waitForFunction(() => document.activeElement?.textContent === "Informe clínico validado")
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "detached" })
  await page.waitForFunction(() => document.activeElement?.textContent === "Ver informe")
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Ver informe")
  ok(
    "A/G: previa, error de validación, respuesta de firma perdida reconciliada, cierre atómico, informe y PDF reales",
  )
  for (const width of [1440, 1024, 1023, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await assertPatientLayout(width)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `overflow ${width}`)
    await page.screenshot({ path: out + `/final-${width}.png` })
  }
  ok("H: vista final sin desborde horizontal a 1440/1024/768/390/320")
  // Verify the supported review without structured result: no empty comparison column.
  sql("update public.clinical_result_activation set enabled=false")
  const legacy = await admin
    .from("consultations")
    .insert({
      doctor_id: doctor,
      patient_id: pid,
      status: "ai_generated",
      clinical_summary: "Resumen ficticio para revisión por secciones.",
      ai_output: fixture,
      structured_data: fixture.structuredData,
    })
    .select("id")
    .single()
  assert.ifError(legacy.error)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(base + `/consultations/${legacy.data.id}`)
  await page.getByRole("button", { name: "Aceptar propuesta", exact: true }).waitFor()
  await page.locator("#quick-read-data").waitFor()
  const headerBox = await page.locator(".consultation-header").boundingBox()
  const railBox = await page.locator(".consultation-patient-body").boundingBox()
  assert(Math.abs(headerBox.y - railBox.y) < 4, "rail starts next to the header")
  assert(railBox.y + railBox.height <= 1000 && railBox.y + railBox.height >= 970, "rail uses viewport height")
  for (const width of [1440, 1024, 1023, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 })
    await assertPatientLayout(width)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.equal(await page.locator(".evaluation-comparison:visible").count(), 0)
    const cardWidth = (await page.locator("#review-resumenClinico").boundingBox()).width
    const mainWidth = (await page.locator(".consultation-main").boundingBox()).width
    assert(cardWidth / mainWidth > 0.95, "legacy section uses available width")
    await page.screenshot({
      path: out + `/evaluacion-sin-estructura-${width}.png`,
      fullPage: true,
    })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  for (const group of EVALUATION_GROUPS.filter((g) => g.keys.length)) {
    await page
      .getByRole("navigation", { name: "Grupos de evaluación" })
      .getByRole("button", { name: new RegExp("^" + group.label) })
      .click()
    for (const key of group.keys) {
      await page
        .getByRole("navigation", { name: "Secciones del grupo" })
        .getByRole("button", { name: new RegExp("^" + EVALUATION_LABELS[key]) })
        .click()
      await page.getByRole("button", { name: "Aceptar propuesta", exact: true }).click()
    }
  }
  await page.getByRole("button", { name: "Revisar y finalizar", exact: true }).click()
  await page.getByRole("heading", { name: "Revisar antes de finalizar" }).waitFor()
  await page.getByRole("button", { name: "Confirmar y finalizar consulta" }).click()
  await page.getByRole("heading", { name: "Consulta finalizada", exact: true }).waitFor()
  const legacySaved = (await (await page.request.get(base + `/api/consultations/${legacy.data.id}`)).json())
    .consultation
  assert.equal(legacySaved.doctor_validated_output.validationVersion, "clinical-validation.v1")
  ok(
    "Revisión sin resultado estructurado: ancho completo, ficha junto al encabezado hasta el borde del viewport, responsive y firma v1 real",
  )
  sql("update public.clinical_result_activation set enabled=true")
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(base + "/consultations/new")
  await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click()
  assert.equal(await page.getByRole("dialog").count(), 1)
  await page.locator("#new-firstName").fill("Paciente Nuevo")
  await page.locator("#new-lastName").fill("Ficticio")
  await page.getByText("No dispone / No informado", { exact: true }).click()
  await page.getByText("Fecha no informada", { exact: true }).click()
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.getByText("Sin contacto disponible", { exact: true }).click()
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.getByRole("radio", { name: "No informada", exact: true }).check()
  await page.getByRole("button", { name: "Guardar paciente", exact: true }).click()
  await page.getByRole("button", { name: "Iniciar consulta", exact: true }).waitFor()
  await page.getByRole("button", { name: "Iniciar consulta", exact: true }).click()
  await page.waitForURL(/\/consultations\/[a-f0-9-]{36}$/)
  ok("B: alta reutilizada sin modales superpuestos, selección de datos reales e inicio")
  await page.goto(base + "/consultations/new")
  await page.getByRole("button", { name: "Continuar sin identificar", exact: true }).click()
  await page.getByRole("button", { name: "Iniciar consulta", exact: true }).click()
  await page.waitForURL(/\/consultations\/[a-f0-9-]{36}$/)
  const anonymous = page.url().split("/").pop()
  const history = await page.request.get(base + `/api/consultations/${anonymous}/context`)
  assert.equal((await history.json()).items.length, 0)
  await page.getByRole("button", { name: "Redactar resumen manualmente" }).click()
  await page
    .getByLabel("Resumen clínico", { exact: true })
    .fill("Resumen ficticio sin identificar al paciente. No hay antecedentes asociados.")
  let summarySaveFailed = false
  await page.route("**/api/consultations/*/summary", async (route) => {
    if (!summarySaveFailed) {
      summarySaveFailed = true
      await route.fulfill({
        status: 503,
        json: { error: "Guardado no disponible" },
      })
    } else {
      const response = await route.fetch()
      assert.equal(response.status(), 200, await response.text())
      await route.abort("failed")
    }
  })
  await page.getByRole("button", { name: "Guardar resumen y continuar después" }).click()
  await page
    .getByText("No se pudo guardar el resumen. Tu texto sigue aquí.", {
      exact: false,
    })
    .waitFor()
  assert.match(
    await page.getByLabel("Resumen clínico", { exact: true }).inputValue(),
    /Resumen ficticio sin identificar/,
  )
  await page.getByRole("button", { name: "Guardar resumen y continuar después" }).click()
  await page.getByText("Resumen y selección guardados. Podés continuar después.").waitFor()
  await page.unroute("**/api/consultations/*/summary")
  assert.equal(
    (await (await page.request.get(base + `/api/consultations/${anonymous}`)).json()).consultation.status,
    "summarized",
  )
  ok(
    "C/G: consulta sin identificar, historial vacío; fallo de guardado conserva texto y respuesta perdida se reconcilia al guardar resumen manual sin IA",
  )
  const oldVersion = await page.request.patch(base + `/api/consultations/${anonymous}/summary`, {
    data: {
      clinicalSummary: "Otro resumen ficticio sobre una versión antigua.",
      expectedSummaryAt: null,
    },
  })
  assert.equal(oldVersion.status(), 409)
  const staleContext = await page.request.post(base + `/api/consultations/${anonymous}/context`, {
    data: {
      operationId: randomUUID(),
      expectedContextId: null,
      expectedSummaryAt: null,
      preparedSummary: "Contexto ficticio obsoleto",
      references: [],
    },
  })
  assert.equal(staleContext.status(), 409)
  ok("F: servidor rechaza edición y preparación sobre versiones anteriores")

  const audioStart = await page.request.post(base + "/api/consultations", {
    data: { operationId: randomUUID(), patient: { kind: "anonymous" } },
  })
  const audioId = (await audioStart.json()).consultationId
  await page.goto(base + `/consultations/${audioId}`)
  await page
    .getByLabel("Confirmo el consentimiento para grabar y transcribir.", {
      exact: false,
    })
    .check()
  let failTranscription = true
  await page.route("**/api/transcriptions", async (route) => {
    if (failTranscription) {
      failTranscription = false
      await route.fulfill({
        status: 502,
        json: { error: "Transcripción ficticia no disponible" },
      })
    } else
      await route.fulfill({
        status: 200,
        json: {
          transcription: "Material de audio sintético para una prueba de transcripción.",
        },
      })
  })
  await page.getByRole("button", { name: "Iniciar grabación", exact: true }).click()
  await page.getByText("Grabando", { exact: true }).waitFor()
  assert(await page.getByRole("button", { name: "Redactar resumen manualmente" }).isDisabled())
  await page.waitForTimeout(1200)
  await page.getByRole("button", { name: "Pausar", exact: true }).click()
  await page.getByRole("button", { name: "Reanudar", exact: true }).click()
  await page.getByRole("button", { name: "Detener", exact: true }).click()
  await page.getByRole("button", { name: "Transcribir audio", exact: true }).click()
  await page.getByRole("button", { name: "Reintentar transcripción", exact: true }).click()
  await page
    .getByText("Material de audio sintético para una prueba de transcripción.", { exact: true })
    .waitFor()
  assert.equal(await page.locator("audio").count(), 1)
  await page.unroute("**/api/transcriptions")
  await page.getByRole("button", { name: "Redactar resumen manualmente" }).click()
  await page
    .getByLabel("Resumen clínico", { exact: true })
    .fill("Resumen médico conservado ante errores del proveedor de propuestas.")
  await page.route("**/api/clinical-summary", (route) =>
    route.fulfill({ status: 200, json: { clinicalSummary: "" } }),
  )
  await page.getByRole("button", { name: "Nueva propuesta", exact: true }).click()
  await page.getByText("La propuesta llegó vacía. Tu resumen no cambió.").waitFor()
  assert.equal(
    await page.getByLabel("Resumen clínico", { exact: true }).inputValue(),
    "Resumen médico conservado ante errores del proveedor de propuestas.",
  )
  await page.unroute("**/api/clinical-summary")
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await assertPatientLayout(width)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `registro ${width}`)
    await page.screenshot({
      path: out + `/revision-${width}.png`,
      fullPage: true,
    })
  }
  await page.getByRole("button", { name: "Elegir antecedentes", exact: true }).click()
  await page.getByRole("dialog").getByRole("heading", { name: "Elegir antecedentes", exact: true }).waitFor()
  const mobileBounds = await page.getByRole("dialog").boundingBox()
  assert(mobileBounds.width <= 320 && mobileBounds.height <= 828 && mobileBounds.y >= 0)
  await page.keyboard.press("Tab")
  assert(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "detached" })
  assert.equal(await page.getByRole("dialog").count(), 0)
  await page.waitForFunction(() => document.activeElement?.textContent === "Elegir antecedentes")
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Elegir antecedentes")
  ok(
    "G/H: captura sintética real con pausa/reanudación, error y reintento de transcripción sin perder audio; propuesta vacía conserva texto; revisión responsive y foco/Escape del modal",
  )
  assert.deepEqual(errors, [])
  fs.writeFileSync(
    out + "/resultados.json",
    JSON.stringify(
      {
        checks: results,
        provider: "Simulado; no se invocó proveedor real",
        errors,
      },
      null,
      2,
    ),
  )
} catch (error) {
  if (page) {
    await page.screenshot({ path: out + "/fallo.png", fullPage: true }).catch(() => {})
    fs.writeFileSync(
      "/tmp/consultation-page.txt",
      await page
        .locator("body")
        .innerText()
        .catch(() => ""),
    )
  }
  throw error
} finally {
  if (browser) await browser.close()
  sql(`update public.clinical_result_activation set enabled=${enabled}`)
  if (doctor) {
    sql(
      `begin; set local session_replication_role=replica; do $$ declare t record; begin for t in select table_name from information_schema.columns where table_schema='public' and column_name='doctor_id' loop execute format('delete from public.%I where doctor_id=$1',t.table_name) using '${doctor}'::uuid; end loop; end $$; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`,
    )
    await admin.auth.admin.deleteUser(doctor)
  }
  fs.writeFileSync(out + "/progreso.json", JSON.stringify({ checks: results, errors }, null, 2))
}
