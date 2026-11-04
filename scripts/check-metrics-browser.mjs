import fs from "node:fs"
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
const { fixture } = await import("./fixtures/ux04b.mjs")
const { emptyMedicalResult } = load("lib/schemas/medical-result.ts")
const s = localTestSettings(),
  base = process.env.METRICS_BASE_URL ?? "http://127.0.0.1:3114"
assert.equal(s.API_URL, "http://127.0.0.1:55321")
assert.match(base, /^http:\/\/127\.0\.0\.1:/)
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const email = `metrics-${crypto.randomUUID()}@example.test`,
  password = crypto.randomBytes(24).toString("base64url")
const { data: user, error } = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
})
assert.ifError(error)
const doctor = user.user.id,
  patient = crypto.randomUUID(),
  ids = Array.from({ length: 28 }, () => crypto.randomUUID())
const sql = (q) =>
  execFileSync("psql", [s.DB_URL, "-v", "ON_ERROR_STOP=1", "-c", q], {
    stdio: "pipe",
  })
const literal = (v) => "'" + JSON.stringify(v).replaceAll("'", "''") + "'::jsonb"
const out = process.env.METRICS_OUTPUT || "docs/ux/evidence/metrics-2026-09-25"
fs.mkdirSync(out, { recursive: true })
let browser
try {
  assert.ifError(
    (
      await admin.from("doctors").insert({
        id: doctor,
        name: "Médica de prueba",
        email,
        license_number: "FICTICIA",
      })
    ).error,
  )
  assert.ifError(
    (
      await admin.from("patients").insert({
        id: patient,
        doctor_id: doctor,
        full_name: "Paciente ficticio de métricas",
        birth_date: "1980-02-03",
        coverage_status: "with_coverage",
        coverage: "Cobertura ficticia",
      })
    ).error,
  )
  assert.ifError(
    (
      await admin.from("consultations").insert(
        ids.map((id, i) => ({
          id,
          doctor_id: doctor,
          patient_id: i < 22 ? patient : null,
          status: "validated",
          created_at: `2026-09-${String((i % 25) + 1).padStart(2, "0")}T12:00:00Z`,
          validated_at: "2026-09-25T12:00:00Z",
          ai_output: fixture,
          follow_up_required: i < 10 ? true : i < 20 ? false : null,
          follow_up_date: i < 10 ? "2027-03-01" : null,
          interconsultation_decision: i < 18 ? "accepted" : "pending",
          interconsultation_specialty:
            i < 8 ? "Cardiología" : i < 13 ? "Endocrinología" : i < 16 ? "OTRA" : null,
        })),
      )
    ).error,
  )
  const results = ids
    .slice(0, 24)
    .map((id, i) => {
      const r = {
        ...emptyMedicalResult(),
        triage:
          i % 5 === 4
            ? {
                origen: "sin_clasificacion",
                fundamento: "Sin datos suficientes",
              }
            : {
                origen: "medico",
                nivel: ["bajo", "moderado", "alto", "emergencia"][i % 4],
                fundamento: "Resultado ficticio",
              },
        diagnosticos:
          i === 23
            ? []
            : [
                {
                  id: crypto.randomUUID(),
                  descripcion: [
                    "Hipertensión arterial",
                    "Diabetes tipo 2",
                    "Dislipidemia",
                    "Asma",
                    "Hipotiroidismo",
                    "Diagnóstico registrado sin código",
                  ][i % 6],
                  estado: i % 7 === 0 ? "provisional" : "confirmado",
                  codificacion: null,
                },
              ],
      }
      return `insert into public.clinical_results(consultation_id,doctor_id,patient_id,consultation_at,signed_at,result) select id,doctor_id,patient_id,created_at,validated_at,${literal(r)} from public.consultations where id='${id}';`
    })
    .join("\n")
  sql(
    `begin; ${results} alter table public.consultations disable trigger specialty_catalog; update public.consultations set interconsultation_specialty='  Guardia especial histórica  ' where id='${ids[0]}'; alter table public.consultations enable trigger specialty_catalog; commit;`,
  )
  const { chromium } =
    await import("/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  })
  const page = await browser.newPage({
      viewport: { width: 1440, height: 1100 },
    }),
    errors = []
  const metricRequests = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/metrics/clinical")
      metricRequests.push(new URL(request.url()).searchParams.get("block"))
  })
  const settle = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
  page.on("pageerror", (e) => errors.push(e.message))
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL(base + "/inicio")
  await page.goto(base + "/metrics?period=custom&start=2026-09-01&through=2026-09-30")
  await page.getByRole("link", { name: "Ver seguimientos", exact: true }).waitFor()
  await page.waitForFunction(() => !document.querySelector('section[aria-busy="true"]'))
  assert.equal(
    await page.locator('[role="alert"]').filter({ hasText: /\S/ }).count(),
    0,
    await page.locator('[role="alert"]').allTextContents(),
  )
  assert.equal(metricRequests.length, 7, "initial fetch per visible block")
  await page.getByRole("button", { name: "Presuntivos", exact: true }).click()
  await page
    .getByText("Base: 1 pacientes únicos con al menos un diagnóstico provisional.", { exact: true })
    .waitFor()
  await settle()
  assert.deepEqual(
    metricRequests.slice(7),
    ["diagnosticos"],
    "diagnostic filter only fetches diagnoses",
  )
  await page.getByRole("button", { name: "Confirmados", exact: true }).click()
  await page
    .getByText("Base: 1 pacientes únicos con al menos un diagnóstico confirmado.", { exact: true })
    .waitFor()
  await settle()
  assert.equal(metricRequests.length, 8, "confirmed diagnoses are cached")
  await page.getByRole("button", { name: "Aplicar", exact: true }).click()
  await settle()
  assert.equal(metricRequests.length, 8, "date form does not reload the page")
  await page.getByRole("combobox", { name: "Período", exact: true }).selectOption("all")
  await page.getByRole("link", { name: "Ver seguimientos", exact: true }).waitFor()
  await page.waitForFunction(() => !document.querySelector('section[aria-busy="true"]'))
  assert.equal(metricRequests.length, 15, "a new period fetches its blocks")
  await page.goBack()
  await page.getByRole("button", { name: "Aplicar", exact: true }).waitFor()
  await settle()
  assert.equal(metricRequests.length, 15, "back reuses cached period")
  await page.getByRole("link", { name: "Pacientes", exact: true }).click()
  await page.waitForURL("**/patients")
  await page.goBack()
  await page.getByRole("button", { name: "Aplicar", exact: true }).waitFor()
  await settle()
  assert.equal(metricRequests.length, 15, "cache survives navigation between views")
  await page.screenshot({ path: out + "/desktop.png", fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: out + "/mobile.png", fullPage: true })
  const triageSection = page
    .locator("section")
    .filter({
      has: page.getByRole("heading", { name: "Prioridad orientativa registrada", exact: true }),
    })
  await triageSection.getByRole("link", { name: "Bajo", exact: true }).click()
  await page.getByText("Categoría: Bajo", { exact: true }).waitFor()
  await page.getByRole("link", { name: "Volver a Métricas", exact: true }).click()
  await page.getByRole("link", { name: "Ver derivaciones", exact: true }).click()
  await page.getByText("18 consultas · 1 pacientes únicos.", { exact: false }).waitFor()
  await page
    .getByRole("link", { name: /Consulta 1 ·/ })
    .first()
    .click()
  await page.getByRole("link", { name: "Volver a registros de Métricas" }).click()
  await page.waitForURL("**/metrics/records?**")
  assert.match(page.url(), /metrics\/records/)
  const beforeClinicalReturn = metricRequests.length
  const revalidated = Promise.all(
    ["cohorte", "diagnosticos", "triage", "seguimientos", "derivaciones", "edad", "cobertura"].map(
      (block) =>
        page.waitForResponse((response) => {
          const url = new URL(response.url())
          return (
            url.pathname === "/api/metrics/clinical" &&
            url.searchParams.get("block") === block &&
            response.ok()
          )
        }),
    ),
  )
  await page.getByRole("link", { name: "Volver a Métricas", exact: true }).click()
  await revalidated
  assert.equal(
    metricRequests.length,
    beforeClinicalReturn + 7,
    "consultation detail invalidates clinical metrics",
  )

  await page.goto(base + `/consultations/${ids[0]}`)
  const combo = page.getByRole("combobox", {
    name: "Especialidad / destino (opcional)",
  })
  await combo.waitFor()
  assert.match(await combo.innerText(), /Guardia especial histórica/)
  await page.getByRole("button", { name: "Guardar seguimiento", exact: true }).click()
  await page.getByText("Seguimiento guardado.", { exact: true }).waitFor()
  assert.equal(
    (
      await admin
        .from("consultations")
        .select("interconsultation_specialty")
        .eq("id", ids[0])
        .single()
    ).data.interconsultation_specialty,
    "  Guardia especial histórica  ",
  )
  await combo.click()
  await page.getByRole("combobox", { name: "Buscar especialidad" }).fill("CARDIOLOGIA")
  assert.equal(await page.getByRole("option").count(), 2)
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  assert.match(await combo.innerText(), /Cardiología/)
  await combo.click()
  await page.getByRole("combobox", { name: "Buscar especialidad" }).fill("otra")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  assert.equal((await combo.innerText()).trim(), "OTRA")
  await page.getByRole("button", { name: "Guardar seguimiento", exact: true }).click()
  await page.getByText("Seguimiento guardado.", { exact: true }).waitFor()
  await page.reload()
  await combo.waitFor()
  assert.equal((await combo.innerText()).trim(), "OTRA")
  await combo.scrollIntoViewIfNeeded()
  await combo.click()
  await page.getByRole("combobox", { name: "Buscar especialidad" }).fill("Neumonologia")
  await page.screenshot({ path: out + "/selector-mobile.png", fullPage: false })
  await page.keyboard.press("Escape")
  const response = await page.request.patch(base + `/api/consultations/${ids[0]}/follow-up`, {
    data: {
      followUp: { required: false, date: null, notes: null },
      interconsultation: {
        decision: "accepted",
        specialty: "Especialidad inventada",
        notes: null,
      },
    },
  })
  assert.equal(response.status(), 400)
  let aggregate = await (
    await page.request.get(base + "/api/metrics/clinical?period=all&block=derivaciones")
  ).json()
  assert.equal(aggregate.rows.find((r) => r.label === "OTRA").count, 4)
  await combo.click()
  await page.getByRole("combobox", { name: "Buscar especialidad" }).fill("Sin especificar")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await page.getByRole("button", { name: "Guardar seguimiento", exact: true }).click()
  await page.getByText("Seguimiento guardado.", { exact: true }).waitFor()
  await page.reload()
  await combo.waitFor()
  assert.equal((await combo.innerText()).trim(), "Sin especificar")
  assert.equal(
    (
      await admin
        .from("consultations")
        .select("interconsultation_specialty")
        .eq("id", ids[0])
        .single()
    ).data.interconsultation_specialty,
    null,
  )
  await page.goto(base + "/metrics?period=all")
  await page.getByRole("link", { name: "Ver registros", exact: true }).waitFor()
  await page.getByRole("button", { name: "Presuntivos", exact: true }).click()
  await page
    .getByText("Base: 1 pacientes únicos con al menos un diagnóstico provisional.", { exact: true })
    .waitFor()
  const prefs = await page.request.put(base + "/api/metrics/population-preferences", {
    data: { enabled: [] },
  })
  assert.equal(prefs.status(), 200)
  await page.reload()
  await page.getByText("No seleccionaste bloques.", { exact: false }).waitFor()
  assert.equal(await page.getByRole("link", { name: "Ver registros", exact: true }).count(), 0)
  await page.locator("summary").filter({ hasText: "Personalizar" }).click()
  await page.getByRole("button", { name: "Adoptar selección recomendada" }).click()
  await page.getByRole("link", { name: "Ver registros", exact: true }).waitFor()
  // One block fails, others remain readable, then retry recovers.
  await page.route("**/api/metrics/clinical?**", async (route) => {
    if (new URL(route.request().url()).searchParams.get("block") === "triage")
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: "{}",
      })
    else await route.continue()
  })
  await page.reload()
  await page.getByRole("alert").filter({ hasText: "No se pudo consultar este bloque" }).waitFor()
  await page.getByRole("link", { name: "Ver seguimientos", exact: true }).waitFor()
  await page.screenshot({
    path: out + "/independent-error.png",
    fullPage: true,
  })
  await page.unroute("**/api/metrics/clinical?**")
  await page.getByRole("button", { name: "Reintentar", exact: true }).click()
  await page.getByRole("link", { name: "Ver consultas", exact: true }).waitFor()
  await page.goto(base + "/metrics?period=custom&start=2020-01-01&through=2020-01-31")
  await page.getByRole("link", { name: "Ver seguimientos", exact: true }).waitFor()
  await page.screenshot({ path: out + "/empty.png", fullPage: true })
  assert.equal(errors.length, 0, errors.join("\n"))
  fs.writeFileSync(
    out + "/browser-results.json",
    JSON.stringify(
      {
        result: "passed",
        cache: {
          initialRequests: 7,
          diagnosticChangeRequests: 1,
          returningStateRequests: 0,
          returningPeriodRequests: 0,
          dateSubmitRequests: 0,
          returningFromPatientsRequests: 0,
          clinicalDetailInvalidation: true,
        },
        desktop: true,
        mobile: true,
        overflow: false,
        selector: {
          accentInsensitive: true,
          keyboard: true,
          OTRA: true,
          null: true,
          historicalPreserved: true,
          serverRejection: true,
          saveReloadAggregate: true,
        },
        preferencesEmpty: true,
        independentErrorRetry: true,
        recordsReturnContext: true,
        pageErrors: errors,
      },
      null,
      2,
    ) + "\n",
  )
  console.log(
    "OK métricas desktop/móvil, selector, persistencia, validación, preferencias vacías, listados y reintento",
  )
} catch (e) {
  console.error(e)
  throw e
} finally {
  if (browser) await browser.close()
  sql(
    `begin; delete from public.audit_logs where actor_id='${doctor}'; delete from public.consultation_usage_events where doctor_id='${doctor}'; delete from public.clinical_population_preferences where doctor_id='${doctor}'; delete from public.clinical_results where doctor_id='${doctor}'; delete from public.consultations where doctor_id='${doctor}'; delete from public.patients where doctor_id='${doctor}'; delete from public.doctors where id='${doctor}'; commit;`,
  )
  await admin.auth.admin.deleteUser(doctor)
}
