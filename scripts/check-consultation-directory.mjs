// Fictitious data, exclusively local Supabase; no AI calls.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const { periodBounds, initialConsultationFilters } = load("lib/consultations/directory.ts")
assert.deepEqual(periodBounds({ period: "previous" }, "2026-01-10"), {
  from: "2025-12-01",
  to: "2025-12-31",
})
assert.deepEqual(periodBounds({ period: "week" }, "2026-03-03"), {
  from: "2026-02-25",
  to: "2026-03-03",
})
assert.equal(initialConsultationFilters({ status: "pending" }).period, "all")
assert.equal(initialConsultationFilters({ status: "pending", from: "2026-09-01" }).period, "custom")
const s = localTestSettings()
const base = process.env.CONSULTATIONS_BASE_URL || "http://127.0.0.1:3114"
assert.equal(new URL(base).hostname, "127.0.0.1")
const out = process.env.DIRECTORY_OUTPUT || "docs/ux/evidence/consultation-directory"
fs.mkdirSync(out, { recursive: true })
const results = []
function check(label) {
  results.push(label)
  console.log("OK:", label)
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(results, null, 2) + "\n")
}
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const users = []
const ok = (r) => {
  assert(!r.error, r.error?.message)
  return r.data
}
async function doctor() {
  const email = `consultations-${randomUUID()}@example.test`,
    password = randomBytes(24).toString("base64url")
  const { user } = ok(await admin.auth.admin.createUser({ email, password, email_confirm: true }))
  users.push(user.id)
  ok(
    await admin
      .from("doctors")
      .insert({ id: user.id, email, name: "Profesional ficticio", license_number: "QA-CONSULTAS" }),
  )
  return { id: user.id, email, password }
}
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
try {
  const a = await doctor(),
    b = await doctor()
  const patient = ok(
    await admin
      .from("patients")
      .insert({
        doctor_id: a.id,
        full_name: "Florencia Toledo",
        first_name: "Florencia",
        last_name: "Toledo",
        dni: "28.450.123",
      })
      .select("id")
      .single(),
  )
  const long = ok(
    await admin
      .from("patients")
      .insert({
        doctor_id: a.id,
        full_name:
          "María de los Ángeles Fernández de la Cruz Apellidoextremadamentelargosinespaciosparaprobar",
        dni: "31.208.456",
      })
      .select("id")
      .single(),
  )
  const states = ["draft", "summarized", "ai_generated", "validated", "transcribed"]
  const validation = {
    validationVersion: "clinical-validation.v1",
    validatedByDoctorAt: "2026-09-24T15:00:00Z",
    sourceAiMetadata: { promptVersion: "fixture", modelUsed: "fixture" },
    sections: [
      "resumenClinico",
      "datosClinicosEstructurados",
      "triage",
      "diagnosticosDiferenciales",
      "pautasAlarma",
      "preguntasFaltantes",
      "sugerenciasMedicas",
      "limitaciones",
      "disclaimer",
    ].map((sectionKey) => ({
      sectionKey,
      label: sectionKey,
      action: "edited",
      original: "Dato ficticio",
      final: "Contenido ficticio para verificación de PDF.",
    })),
  }
  const rows = ok(
    await admin
      .from("consultations")
      .insert(
        Array.from({ length: 25 }, (_, i) => ({
          doctor_id: a.id,
          patient_id: i === 0 ? null : i === 1 ? long.id : patient.id,
          status: states[i % 5],
          created_at: "2026-09-24T13:30:00Z",
          follow_up_required: i % 3 === 0,
          follow_up_date: i % 3 === 0 ? "2026-09-10" : null,
          ...(states[i % 5] === "validated"
            ? { doctor_validated_output: validation, validated_at: "2026-09-24T15:00:00Z" }
            : {}),
        })),
      )
      .select("id,status,patient_id"),
  )
  ok(
    await admin.from("consultations").insert([
      { doctor_id: a.id, status: "draft", created_at: "2026-09-01T02:59:59Z" },
      { doctor_id: a.id, status: "validated", created_at: "2026-10-01T02:59:59Z" },
      { doctor_id: a.id, status: "draft", created_at: "2026-10-01T03:00:00Z" },
      { doctor_id: b.id, status: "validated", created_at: "2026-09-24T13:30:00Z" },
    ]),
  )
  const ctx = await browser.newContext({
    viewport: { width: 1512, height: 1100 },
    locale: "es-AR",
    timezoneId: "America/Argentina/Tucuman",
  })
  const page = await ctx.newPage()
  await page.clock.setFixedTime(new Date("2026-09-24T16:00:00Z"))
  const browserErrors = []
  page.on("pageerror", (e) => browserErrors.push(e.message))
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(a.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(a.password)
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
  await page.waitForURL(base + "/")
  const api = async (patch = {}) => {
    const r = await page.request.post(base + "/api/consultations/directory", {
      data: {
        timeZone: "America/Argentina/Tucuman",
        from: "2026-09-01",
        to: "2026-09-30",
        ...patch,
      },
    })
    assert.equal(r.status(), 200)
    assert.match(r.headers()["cache-control"], /no-store/)
    return r.json()
  }
  const all = await api()
  assert.deepEqual(all.counts, { all: 26, validated: 6, pending: 20 })
  assert.equal(all.total, 26)
  assert.equal(all.rows.length, 10)
  const ids = []
  for (let p = 1; p <= 3; p++) ids.push(...(await api({ page: p })).rows.map((r) => r.id))
  assert.equal(new Set(ids).size, 26)
  const ascending = []
  for (let p = 1; p <= 3; p++)
    ascending.push(...(await api({ page: p, sort: "oldest" })).rows.map((r) => r.id))
  assert.deepEqual(ascending, ids.toReversed())
  check(
    "Período local inclusivo/exclusivo, conteos completos y 3 páginas con desempate estable en ambos órdenes",
  )
  assert.equal((await api({ query: "Toledo" })).counts.all, 23)
  assert.equal((await api({ query: "28.450.123" })).total, 23)
  assert.equal((await api({ status: "pending" })).total, 20)
  assert.deepEqual((await api({ status: "validated" })).counts, all.counts)
  assert.equal((await api({ status: "transcribed" })).total, 5)
  assert.equal((await api({ query: "%" })).total, 0)
  assert.equal((await api({ page: 99 })).page, 3)
  assert.equal((await api({ from: undefined, to: undefined })).total, 28)
  check(
    "Búsqueda antes de paginar, paciente repetido, anónimos, todos los pendientes y página corregida al reducir resultados",
  )
  const direct = createClient(s.API_URL, s.ANON_KEY, { auth: { persistSession: false } })
  ok(await direct.auth.signInWithPassword({ email: b.email, password: b.password }))
  assert.equal(ok(await direct.rpc("consultation_directory")).counts.all, 1)
  const foreign = await direct.from("consultations").select("id").eq("id", rows[0].id)
  assert.equal(foreign.data.length, 0)
  assert.equal(
    (
      await page.request.post(base + "/api/consultations/directory", {
        data: { timeZone: "Invalid/Zone" },
      })
    ).status(),
    400,
  )
  const unauth = await browser.newContext()
  assert.equal(
    (
      await unauth.request.post(base + "/api/consultations/directory", {
        data: { timeZone: "UTC" },
      })
    ).status(),
    401,
  )
  assert.equal(
    (await unauth.request.get(base + `/api/consultations/${rows[3].id}/final-report`)).status(),
    401,
  )
  const otherReport = ok(
    await admin.from("consultations").select("id").eq("doctor_id", b.id).single(),
  )
  assert.equal(
    (await page.request.get(base + `/api/consultations/${otherReport.id}/final-report`)).status(),
    404,
  )
  assert.equal(
    (await page.request.get(base + `/api/consultations/${rows[0].id}/final-report`)).status(),
    409,
  )
  await unauth.close()
  check("RLS entre médicos, sesión obligatoria y validación de filtros")
  // DST: March 8 in New York lasts 23 hours.
  ok(
    await admin
      .from("consultations")
      .insert(
        [
          "2026-03-08T04:59:59Z",
          "2026-03-08T05:00:00Z",
          "2026-03-09T03:59:59Z",
          "2026-03-09T04:00:00Z",
        ].map((created_at) => ({ doctor_id: a.id, status: "draft", created_at })),
      ),
  )
  assert.equal(
    (await api({ timeZone: "America/New_York", from: "2026-03-08", to: "2026-03-08" })).total,
    2,
  )
  check("Límites locales con cambio de horario estacional (día de 23 horas)")
  await page.goto(base + "/consultations")
  await page.getByText("Mostrando 1–10 de 26 consultas", { exact: true }).waitFor()
  await page.screenshot({ path: `${out}/desktop.png`, fullPage: true })
  let directoryRequests = 0
  page.on("request", (request) => {
    if (request.url().endsWith("/api/consultations/directory")) directoryRequests++
  })
  await page.evaluate(() => {
    window.dispatchEvent(new Event("focus"))
    window.dispatchEvent(new Event("pageshow"))
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await page.waitForTimeout(350)
  assert.equal(directoryRequests, 0)
  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Pacientes", exact: true })
    .click()
  await page.waitForURL(base + "/patients")
  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Consultas", exact: true })
    .click()
  await page.getByText("Mostrando 1–10 de 26 consultas", { exact: true }).waitFor()
  assert.equal(directoryRequests, 0)
  await page.route("**/api/consultations/directory", async (route) => {
    await new Promise((r) => setTimeout(r, 500))
    await route.continue()
  })
  await page.getByRole("button", { name: /Confirmadas/ }).click()
  await page.getByText("Actualizando…", { exact: true }).waitFor()
  assert.equal(await page.locator("tbody tr").count(), 10)
  assert.equal(await page.getByText("Cargando consultas…", { exact: true }).count(), 0)
  await page.getByText("Mostrando 1–6 de 6 consultas", { exact: true }).waitFor()
  await page.unroute("**/api/consultations/directory")
  const afterFilter = directoryRequests
  await page.getByRole("button", { name: /Consultas registradas/ }).click()
  await page.getByText("Mostrando 1–10 de 26 consultas", { exact: true }).waitFor()
  assert.equal(directoryRequests, afterFilter)
  check(
    "Sin re-fetch al recuperar foco/pestaña o volver de otra pantalla; filtros cacheados instantáneos y tabla estable al consultar un filtro nuevo",
  )

  await page.getByRole("button", { name: "Siguiente", exact: true }).click()
  await page.getByText("Mostrando 11–20 de 26 consultas", { exact: true }).waitFor()
  await page.evaluate(() => window.scrollTo(0, 250))
  const action = page.locator("tbody a").first(),
    href = await action.getAttribute("href")
  await action.scrollIntoViewIfNeeded()
  const scrollBefore = await page.evaluate(() => window.scrollY)
  await action.click()
  await page.waitForURL((url) => url.pathname === href.split("#")[0])
  await page.goBack()
  await page.getByText("Mostrando 11–20 de 26 consultas", { exact: true }).waitFor()
  await page.waitForTimeout(100)
  assert(Math.abs((await page.evaluate(() => window.scrollY)) - scrollBefore) < 5)
  check("Abrir consulta y volver conserva página, filtros y posición")
  await page.getByRole("button", { name: /Confirmadas/ }).click()
  await page.getByText("Mostrando 1–6 de 6 consultas", { exact: true }).waitFor()
  const pdf = page.getByRole("button", { name: "Descargar informe PDF" }).last()
  const downloadPromise = page.waitForEvent("download")
  await pdf.click()
  const download = await downloadPromise
  assert.equal(await download.failure(), null)
  const downloaded = await download.path()
  assert.equal(fs.readFileSync(downloaded).subarray(0, 5).toString(), "%PDF-")
  await page.route("**/final-report", (route) =>
    route.fulfill({ status: 200, contentType: "application/pdf", body: "not a PDF" }),
  )
  await pdf.click()
  await page.getByRole("alert").filter({ hasText: "no es un PDF válido" }).waitFor()
  await page.unroute("**/final-report")
  const retryDownload = page.waitForEvent("download")
  await pdf.click()
  await retryDownload
  check("PDF real, rechazo de contenido inválido y reintento por fila")
  await page.getByRole("button", { name: /Consultas registradas/ }).click()
  const search = page.getByRole("textbox", { name: "Buscar por nombre, apellido o DNI" })
  await search.fill("Toledo")
  await page.getByText("Mostrando 1–10 de 23 consultas", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Limpiar búsqueda" }).click()
  await page.getByText("Mostrando 1–10 de 26 consultas", { exact: true }).waitFor()
  await page.clock.setFixedTime(new Date("2026-09-24T17:00:00Z"))
  await page.route("**/api/consultations/directory", async (route) => {
    if (route.request().postDataJSON().query === "Toledo") {
      await new Promise((r) => setTimeout(r, 1000))
    }
    await route.continue().catch(() => {})
  })
  await search.fill("Toledo")
  await page.waitForTimeout(400)
  await search.fill("imposible")
  await page.getByText("No hay consultas para estos filtros", { exact: true }).waitFor()
  await page.waitForTimeout(1200)
  await page.getByText("No hay consultas para estos filtros", { exact: true }).waitFor()
  await page.unroute("**/api/consultations/directory")
  check("Debounce, limpiar búsqueda y protección contra respuestas fuera de orden")
  await page.clock.setFixedTime(new Date("2026-09-24T18:00:00Z"))
  await page.route("**/api/consultations/directory", (route) =>
    route.fulfill({ status: 503, json: { error: "Fallo simulado" } }),
  )
  await page.getByRole("button", { name: "Limpiar búsqueda" }).click()
  await page.getByRole("button", { name: "Reintentar", exact: true }).waitFor()
  assert.equal(await page.getByText("Mostrando 0–0 de 0 consultas", { exact: true }).count(), 0)
  await page.screenshot({ path: `${out}/error.png`, fullPage: true })
  await page.unroute("**/api/consultations/directory")
  await page.getByRole("button", { name: "Reintentar", exact: true }).click()
  await page.getByText("Mostrando 1–10 de 26 consultas", { exact: true }).waitFor()
  check("Error diferenciado de vacío, conteos no inventados y reintento")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: `${out}/mobile.png`, fullPage: true })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  // Search the long name to guarantee coverage independent of UUID sorting.
  await search.fill("Apellidoextremadamente")
  await page.getByText("Mostrando 1–1 de 1 consultas", { exact: true }).waitFor()
  await page.screenshot({ path: `${out}/mobile-long-name.png`, fullPage: true })
  const beforeLocalFilter = directoryRequests
  await page.getByRole("button", { name: /Confirmadas/ }).click()
  await page.getByText("No hay consultas para estos filtros", { exact: true }).waitFor()
  await page.getByRole("button", { name: /Consultas registradas/ }).click()
  await page.getByText("Mostrando 1–1 de 1 consultas", { exact: true }).waitFor()
  assert.equal(directoryRequests, beforeLocalFilter)
  check("Tarjeta con cero resultados y conjunto completo filtrados localmente, sin requests")

  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page
    .locator("tbody a")
    .first()
    .evaluate((el) => el.scrollIntoView({ block: "center" }))
  await page.screenshot({ path: `${out}/mobile-detail.png` })
  const mobileAction = await page.locator("tbody a").first().boundingBox()
  assert(mobileAction.y + mobileAction.height < 764)
  await page.goto(base + "/consultations?status=pending")
  await page.getByText("Mostrando 1–10 de 26 consultas", { exact: true }).waitFor()
  assert.equal(await page.getByLabel("Período", { exact: true }).inputValue(), "all")
  await page.goto(base + "/consultations?status=draft&from=2026-09-01&to=2026-09-30")
  await page.getByText("Mostrando 1–5 de 5 consultas", { exact: true }).waitFor()
  check(
    "Desktop/móvil sin desborde, nombre largo, filtros explícitos y entrada pendientes de cualquier fecha",
  )
  await page.goto(base + "/consultations")
  await page.getByText("Mostrando 1–10 de 26 consultas", { exact: true }).waitFor()
  for (const [period, total] of [
    ["today", 25],
    ["week", 25],
    ["previous", 1],
    ["all", 32],
  ]) {
    await page.getByLabel("Período", { exact: true }).selectOption(period)
    await page
      .getByText(`Mostrando 1–${Math.min(total, 10)} de ${total} consultas`, { exact: true })
      .waitFor()
  }
  await page.getByLabel("Período", { exact: true }).selectOption("custom")
  await page.getByLabel("Desde", { exact: true }).fill("2026-09-24")
  await page.getByLabel("Hasta", { exact: true }).fill("2026-09-24")
  await page.getByText("Mostrando 1–10 de 25 consultas", { exact: true }).waitFor()
  await page.getByLabel("Orden", { exact: true }).selectOption("oldest")
  await page.getByText("Mostrando 1–10 de 25 consultas", { exact: true }).waitFor()
  check("Todos los períodos, fechas manuales y orden en controles reales")
  await page.clock.setFixedTime(new Date("2026-09-24T19:00:00Z"))
  // The DB constraint disallows required follow-up without date; exercise the defensive rendering using a response fixture.
  await page.route("**/api/consultations/directory", async (route) => {
    const response = await route.fetch(),
      data = await response.json()
    data.rows[0].follow_up_required = true
    data.rows[0].follow_up_date = null
    await route.fulfill({ response, json: data })
  })
  await page.getByLabel("Orden", { exact: true }).selectOption("latest")
  await page.getByText("Sin fecha", { exact: false }).waitFor()
  await page.unroute("**/api/consultations/directory")
  check("Seguimiento histórico conservado y fallback Sin fecha (respuesta simulada)")
  await page.goto(base + "/consultations?status=summarized")
  await page.getByText("Mostrando 1–5 de 5 consultas", { exact: true }).waitFor()
  const generateLink = page.locator(`#consultation-${rows[1].id}`)
  assert.equal(await generateLink.getAttribute("href"), `/consultations/${rows[1].id}#resultado`)
  let generations = 0
  page.on("request", (r) => {
    if (r.url().endsWith("/api/clinical-analysis") && r.method() === "POST") generations++
  })
  await generateLink.click()
  await page.waitForURL((url) => url.pathname === `/consultations/${rows[1].id}`)
  ok(await admin.from("consultations").update({ status: "ai_generated" }).eq("id", rows[1].id))
  ok(
    await admin.from("consultations").insert({
      doctor_id: a.id,
      status: "validated",
      created_at: "2026-09-24T15:00:00Z",
      doctor_validated_output: validation,
      validated_at: "2026-09-24T15:00:00Z",
    }),
  )
  await page.goBack()
  await page.getByText("Mostrando 1–4 de 4 consultas", { exact: true }).waitFor()
  assert.match(await page.getByRole("button", { name: /Confirmadas/ }).innerText(), /7/)
  assert.equal(generations, 0)
  check("Estado y conteos actualizados al volver; enlace de análisis sin generación automática")
  assert.deepEqual(browserErrors, [])
  check("Sin errores JavaScript en navegador")
} catch (error) {
  const page = browser.contexts()[0]?.pages()[0]
  if (page) {
    await page.screenshot({path:"/tmp/consultation-directory-failure.png",fullPage:true}).catch(()=>{})
    console.log((await page.locator("body").innerText().catch(()=>"")).slice(0,3000))
  }
  throw error
} finally {
  await browser.close()
  for (const id of users) {
    await admin.from("consultations").delete().eq("doctor_id", id)
    await admin.from("patients").delete().eq("doctor_id", id)
    await admin.auth.admin.deleteUser(id)
  }
}
