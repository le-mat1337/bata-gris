// Integración solo LOCAL: fixtures sintéticos, sesión + RLS en todas las lecturas probadas.
import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
const s = JSON.parse(fs.readFileSync("/tmp/patients-supabase.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = "http://127.0.0.1:3112"
const output = "docs/ux/evidence/patients"
fs.mkdirSync(output, { recursive: true })
const results = []
const check = (label) => {
  results.push(label)
  console.log("OK:", label)
}
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
const doctors = []
let browser
async function doctor() {
  const email = `directory-${randomUUID()}@example.test`,
    password = randomBytes(24).toString("base64url")
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  assert.ifError(error)
  doctors.push(data.user.id)
  assert.ifError(
    (
      await admin.from("doctors").insert({
        id: data.user.id,
        name: "Profesional ficticio",
        email,
        license_number: "PRUEBA",
      })
    ).error,
  )
  const client = createClient(s.API_URL, s.ANON_KEY, {
    auth: { persistSession: false },
  })
  assert.ifError(
    (await client.auth.signInWithPassword({ email, password })).error,
  )
  return { id: data.user.id, email, password, client }
}
try {
  const a = await doctor(),
    b = await doctor()
  const patients = Array.from({ length: 24 }, (_, i) => ({
    id: randomUUID(),
    doctor_id: a.id,
    full_name:
      i === 0
        ? "Florencia Toledo"
        : i === 1
          ? "Juan Pérez"
          : i === 2
            ? "María Alejandra Fernández de los Ríos"
            : i === 3
              ? "Juan Pérez"
              : i === 4
                ? "Lucía Fernández"
                : i === 5
                  ? "Tomás Ramírez"
                  : i === 23
                    ? null
                    : `Paciente ficticio ${String(i).padStart(2, "0")}`,
    dni: i === 3 || i === 23 ? null : `FICTICIO-${i}`,
    birth_date:
      i === 3
        ? null
        : i === 5
          ? "2026-09-15"
          : i === 4
            ? "2026-01-20"
            : "1983-03-12",
    age: i === 3 ? 39 : null,
    coverage_status:
      i === 3 ? null : i === 4 ? "without_coverage" : "with_coverage",
    coverage:
      i === 3 || i === 4
        ? null
        : i === 2
          ? "Cobertura ficticia de nombre extraordinariamente largo"
          : "OSDE",
    phone: i === 0 ? "+54 11 5555-0142" : null,
    email: i === 0 ? "ficticia@example.test" : null,
    created_at: `2026-09-${String(10 + (i % 3)).padStart(2, "0")}T10:00:00Z`,
  }))
  assert.ifError((await admin.from("patients").insert(patients)).error)
  const foreign = {
    id: randomUUID(),
    doctor_id: b.id,
    full_name: "Ficha ajena ficticia",
  }
  assert.ifError((await admin.from("patients").insert(foreign)).error)
  const consultations = []
  for (let i = 0; i < 20; i++)
    consultations.push({
      id: randomUUID(),
      doctor_id: a.id,
      patient_id: patients[i].id,
      status: [
        "ai_generated",
        "draft",
        "validated",
        "transcribed",
        "summarized",
      ][i % 5],
      created_at: `2026-09-${String(23 - Math.floor(i / 4)).padStart(2, "0")}T10:00:00Z`,
      follow_up_required: i < 3,
      follow_up_date: i < 3 ? "2026-09-24" : null,
    })
  // Última validada pero pendientes antiguos; múltiples seguimientos no se fusionan.
  consultations.push({
    id: randomUUID(),
    doctor_id: a.id,
    patient_id: patients[0].id,
    status: "validated",
    created_at: "2026-09-24T10:00:00Z",
    follow_up_required: true,
    follow_up_date: "2026-09-28",
  })
  consultations.push({
    id: randomUUID(),
    doctor_id: a.id,
    patient_id: patients[0].id,
    status: "draft",
    created_at: "2026-09-13T10:00:00Z",
    follow_up_required: true,
    follow_up_date: "2026-09-23",
  })
  for (let i = 0; i < 6; i++)
    consultations.push({
      id: randomUUID(),
      doctor_id: a.id,
      patient_id: patients[0].id,
      status: "validated",
      created_at: "2026-09-12T10:00:00Z",
      follow_up_required: true,
      follow_up_date: `2026-10-0${i + 1}`,
    })
  assert.ifError(
    (await admin.from("consultations").insert(consultations)).error,
  )
  const pending = ["draft", "summarized", "ai_generated", "transcribed"]
  const params = {
    p_query: "",
    p_filter: "all",
    p_sort: "latest",
    p_day: "2026-09-24",
    p_before: "2026-09-24T23:59:59Z",
    p_pending: pending,
    p_cursor: null,
  }
  async function rpc(client, extra = {}) {
    const r = await client.rpc("patient_directory", { ...params, ...extra })
    assert.ifError(r.error)
    return r.data
  }
  let data = await rpc(a.client)
  assert.equal(data.total, 24)
  assert.equal(data.filtered, 24)
  assert.equal(data.patients.length, 11)
  assert.equal(data.patients[0].id, patients[0].id)
  assert.equal(data.patients[0].latest.status, "validated")
  assert.equal(data.patients[0].pending_count, 2)
  assert(!JSON.stringify(data).includes("phone"))
  assert(!JSON.stringify(data).includes("clinical_summary"))
  check(
    "SQL real: total único, payload mínimo, última validada con dos pendientes antiguos",
  )
  for (const sort of ["latest", "name", "recent"]) {
    let cursor = null,
      all = []
    do {
      const r = await rpc(a.client, { p_sort: sort, p_cursor: cursor })
      const rows = r.patients.slice(0, 10)
      all.push(...rows)
      const last = rows.at(-1)
      cursor =
        r.patients.length > 10
          ? { id: last.id, date: last.sort_date, name: last.sort_name }
          : null
    } while (cursor)
    assert.equal(all.length, 24)
    assert.equal(new Set(all.map((p) => p.id)).size, 24)
    for (let i = 1; i < all.length; i++) {
      const left = all[i - 1],
        right = all[i]
      const l = sort === "name" ? left.sort_name : left.sort_date,
        r = sort === "name" ? right.sort_name : right.sort_date
      if (l === r) assert(left.id < right.id)
      else if (l === null) assert.equal(r, null)
      else if (r !== null) assert(sort === "name" ? l < r : l > r)
    }
    if (sort === "name") assert.equal(all.at(-1).full_name, null)
    if (sort === "latest") assert(all.slice(-4).every((p) => p.latest === null))
  }
  data = await rpc(a.client, { p_filter: "pending" })
  assert.equal(data.filtered, 16)
  data = await rpc(a.client, { p_filter: "followup" })
  assert.equal(data.filtered, 3)
  data = await rpc(a.client, { p_filter: "followup", p_day: "2026-09-25" })
  assert.equal(data.filtered, 1)
  data = await rpc(a.client, { p_query: "FICTICIO-19", p_sort: "name" })
  assert.equal(data.filtered, 1)
  assert.equal(data.patients[0].id, patients[19].id)
  data = await rpc(b.client)
  assert.equal(data.total, 1)
  assert.equal(data.patients[0].id, foreign.id)
  const anon = createClient(s.API_URL, s.ANON_KEY, {
    auth: { persistSession: false },
  })
  assert((await anon.rpc("patient_directory", params)).error)
  check(
    "SQL/RLS: tres órdenes globales, empates/cursores sin duplicados, sin consultas al final, filtros/fechas, búsqueda fuera de primera página, otro médico y anónimo",
  )
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  })
  const context = await browser.newContext({
    viewport: { width: 1600, height: 1050 },
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
    reducedMotion: "reduce",
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  const errors = []
  const urls = [],
    logs = []
  page.on("request", (r) => urls.push(r.url()))
  page.on("console", (m) => logs.push(m.text()))
  page.on("pageerror", (e) => errors.push(e.message))
  await page.clock.setFixedTime(new Date("2026-09-24T15:00:00Z"))
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(a.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(a.password)
  await page
    .getByRole("button", { name: "Ingresar", exact: true })
    .click()
  await page.waitForURL(base + "/inicio")
  await page.goto(base + "/patients")
  await page
    .getByText("Mostrando 1–10 de 24 pacientes", { exact: true })
    .waitFor()
  const api = async (path, payload) => {
    const r = await page.request.post(base + path, { data: payload })
    return { status: r.status(), data: await r.json() }
  }
  let response = await api(`/api/patients/${foreign.id}/quick`, {
    day: "2026-09-24",
  })
  assert.equal(response.status, 404)
  response = await api("/api/patients/directory", {
    day: "2026-09-24",
    timeZone: "UTC",
    doctorId: b.id,
  })
  assert.equal(response.status, 400)
  response = await api(`/api/patients/${patients[0].id}/quick`, {
    day: "2026-09-24",
  })
  assert.equal(response.status, 200)
  assert.equal(response.data.history.length, 2)
  assert.equal(response.data.followupTotal, 8)
  assert.equal(response.data.followup.length, 5)
  assert(response.data.next)
  response = await api(`/api/patients/${patients[0].id}/quick`, {
    day: "2026-09-24",
    cursor: response.data.next,
  })
  assert.equal(response.data.followup.length, 3)
  check(
    "API real: ficha ajena 404, doctorId rechazado, historial mínimo y seguimientos acotados con cursor",
  )
  async function capture(name, width) {
    await page.setViewportSize({ width, height: 1050 })
    await page.waitForTimeout(180)
    await page
      .getByText("Cargando ficha…", { exact: true })
      .waitFor({ state: "hidden" })
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Reflow ${name}/${width}`,
    )
    await page.screenshot({
      path: `${output}/${name}-${width}.png`,
      fullPage: !name.startsWith("abierto"),
    })
  }
  await capture("cerrado", 1600)
  await capture("cerrado", 1440)
  await page.setViewportSize({ width: 1600, height: 1050 })
  const open = page.locator(`#quick-${patients[0].id}`)
  await open.click()
  await page
    .getByRole("heading", { name: "Florencia Toledo", exact: true })
    .waitFor()
  assert.equal(await page.getByRole("dialog").count(), 0)
  await capture("abierto", 1600)
  await capture("abierto", 1440)
  await page.getByRole("button", { name: "Ver otros seguimientos (7)" }).click()
  await page.getByRole("button", { name: "Cargar más seguimientos" }).click()
  await page.getByText("7 oct 2026").count() // fin de lista comprobado por desaparición del cursor
  await page
    .getByRole("button", { name: "Cargar más seguimientos" })
    .waitFor({ state: "hidden" })
  await page.getByRole("button", { name: "Cerrar ficha rápida" }).focus()
  await page.keyboard.press("Escape")
  assert(await open.evaluate((el) => el === document.activeElement))
  check("Panel desktop no modal, expansión real, Escape y foco restaurado")
  const beforeCount = (
    await a.client
      .from("consultations")
      .select("id", { count: "exact", head: true })
  ).count
  for (const width of [768, 390, 320]) {
    await capture("cerrado", width)
    await open.click()
    await page.getByRole("dialog").waitFor()
    await page
      .getByRole("heading", { name: "Florencia Toledo", exact: true })
      .waitFor()
    await capture("abierto", width)
    for (let i = 0; i < 16; i++) {
      await page.keyboard.press("Tab")
      assert(
        await page.evaluate(
          () => !!document.activeElement.closest('[role="dialog"]'),
        ),
      )
    }
    await page.keyboard.press("Escape")
    assert(await open.evaluate((el) => el === document.activeElement))
  }
  assert.equal(
    (
      await a.client
        .from("consultations")
        .select("id", { count: "exact", head: true })
    ).count,
    beforeCount,
  )
  check(
    "768/390/320 sin overflow; diálogo, foco contenido, cierre sin escrituras",
  )
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page
    .getByLabel("Buscar por nombre, apellido o DNI")
    .fill("Paciente ficticio")
  await page
    .getByText("Mostrando 1–10 de 17 pacientes", { exact: true })
    .waitFor()
  await page.getByRole("button", { name: "Siguiente", exact: true }).click()
  await page
    .getByText("Mostrando 11–17 de 17 pacientes", { exact: true })
    .waitFor()
  const target = page
    .getByRole("button", { name: "Ver ficha", exact: true })
    .last()
  const targetId = await target.getAttribute("id")
  await target.scrollIntoViewIfNeeded()
  const scroll = await page.evaluate(() => scrollY)
  await target.click()
  await page.getByRole("link", { name: "Ver historial completo" }).click()
  await page
    .getByRole("heading", { name: "Historial de este paciente" })
    .waitFor()
  await page.getByRole("link", { name: "Volver a pacientes" }).click()
  await page
    .getByText("Mostrando 11–17 de 17 pacientes", { exact: true })
    .waitFor()
  assert.equal(
    await page.getByLabel("Buscar por nombre, apellido o DNI").inputValue(),
    "Paciente ficticio",
  )
  await page.waitForFunction(
    (id) => document.activeElement?.id === id,
    targetId,
  )
  assert(Math.abs((await page.evaluate(() => scrollY)) - scroll) < 5)
  await page.getByRole("button", { name: "Limpiar búsqueda" }).click()
  await page
    .getByText("Mostrando 1–10 de 24 pacientes", { exact: true })
    .waitFor()
  check(
    "Búsqueda → página 2 → ficha → historial → regreso conserva filtros, página, foco y scroll",
  )
  await open.click()
  await page.getByRole("link", { name: "Editar datos", exact: true }).click()
  await page.getByRole("button", { name: "Editar ficha", exact: true }).click()
  await page.locator("summary").filter({ hasText: "Contacto" }).click()
  await page.getByLabel("Teléfono", { exact: true }).fill("FICTICIO EDITADO")
  await page.getByRole("link", { name: "Volver a pacientes" }).click()
  await page.getByRole("alertdialog").waitFor()
  await page
    .getByRole("button", { name: /Seguir|Continuar editando|Quedarme/ })
    .click()
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click()
  await page.getByText("Ficha guardada.", { exact: true }).waitFor()
  await page.getByRole("link", { name: "Volver a pacientes" }).click()
  await open.waitFor()
  await open.click()
  await page.getByText("FICTICIO EDITADO", { exact: true }).waitFor()
  check(
    "Edición explícita existente, guarda de salida, dato actualizado al reabrir",
  )
  const historyLink = page.getByRole("link", { name: "Ver historial completo" })
  assert.equal(
    await historyLink.getAttribute("href"),
    `/patients/${patients[0].id}#historial`,
  )
  const validatedLink = page.getByRole("link", {
    name: /^Ver informe/,
  })
  assert.equal(
    await validatedLink.getAttribute("href"),
    `/consultations/${consultations[20].id}#resultado`,
  )
  assert.equal(
    await page
      .getByRole("link", { name: /^Revisar análisis/ })
      .getAttribute("href"),
    `/consultations/${consultations[0].id}#resultado`,
  )
  await page.getByRole("button", { name: "Cerrar ficha rápida" }).click()
  await page.goto(base + "/consultations/new")
  await page.getByRole("button", { name: /Buscar paciente/ }).click()
  await page.getByLabel("Buscar por nombre, apellido o DNI").fill("FICTICIO-0")
  await page.getByRole("button", { name: "Aplicar filtros" }).click()
  await page.getByRole("button", { name: "Seleccionar esta ficha" }).click()
  await page.getByRole("button", { name: /Crear consulta/ }).waitFor()
  assert.equal(
    (
      await a.client
        .from("consultations")
        .select("id", { count: "exact", head: true })
    ).count,
    beforeCount,
  )
  await page.goto(base + "/consultations")
  await page.getByLabel("Estado", { exact: true }).selectOption("pending")
  await page.getByRole("button", { name: "Aplicar filtros" }).click()
  await page.locator("article").first().waitFor()
  await page.goto(base + "/inicio")
  await page
    .getByRole("heading", { name: /^Por terminar/ })
    .waitFor()
  await page.goto(base + "/patients")
  await open.waitFor()
  await open.click()
  await page
    .getByRole("heading", { name: "Florencia Toledo", exact: true })
    .waitFor()
  check(
    "Regresiones: Inicio, selección compartida sin crear, listado de Consultas y destinos por estado",
  )
  const conflict = await page.request.patch(
    base + `/api/patients/${patients[0].id}`,
    { data: { version: 1, data: { phone: "No debe guardarse" } } },
  )
  assert.equal(conflict.status(), 409)
  assert.equal(
    (
      await a.client
        .from("patients")
        .select("phone")
        .eq("id", patients[0].id)
        .single()
    ).data.phone,
    "FICTICIO EDITADO",
  )
  await page.getByRole("button", { name: "Cerrar ficha rápida" }).click()
  await page.route(`**/api/patients/${patients[0].id}/quick`, async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      json: {
        ...(await response.json()),
        history: null,
        followup: null,
        followupTotal: null,
      },
    })
  })
  await open.click()
  await page
    .getByText("No se pudo cargar el historial.", { exact: true })
    .waitFor()
  assert.equal(
    await page.getByText("Sin consultas", { exact: true }).count(),
    0,
  )
  assert.equal(
    await page.getByText("Sin seguimientos previstos", { exact: true }).count(),
    0,
  )
  await capture("error-panel", 1440)
  await page.unroute(`**/api/patients/${patients[0].id}/quick`)
  await page
    .getByRole("button", { name: "Reintentar ficha", exact: true })
    .first()
    .click()
  await page.getByRole("link", { name: /^Ver informe/ }).waitFor()
  await page.getByRole("button", { name: "Cerrar ficha rápida" }).click()
  // Reflow equivalente a una ventana desktop de 1440 al 200% (720 CSS px).
  await capture("reflow-200", 720)
  await open.click()
  await page.getByRole("dialog").waitFor()
  await page.getByRole("button", { name: "Cerrar ficha rápida" }).click()
  await page.setViewportSize({ width: 1440, height: 1050 })
  // Búsqueda atrasada: el término viejo no reemplaza al nuevo.
  await page.route("**/api/patients/directory", async (route) => {
    if (route.request().postDataJSON().query === "Juan")
      await new Promise((r) => setTimeout(r, 900))
    await route.continue()
  })
  const search = page.getByLabel("Buscar por nombre, apellido o DNI")
  await search.fill("Juan")
  await page.waitForTimeout(350)
  await search.fill("Florencia")
  await page
    .getByText("Mostrando 1–1 de 1 pacientes", { exact: true })
    .waitFor()
  await page.waitForTimeout(1100)
  assert.equal(await page.locator("tbody tr").count(), 1)
  assert.match(await page.locator("tbody").innerText(), /Florencia/)
  assert(
    !(await page
      .locator("tbody")
      .innerText()
      .then((t) => t.includes("Juan"))),
  )
  await page.unroute("**/api/patients/directory")
  await page.getByRole("button", { name: "Limpiar búsqueda" }).click()
  await open.waitFor()
  await open.click()
  await page
    .getByRole("heading", { name: "Florencia Toledo", exact: true })
    .waitFor()
  check(
    "Conflicto de versión 409, errores de bloques sin falsos vacíos, reintento, búsqueda atrasada y reflow equivalente a 200%",
  )
  // Fallos y respuestas atrasadas inyectados sobre UI real, separados de integración SQL.
  await page.getByRole("button", { name: "Cerrar ficha rápida" }).click()
  await page.route(`**/api/patients/${patients[1].id}/quick`, async (route) => {
    await new Promise((r) => setTimeout(r, 800))
    await route.continue()
  })
  await page.locator(`#quick-${patients[1].id}`).click()
  await open.click()
  await page
    .getByRole("heading", { name: "Florencia Toledo", exact: true })
    .waitFor()
  await page.waitForTimeout(1000)
  assert.equal(
    await page.locator("aside h3").first().innerText(),
    "Florencia Toledo",
  )
  await page.getByRole("button", { name: "Cerrar ficha rápida" }).click()
  await page.unroute(`**/api/patients/${patients[1].id}/quick`)
  await page.route("**/api/patients/directory", (route) =>
    route.fulfill({ status: 500, json: { error: "Fallo ficticio" } }),
  )
  await page
    .getByRole("button", { name: "Con consultas pendientes", exact: true })
    .click()
  await page.getByRole("button", { name: "Reintentar", exact: true }).waitFor()
  await capture("error", 1440)
  assert.equal(await page.getByLabel("24 pacientes en total").count(), 0)
  await page.unroute("**/api/patients/directory")
  await page.getByRole("button", { name: "Reintentar", exact: true }).click()
  await page
    .getByText("Mostrando 1–10 de 16 pacientes", { exact: true })
    .waitFor()
  await page.getByRole("button", { name: "Todos", exact: true }).click()
  await page
    .getByLabel("Buscar por nombre, apellido o DNI")
    .fill("Sin coincidencia ficticia")
  await page.getByText("No hay coincidencias para estos filtros.").waitFor()
  await capture("sin-coincidencias", 390)
  await page.getByRole("button", { name: "Limpiar búsqueda" }).click()
  await open.waitFor()
  await open.click()
  await page.getByRole("dialog").waitFor()
  const start = page
    .getByRole("dialog")
    .getByRole("button", { name: "＋ Nueva consulta", exact: true })
  await start.dblclick()
  await page.waitForURL(/\/consultations\/[a-f0-9-]+$/)
  const newId = page.url().split("/").at(-1)
  const created = await a.client
    .from("consultations")
    .select("patient_id,status")
    .eq("id", newId)
    .single()
  assert.ifError(created.error)
  assert.equal(created.data.patient_id, patients[0].id)
  assert.equal(created.data.status, "draft")
  assert.equal(
    (
      await a.client
        .from("consultations")
        .select("id", { count: "exact", head: true })
    ).count,
    beforeCount + 1,
  )
  check(
    "Respuesta tardía descartada; error con reintento; vacío filtrado; doble clic crea una única consulta con paciente correcto",
  )
  await page.goto(base + "/patients")
  await open.waitFor()
  await open.click()
  await page.getByRole("dialog").waitFor()
  await page.route("**/api/consultations", (route) =>
    route.fulfill({
      status: 500,
      json: { error: "Respuesta incierta ficticia" },
    }),
  )
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "＋ Nueva consulta", exact: true })
    .click()
  await page
    .getByText(
      "No se pudo confirmar el alta. Revisá Consultas antes de repetir para evitar duplicados.",
      { exact: true },
    )
    .waitFor()
  await page.getByRole("button", { name: "Cerrar ficha rápida" }).click()
  assert.equal(
    await page
      .getByRole("button", { name: "＋ Nueva consulta", exact: true })
      .filter({ has: page.locator(":enabled") })
      .count(),
    0,
  )
  for (const control of await page
    .getByRole("button", { name: "＋ Nueva consulta", exact: true })
    .all())
    assert(await control.isDisabled())
  await page.unroute("**/api/consultations")
  check(
    "Respuesta de creación incierta bloquea reenvíos desde fila y ficha sin bloquear su cierre",
  )
  const persisted = await page.evaluate(() =>
    JSON.stringify({
      local: { ...localStorage },
      session: { ...sessionStorage },
    }),
  )
  assert(!/FICTICIO|Florencia|Juan|Paciente ficticio/.test(persisted))
  assert(
    !urls.some((u) => /FICTICIO|Florencia|Juan|Paciente%20ficticio/.test(u)),
  )
  assert(!logs.some((t) => /FICTICIO|Florencia|Juan|Paciente ficticio/.test(t)))
  const anonymous = await browser.newContext()
  assert.equal(
    (
      await anonymous.request.post(base + "/api/patients/directory", {
        data: { day: "2026-09-24", timeZone: "UTC" },
      })
    ).status(),
    401,
  )
  assert.equal(
    (
      await anonymous.request.post(
        base + `/api/patients/${patients[0].id}/quick`,
        { data: { day: "2026-09-24" } },
      )
    ).status(),
    401,
  )
  await anonymous.close()
  // Vacío real en el segundo médico (se elimina solo su fixture aislado).
  assert.ifError(
    (await admin.from("patients").delete().eq("id", foreign.id)).error,
  )
  const otherContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  })
  const other = await otherContext.newPage()
  await other.goto(base + "/login")
  await other.getByLabel("Email", { exact: true }).fill(b.email)
  await other.getByLabel("Contraseña", { exact: true }).fill(b.password)
  await other
    .getByRole("button", { name: "Ingresar", exact: true })
    .click()
  await other.waitForURL(base + "/inicio")
  await other.goto(base + "/patients")
  await other
    .getByText("Todavía no hay pacientes. Creá una ficha para comenzar.", {
      exact: true,
    })
    .waitFor()
  await other.screenshot({
    path: output + "/sin-pacientes-1440.png",
    fullPage: true,
  })
  await otherContext.close()
  check(
    "Sin PII en storage/URLs/consola observados; endpoints sin sesión 401; vacío real de pacientes",
  )
  assert.deepEqual(errors, [])
  fs.writeFileSync(
    output + "/resultados.json",
    JSON.stringify(results, null, 2) + "\n",
  )
} finally {
  if (browser) await browser.close()
  // Limpieza exclusivamente de los médicos ficticios creados por ESTA ejecución.
  for (const id of doctors) {
    assert.match(id, /^[a-f0-9-]{36}$/)
    execFileSync(
      "psql",
      [
        "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        `select set_config('request.jwt.claim.sub','${id}',false); delete from consultation_usage_events where doctor_id='${id}'; delete from audit_logs where actor_id='${id}'; delete from consultations where doctor_id='${id}'; delete from audit_logs where actor_id='${id}'; delete from patients where doctor_id='${id}'; delete from doctors where id='${id}';`,
      ],
      { stdio: "pipe" },
    )
    assert.ifError((await admin.auth.admin.deleteUser(id)).error)
  }
}
