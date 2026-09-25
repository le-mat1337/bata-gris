// Real authenticated local API; fictitious records only, removed in finally.
import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = localTestSettings(),
  base = process.env.CACHE_BASE_URL || "http://127.0.0.1:3114"
assert.equal(new URL(base).hostname, "127.0.0.1")
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const ok = (result) => {
  assert.ifError(result.error)
  return result.data
}
const output = "docs/ux/evidence/view-cache"
fs.mkdirSync(output, { recursive: true })
const results = []
const check = (label) => {
  results.push(label)
  console.log("OK:", label)
  fs.writeFileSync(output + "/results.json", JSON.stringify(results, null, 2) + "\n")
}
const email = `cache-${randomUUID()}@example.test`,
  password = randomBytes(24).toString("base64url")
const { user } = ok(await admin.auth.admin.createUser({ email, password, email_confirm: true }))
let browser
try {
  ok(
    await admin.from("doctors").insert({
      id: user.id,
      email,
      name: "Profesional ficticio caché",
      license_number: "QA-CACHE",
    }),
  )
  const patients = ok(
    await admin
      .from("patients")
      .insert(
        Array.from({ length: 12 }, (_, i) => ({
          doctor_id: user.id,
          full_name: `Paciente Cache ${String(i).padStart(2, "0")}`,
          dni: `CACHE-${i}`,
          created_at: "2026-09-23T12:00:00Z",
        })),
      )
      .select("id,full_name"),
  )
  ok(
    await admin
      .from("consultations")
      .insert(
        Array.from({ length: 9 }, (_, i) => ({
          doctor_id: user.id,
          patient_id: patients[i < 5 ? i % 2 : 2].id,
          status: i < 5 ? "draft" : "validated",
          created_at: "2026-09-24T12:00:00Z",
          ...(i >= 5
            ? {
                validated_at: "2026-09-24T13:00:00Z",
                follow_up_required: true,
                follow_up_date: "2026-09-24",
              }
            : {}),
        })),
      )
      .select("id"),
  )
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    timezoneId: "America/Argentina/Tucuman",
    locale: "es-AR",
  })
  const page = await context.newPage()
  await page.clock.setFixedTime(new Date("2026-09-24T16:00:00Z"))
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  const counts = { home: 0, directory: 0, search: 0, quick: 0 }
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname
    if (path === "/api/home") counts.home++
    if (path === "/api/patients/directory") counts.directory++
    if (path === "/api/patients/search") counts.search++
    if (path.endsWith("/quick")) counts.quick++
  })
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
  await page.waitForURL(base + "/")
  const nav = async (label) => {
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("link", { name: label, exact: true })
      .click()
    await page.waitForURL(base + (label === "Inicio" ? "/" : "/patients"))
    await page
      .getByRole("heading", { name: label === "Inicio" ? "Tu día" : "Pacientes", exact: true })
      .waitFor()
  }
  const focus = () =>
    page.evaluate(() => {
      window.dispatchEvent(new Event("focus"))
      document.dispatchEvent(new Event("visibilitychange"))
      window.dispatchEvent(new Event("pageshow"))
    })
  const pending = page.getByRole("region", { name: "Por terminar", exact: true })
  await pending.getByRole("link", { name: "Continuar consulta", exact: true }).first().waitFor()
  await page
    .getByText("No hay seguimientos previstos para próximos días", { exact: true })
    .waitFor()
  await page.getByRole("button", { name: "Cargar más de hoy", exact: true }).click()
  await page.waitForFunction(() => document.querySelectorAll('[id^="home-today-"]').length === 4)
  const homeReady = counts.home
  assert.equal(homeReady, 5)
  await focus()
  await page.waitForTimeout(200)
  assert.equal(counts.home, homeReady)
  await nav("Pacientes")
  await page.getByText("Mostrando 1–10 de 12 pacientes", { exact: true }).waitFor()
  const directoryReady = counts.directory
  await focus()
  await page.waitForTimeout(200)
  assert.equal(counts.directory, directoryReady)
  await nav("Inicio")
  await pending.getByRole("link", { name: "Continuar consulta", exact: true }).first().waitFor()
  assert.equal(await page.locator('[id^="home-today-"]').count(), 4)
  assert.equal(counts.home, homeReady)
  check(
    "Inicio conserva sus cuatro bloques y seguimientos expandidos: sin requests al recuperar foco o volver de Pacientes",
  )
  const search = page.getByRole("textbox", { name: "Buscar paciente por nombre o DNI" })
  await search.fill("Cache 00")
  await page
    .getByRole("region", { name: "Buscar pacientes" })
    .getByText("Paciente Cache 00", { exact: true })
    .waitFor()
  const searchReady = counts.search
  await search.fill("")
  await search.fill("Cache 00")
  await page.waitForTimeout(450)
  assert.equal(counts.search, searchReady)
  await nav("Pacientes")
  await page.getByText("Mostrando 1–10 de 12 pacientes", { exact: true }).waitFor()
  assert.equal(counts.directory, directoryReady)
  await nav("Inicio")
  await page
    .getByRole("region", { name: "Buscar pacientes" })
    .getByText("Paciente Cache 00", { exact: true })
    .waitFor()
  await page.waitForTimeout(400)
  assert.equal(counts.search, searchReady)
  check("Buscador de Inicio reutiliza resultados recientes y conserva la búsqueda al volver")
  await nav("Pacientes")
  await page.getByText("Mostrando 1–10 de 12 pacientes", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Siguiente", exact: true }).click()
  await page.getByText("Mostrando 11–12 de 12 pacientes", { exact: true }).waitFor()
  const pageTwo = counts.directory
  await nav("Inicio")
  await nav("Pacientes")
  await page.getByText("Mostrando 11–12 de 12 pacientes", { exact: true }).waitFor()
  assert.equal(counts.directory, pageTwo)
  await page.getByRole("button", { name: "Anterior", exact: true }).click()
  await page.getByText("Mostrando 1–10 de 12 pacientes", { exact: true }).waitFor()
  assert.equal(counts.directory, pageTwo)
  await page.route("**/api/patients/directory", async (route) => {
    await new Promise((r) => setTimeout(r, 500))
    await route.continue()
  })
  await page.getByRole("button", { name: "Con consultas pendientes", exact: true }).click()
  await page.getByText("Actualizando…", { exact: true }).waitFor()
  assert.equal(await page.locator("tbody tr").count(), 10)
  assert.equal(await page.getByText("Cargando listado…", { exact: true }).count(), 0)
  await page.getByText("Mostrando 1–2 de 2 pacientes", { exact: true }).waitFor()
  await page.unroute("**/api/patients/directory")
  const pendingReady = counts.directory
  await page.getByRole("button", { name: "Todos", exact: true }).click()
  await page.getByText("Mostrando 1–10 de 12 pacientes", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Con consultas pendientes", exact: true }).click()
  await page.getByText("Mostrando 1–2 de 2 pacientes", { exact: true }).waitFor()
  assert.equal(counts.directory, pendingReady)
  check(
    "Pacientes conserva páginas y filtros en caché; un filtro nuevo mantiene la tabla visible mientras consulta",
  )
  const quick = page.locator(`#quick-${patients[0].id}`)
  await quick.click()
  await page.getByRole("heading", { name: "Paciente Cache 00", exact: true }).waitFor()
  const quickReady = counts.quick
  await page.getByRole("button", { name: "Cerrar ficha rápida", exact: true }).click()
  await quick.click()
  await page.getByRole("heading", { name: "Paciente Cache 00", exact: true }).waitFor()
  assert.equal(counts.quick, quickReady)
  await page.getByRole("link", { name: "Editar datos", exact: true }).click()
  await page.waitForURL((url) => url.pathname === `/patients/${patients[0].id}`)
  ok(
    await admin
      .from("patients")
      .update({ full_name: "Paciente Cache Actualizado" })
      .eq("id", patients[0].id),
  )
  await nav("Pacientes")
  await page.locator("tbody").getByText("Paciente Cache Actualizado", { exact: true }).waitFor()
  assert(counts.directory > pendingReady)
  await page.locator(`#quick-${patients[0].id}`).click()
  await page.getByRole("heading", { name: "Paciente Cache Actualizado", exact: true }).waitFor()
  assert(counts.quick > quickReady)
  await nav("Inicio")
  await page
    .getByRole("region", { name: "Por terminar", exact: true })
    .getByText("Paciente Cache Actualizado", { exact: true })
    .first()
    .waitFor()
  assert(counts.home > homeReady)
  check(
    "Ficha rápida reutilizable; entrar a editar invalida Inicio, Pacientes y ficha rápida, mostrando los datos actualizados al regresar",
  )
  await search.fill("")
  await pending.getByRole("link", { name: "Continuar consulta", exact: true }).first().click()
  await page.waitForURL((url) => url.pathname.startsWith("/consultations/"))
  ok(
    await admin.from("consultations").insert({
      doctor_id: user.id,
      patient_id: patients[0].id,
      status: "draft",
      created_at: "2026-09-24T15:00:00Z",
    }),
  )
  await nav("Inicio")
  await pending.getByRole("heading", { name: "Por terminar 6", exact: true }).waitFor()
  check("Al volver de una consulta se actualizan los pendientes de Inicio")
  await page.waitForLoadState("networkidle")
  await page.clock.setFixedTime(new Date("2026-09-24T17:00:00Z"))
  await page.route("**/api/home", (route) =>
    route.request().postDataJSON().block === "recent"
      ? route.fulfill({ status: 503, json: { error: "Simulado" } })
      : route.continue(),
  )
  await nav("Pacientes")
  await nav("Inicio")
  await page
    .getByRole("region", { name: "Consultas recientes" })
    .getByRole("button", { name: "Reintentar", exact: true })
    .waitFor()
  assert((await pending.getByRole("link", { name: "Continuar consulta", exact: true }).count()) > 0)
  await page.unroute("**/api/home")
  const retriedHome = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/home") &&
      r.request().postDataJSON().block === "recent" &&
      r.status() === 200,
  )
  await page
    .getByRole("region", { name: "Consultas recientes" })
    .getByRole("button", { name: "Reintentar", exact: true })
    .click()
  await page
    .getByRole("region", { name: "Consultas recientes" })
    .getByRole("link", { name: "Ver informe", exact: true })
    .first()
    .waitFor()
  await retriedHome
  check(
    "Caché vencida se renueva al navegar; error y reintento de Inicio independientes por bloque",
  )
  await page.screenshot({ path: output + "/inicio.png", fullPage: true })
  await nav("Pacientes")
  await page.getByText("Mostrando 1–2 de 2 pacientes", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Todos", exact: true }).click()
  await page.getByText("Mostrando 1–10 de 12 pacientes", { exact: true }).waitFor()
  await page.screenshot({ path: output + "/pacientes.png", fullPage: true })
  await page.clock.setFixedTime(new Date("2026-09-24T18:00:00Z"))
  await page.route("**/api/patients/directory", (route) =>
    route.fulfill({ status: 503, json: { error: "Simulado" } }),
  )
  await page.getByRole("button", { name: "Con seguimiento previsto", exact: true }).click()
  await page.getByRole("button", { name: "Reintentar", exact: true }).waitFor()
  await page.unroute("**/api/patients/directory")
  await page.getByRole("button", { name: "Reintentar", exact: true }).click()
  await page.getByText("Mostrando 1–1 de 1 pacientes", { exact: true }).waitFor()
  check("Error de filtro en Pacientes conserva contexto y permite reintentar sin cachear el error")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: output + "/pacientes-mobile.png", fullPage: true })
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const beforeDayChange = counts.directory
  await page.clock.setFixedTime(new Date("2026-09-25T16:00:00Z"))
  await focus()
  await page.getByText("No hay coincidencias para estos filtros.", { exact: true }).waitFor()
  assert(counts.directory > beforeDayChange)
  check(
    "El cambio real de día invalida el filtro de seguimientos aunque recuperar foco por sí solo no recarga",
  )
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Consultas", exact: true })
    .click()
  await page.getByText("Mostrando 1–10 de 10 consultas", { exact: true }).waitFor()
  await nav("Pacientes")
  await page.getByRole("button", { name: "Todos", exact: true }).click()
  await page.getByText("Mostrando 1–10 de 12 pacientes", { exact: true }).waitFor()
  await page.route("**/api/consultations", async (route) => {
    const response = await route.fetch()
    assert.equal(response.status(), 200)
    await route.fulfill({ status: 503, json: { error: "Respuesta perdida simulada" } })
  })
  await page
    .locator("tbody tr")
    .filter({ has: page.locator(`#quick-${patients[0].id}`) })
    .getByRole("button", { name: /Nueva consulta/ })
    .click()
  await page
    .getByText(
      "No se pudo confirmar el alta. Revisá Consultas antes de repetir para evitar duplicados.",
      { exact: true },
    )
    .waitFor()
  await page.unroute("**/api/consultations")
  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Consultas", exact: true })
    .click()
  await page.getByText("Mostrando 1–10 de 11 consultas", { exact: true }).waitFor()
  await nav("Inicio")
  await pending.getByRole("heading", { name: "Por terminar 7", exact: true }).waitFor()
  check(
    "Crear consulta invalida la caché incluso si se pierde la respuesta: Consultas e Inicio muestran el alta sin duplicarla",
  )
  assert.deepEqual(errors, [])
  check("Sin errores JavaScript ni desborde móvil")
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0]
  if (page) {
    console.log((await page.locator("body").innerText()).slice(0, 3000))
    await page.screenshot({ path: "/tmp/view-cache-failure.png", fullPage: true })
  }
  throw error
} finally {
  await browser?.close()
  await admin.from("consultations").delete().eq("doctor_id", user.id)
  await admin.from("patients").delete().eq("doctor_id", user.id)
  await admin.auth.admin.deleteUser(user.id)
}
