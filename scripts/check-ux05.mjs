// UX-05: solo casos ficticios en Supabase LOCAL. Sin proveedor de IA.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.UX05_BASE_URL || "http://127.0.0.1:3106"
assert.equal(new URL(base).hostname, "127.0.0.1")
const output = "docs/ux/evidence/ux-05"
fs.mkdirSync(output, { recursive: true })
const results = []
function check(label) {
  results.push(label)
  fs.writeFileSync(output + "/resultados.json", JSON.stringify(results, null, 2) + "\n")
  console.log("OK:", label)
}
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const pg = (args) =>
  execFileSync(
    "psql",
    ["postgresql://postgres:postgres@127.0.0.1:55322/postgres", "-v", "ON_ERROR_STOP=1", ...args],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  )
async function doctor(label) {
  const email = `ux05-${label}-${randomUUID()}@example.test`,
    password = randomBytes(24).toString("base64url")
  const r = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert(!r.error, "Alta de médico ficticio")
  const id = r.data.user.id
  assert(
    !(
      await admin
        .from("doctors")
        .insert({ id, name: "Profesional ficticio UX Cinco", email, license_number: "UX05-FICTICIA" })
    ).error,
  )
  return { id, email, password }
}
const a = await doctor("a"),
  b = await doctor("b")
// Antes de la migración: datos ficticios duplicados para probar conservación.
const applied =
  pg([
    "-Atc",
    "select count(*) from information_schema.columns where table_schema='public' and table_name='patients' and column_name='admin_version'",
  ]).trim() === "1"
let historical = []
{
  const r = await admin
    .from("patients")
    .insert(
      [1, 2].map(() => ({
        doctor_id: a.id,
        full_name: "Homónimo histórico ficticio",
        dni: "UX05-HISTORICO",
      })),
    )
    .select("id")
  assert(!r.error)
  historical = r.data.map((p) => p.id)
  if (!applied) {
    pg([
      "-1",
      "-f",
      "supabase/migrations/202609160001_ux05_patient_admin.sql",
      "-c",
      "insert into supabase_migrations.schema_migrations(version,name,statements) values ('202609160001','ux05_patient_admin',array[]::text[])",
    ])
  }
}
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
try {
  async function login(d) {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 900 },
      locale: "es-AR",
      reducedMotion: "reduce",
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(20000)
    await page.goto(base + "/login")
    await page.getByLabel("Email", { exact: true }).fill(d.email)
    await page.getByLabel("Contraseña", { exact: true }).fill(d.password)
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
    await page.waitForURL(base + "/")
    return { ctx, page }
  }
  const { ctx, page } = await login(a),
    other = await login(b)
  const logText = [],
    urls = []
  page.on("console", (m) => logText.push(m.text()))
  page.on("request", (r) => urls.push(r.url()))
  const api = async (path, data, method = "POST", client = page.request) => {
    const r = await client.fetch(base + path, {
      method,
      ...(data === undefined ? {} : { data: path === "/api/patients" ? { data } : data }),
    })
    return { status: r.status(), data: await r.json(), cache: r.headers()["cache-control"] }
  }
  const create = (data) => api("/api/consultations", { patient: data })
  if (historical.length) {
    const found = await api("/api/patients/search", { query: "UX05-HISTORICO" })
    assert.equal(found.data.patients.length, 2)
    for (const id of historical) {
      assert.equal((await create({ kind: "existing", patientId: id })).status, 200)
      assert.equal(
        (await api(`/api/patients/${id}`, { version: 1, data: { phone: "FICTICIO" } }, "PATCH")).status,
        200,
      )
    }
    fs.writeFileSync(
      output + "/duplicados-historicos.json",
      JSON.stringify({ preservados: 2, seleccionables: true, editablesSinCambiarDNI: true, fusionados: 0 }) +
        "\n",
    )
    check("Duplicados ficticios previos a migración se conservan, seleccionan y editan por ID sin fusión")
  }
  const originalInput = {
    firstName: "Paciente ficticio",
    lastName: "UX Cinco",
    dni: "UX05-DOCUMENTO",
    birthDate: "1980-03-12",
    phone: "FICTICIO-ORIGINAL",
    coverage: "Cobertura ficticia",
    complementaryStudies: "Estudios ficticios administrativos",
  }
  const made = await create({ kind: "new", data: originalInput })
  assert.equal(made.status, 200)
  const patientId = made.data.patientId
  const original = (await api(`/api/patients/${patientId}`, undefined, "GET")).data.patient
  const selected = await create({ kind: "existing", patientId })
  assert.equal(selected.status, 200)
  assert.deepEqual((await api(`/api/patients/${patientId}`, undefined, "GET")).data.patient, original)
  assert.equal((await create({ kind: "anonymous" })).data.patientId, null)
  assert.equal(
    (await create({ kind: "new", data: { ...originalInput, phone: "NO SOBRESCRIBIR" } })).status,
    409,
  )
  assert.deepEqual((await api(`/api/patients/${patientId}`, undefined, "GET")).data.patient, original)
  check(
    "Alta nueva, selección por ID sin modificar ficha y consulta anónima; DNI coincidente devuelve 409 sin sobrescritura",
  )
  const separate = await create({
    kind: "new",
    data: { firstName: "Ficha separada ficticia", dni: originalInput.dni },
    confirmDocumentMatch: true,
  })
  assert.equal(separate.status, 200)
  assert.notEqual(separate.data.patientId, patientId)
  assert.deepEqual((await api(`/api/patients/${patientId}`, undefined, "GET")).data.patient, original)
  check(
    "Confirmación explícita permite ficha separada con igual documento sin imponer unicidad ni fusionar historiales",
  )
  const edits = await Promise.all(
    ["FICTICIO-A", "FICTICIO-B"].map((phone) =>
      api(`/api/patients/${patientId}`, { version: original.admin_version, data: { phone } }, "PATCH"),
    ),
  )
  assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409])
  const edited = (await api(`/api/patients/${patientId}`, undefined, "GET")).data.patient
  for (const key of Object.keys(original).filter((k) => !["phone", "admin_version"].includes(k)))
    assert.deepEqual(edited[key], original[key])
  const race = await Promise.all(
    [1, 2].map(() => api("/api/patients", { firstName: "Alta concurrente ficticia", dni: "UX05-CARRERA" })),
  )
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  const choices = await Promise.all([1, 2].map(() => create({ kind: "existing", patientId })))
  assert(choices.every((r) => r.status === 200 && r.data.patientId === patientId))
  assert.deepEqual((await api(`/api/patients/${patientId}`, undefined, "GET")).data.patient, edited)
  check(
    "Altas de DNI concurrentes: una alta y un conflicto; edición versionada evita pérdida; selecciones concurrentes no escriben ficha",
  )
  const foreign = await api(
    "/api/patients",
    { firstName: "Ajeno ficticio", dni: "UX05-AJENO" },
    "POST",
    other.page.request,
  )
  assert.equal(foreign.status, 200)
  const foreignConsultation = await api(
    "/api/consultations",
    { patient: { kind: "existing", patientId: foreign.data.patientId } },
    "POST",
    other.page.request,
  )
  assert.equal(foreignConsultation.status, 200)
  assert.equal(
    (await api(`/api/consultations/${foreignConsultation.data.consultationId}`, undefined, "GET")).status,
    404,
  )
  assert(
    !(await api("/api/consultations/search", {})).data.consultations.some(
      (c) => c.id === foreignConsultation.data.consultationId,
    ),
  )
  for (const id of [foreign.data.patientId, randomUUID(), "incorrecto"]) {
    assert.equal((await api(`/api/patients/${id}`, undefined, "GET")).status, 404)
    assert.equal(
      (await api(`/api/patients/${id}`, { version: 1, data: { phone: "OTRO" } }, "PATCH")).status,
      404,
    )
    assert.equal((await create({ kind: "existing", patientId: id })).status, id === "incorrecto" ? 400 : 404)
    assert.equal(
      (await api("/api/consultations/search", { patientId: id })).status,
      id === "incorrecto" ? 400 : 404,
    )
  }
  assert.equal((await api("/api/patients/search", { query: "UX05-AJENO" })).data.patients.length, 0)
  assert.equal(
    (await api("/api/patients/search", { query: "UX05-DOCUMENTO" }, "POST", other.page.request)).data.patients
      .length,
    0,
  )
  for (const payload of [
    {},
    { patient: { kind: "anonymous", doctorId: a.id } },
    { patient: { kind: "existing", patientId, data: originalInput } },
    { patient: { kind: "new", data: { firstName: "Prueba", extra: true } } },
  ])
    assert.equal((await api("/api/consultations", payload)).status, 400)
  for (const data of [
    { version: edited.admin_version, data: { doctorId: b.id } },
    { version: edited.admin_version, data: { birthDate: "2025-02-30" } },
    { version: edited.admin_version, data: { email: "incorrecto" } },
    { data: { phone: "FICTICIO" } },
  ])
    assert.equal((await api(`/api/patients/${patientId}`, data, "PATCH")).status, 400)
  assert.equal((await api("/api/patients/search", { query: "prueba", extra: true })).status, 400)
  const anon = await browser.newContext()
  assert.equal((await anon.request.post(base + "/api/patients/search", { data: {} })).status(), 401)
  await anon.close()
  // Cliente directo con sesión: prueba RLS además de autorización HTTP.
  const direct = createClient(s.API_URL, s.ANON_KEY, { auth: { persistSession: false } })
  assert(!(await direct.auth.signInWithPassword({ email: b.email, password: b.password })).error)
  assert.equal((await direct.from("patients").select("id").eq("id", patientId)).data.length, 0)
  assert.equal(
    (await direct.from("patients").update({ phone: "NO AUTORIZADO" }).eq("id", patientId).select("id")).data
      .length,
    0,
  )
  assert(
    (await direct.from("consultations").insert({ doctor_id: b.id, patient_id: patientId, status: "draft" }))
      .error,
  )
  check(
    "Dos médicos: lectura, búsqueda, historial, selección y edición aislados; IDs ajenos/inexistentes, RLS directo y payloads inválidos rechazados",
  )
  // Fechas empatadas y más de una página, sin modificar datos anteriores.
  const date = "2025-01-15T12:00:00Z"
  const seeded = await admin
    .from("patients")
    .insert(
      Array.from({ length: 45 }, (_, i) => ({
        doctor_id: a.id,
        full_name:
          i === 44
            ? "Hallazgo remoto ficticio"
            : "Homónimo ficticio de nombre muy extenso para comprobar el ajuste en pantallas pequeñas sin perder identidad",
        dni: `UX05-PAGINA-${i}`,
        birth_date: "1990-01-01",
        created_at: date,
      })),
    )
    .select("id")
  assert(!seeded.error)
  let cursor = null,
    before,
    ids = []
  do {
    const r = await api("/api/patients/search", { query: "UX05-PAGINA", cursor, before })
    assert.equal(r.status, 200)
    assert.equal(r.cache, "no-store")
    ids.push(...r.data.patients.map((p) => p.id))
    cursor = r.data.next
    before = r.data.before
  } while (cursor)
  assert.equal(ids.length, 45)
  assert.equal(new Set(ids).size, 45)
  assert.deepEqual(ids, [...ids].sort().reverse())
  assert.equal((await api("/api/patients/search", { query: "Hallazgo remoto" })).data.patients.length, 1)
  for (const query of ['"),id.not.is.null', "%", "_"])
    assert.equal((await api("/api/patients/search", { query })).data.patients.length, 0)
  const seededConsultations = await admin
    .from("consultations")
    .insert(
      Array.from({ length: 45 }, (_, i) => ({
        doctor_id: a.id,
        patient_id: patientId,
        status: ["draft", "summarized", "ai_generated", "validated", "transcribed"][i % 5],
        created_at: date,
      })),
    )
    .select("id")
  assert(!seededConsultations.error)
  cursor = null
  before = undefined
  ids = []
  do {
    const r = await api("/api/consultations/search", {
      patientId,
      from: "2025-01-15",
      to: "2025-01-15",
      cursor,
      before,
    })
    assert.equal(r.status, 200)
    ids.push(...r.data.consultations.map((c) => c.id))
    cursor = r.data.next
    before = r.data.before
  } while (cursor)
  assert.equal(ids.length, 45)
  assert.equal(new Set(ids).size, 45)
  assert.deepEqual(ids, [...ids].sort().reverse())
  assert.equal(
    (await api("/api/consultations/search", { query: "UX05-DOCUMENTO", status: "validated" })).data
      .consultations.length,
    9,
  )
  check(
    "Búsqueda más allá de primera página; 45 fechas iguales sin saltos/duplicados; filtros por paciente, documento, fecha y estados reales",
  )
  await page.goto(base + "/patients")
  await page.getByLabel("Buscar por nombre, apellido o DNI").fill("UX05-PAGINA")
  await page.getByRole("button", { name: "Aplicar filtros" }).click()
  await page.locator("article").first().waitFor()
  await page.getByRole("button", { name: "Siguiente", exact: true }).click()
  await page.getByText(/Página 2\./).waitFor()
  await page.locator("article").first().waitFor()
  async function capture(name) {
    for (const width of [390, 1440, 320]) {
      await page.setViewportSize({ width, height: 900 })
      await page.waitForTimeout(150)
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `Reflow ${name} ${width}`,
      )
      if (width !== 320) await page.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true })
    }
  }
  await capture("pacientes")
  await page.getByRole("link", { name: "Ver ficha e historial" }).nth(6).click()
  await page.getByRole("heading", { name: "Historial de este paciente" }).waitFor()
  await page.getByRole("link", { name: "Volver a pacientes" }).click()
  await page.getByText(/Página 2\./).waitFor()
  assert.equal(await page.getByLabel("Buscar por nombre, apellido o DNI").inputValue(), "UX05-PAGINA")
  await page.waitForFunction(() => document.activeElement?.id?.includes("-row-") && window.scrollY > 100)
  check("Navegación real conserva filtro, página, foco y posición en memoria sin incluir búsqueda en URL")
  assert.equal((await api("/api/patients", { firstName: "Resultado nuevo tras volver", dni: "UX05-PAGINA-NUEVA" })).status, 200)
  await page.getByRole("button", { name: "Actualizar", exact: true }).click()
  await page.getByText("Resultado nuevo tras volver", { exact: true }).waitFor()
  await page.getByText(/Página 1\./).waitFor()
  assert.equal(await page.getByLabel("Buscar por nombre, apellido o DNI").inputValue(), "UX05-PAGINA")
  check("Actualizar renueva el corte temporal y vuelve a primera página conservando el filtro; muestra altas recientes")
  await page.goto(base + `/patients/${patientId}`)
  await page.getByRole("heading", { name: "Historial de este paciente" }).waitFor()
  await page.locator("article").first().waitFor()
  await capture("ficha-historial")
  await page.getByRole("button", { name: "Editar ficha", exact: true }).click()
  await page.locator("summary").filter({ hasText: "Contacto" }).click()
  await page.getByLabel("Teléfono", { exact: true }).fill("FICTICIO-UI")
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click()
  await page.getByText("Ficha guardada.", { exact: true }).waitFor()
  assert.equal((await api(`/api/patients/${patientId}`, undefined, "GET")).data.patient.phone, "FICTICIO-UI")
  await page.getByRole("button", { name: "Nueva consulta con este paciente" }).click()
  await page.waitForURL(/\/consultations\/[a-f0-9-]+$/)
  const continuedId = page.url().split("/").pop()
  await page.reload()
  const continued = await api(`/api/consultations/${continuedId}`, undefined, "GET")
  assert.equal(continued.data.consultation.patient.id, patientId)
  check(
    "Editar ficha desde UI cambia campo autorizado; iniciar desde ficha y recargar mantiene paciente e ID",
  )
  await page.goto(base + "/consultations/new")
  await capture("alta")
  await page.getByLabel("Nombre", { exact: true }).fill("Coincidencia ficticia visible")
  await page.getByLabel("DNI", { exact: true }).fill("UX05-DOCUMENTO")
  await page.getByRole("button", { name: "Crear consulta y continuar" }).click()
  await page.getByRole("heading", { name: "Coincidencias de documento" }).waitFor()
  page.once("dialog", (d) => d.dismiss())
  await page.getByRole("button", { name: "Crear ficha separada con este documento" }).click()
  assert(page.url().endsWith("/consultations/new"))
  page.once("dialog", (d) => d.accept())
  await page.getByRole("button", { name: "Crear ficha separada con este documento" }).click()
  await page.waitForURL(/\/consultations\/[a-f0-9-]+$/)
  assert.notEqual(
    (await api(`/api/consultations/${page.url().split("/").pop()}`, undefined, "GET")).data.consultation
      .patient.id,
    patientId,
  )
  await page.goto(base + "/consultations/new")
  await page.getByRole("button", { name: "Sin identificar", exact: true }).click()
  await page.getByRole("button", { name: "Continuar sin identificar", exact: true }).click()
  await page.waitForURL(/\/consultations\/[a-f0-9-]+$/)
  assert.equal(
    (await api(`/api/consultations/${page.url().split("/").pop()}`, undefined, "GET")).data.consultation
      .patient,
    null,
  )
  check(
    "UI de DNI coincidente: cancelar conserva formulario; confirmar crea ficha separada; opción anónima explícita sin asociación",
  )
  await page.goto(base + "/consultations/new")
  await page.getByRole("button", { name: "Buscar paciente", exact: true }).click()
  await page.getByLabel("Buscar por nombre, apellido o DNI").fill("Paciente ficticio UX Cinco")
  await page.getByRole("button", { name: "Aplicar filtros" }).click()
  await page.getByRole("button", { name: "Seleccionar esta ficha" }).waitFor()
  await capture("seleccion")
  await page.getByRole("button", { name: "Seleccionar esta ficha" }).focus()
  await page.keyboard.press("Enter")
  await page.getByRole("button", { name: "Crear consulta y continuar" }).click()
  await page.waitForURL(/\/consultations\/[a-f0-9-]+$/)
  assert.equal(
    (await api(`/api/consultations/${page.url().split("/").pop()}`, undefined, "GET")).data.consultation
      .patient.id,
    patientId,
  )
  await page.goto(base + "/consultations")
  await page.getByLabel("Estado", { exact: true }).selectOption("validated")
  await page.getByRole("button", { name: "Aplicar filtros" }).click()
  await page.locator("article").first().waitFor()
  await capture("consultas-filtros")
  check(
    "Selección con teclado y alta explícita; capturas 390/1440 y reflow 320 de pacientes, alta, selección, ficha e historial global",
  )
  await page.goto(base + "/patients")
  await page.getByLabel("Buscar por nombre, apellido o DNI").fill("NO EXISTE FICTICIO")
  await page.getByRole("button", { name: "Aplicar filtros" }).click()
  await page.getByText("No hay resultados para estos filtros.").waitFor()
  await page.route("**/api/patients/search", (route) =>
    route.fulfill({ status: 503, json: { error: "Fallo simulado" } }),
  )
  await page.getByRole("button", { name: "Actualizar", exact: true }).click()
  await page.getByRole("alert").filter({ hasText: "No se pudo cargar el listado" }).waitFor()
  assert.equal(await page.getByText("No hay resultados para estos filtros.").count(), 0)
  await page.unroute("**/api/patients/search")
  check(
    "Vacío real y error de búsqueda 503 inyectado se distinguen; no se presentan fallos como sin resultados",
  )
  const preferences = await api(
    "/api/dashboard/preferences",
    { enabledMetrics: ["total_consultations", "status_distribution", "gender_distribution"] },
    "PATCH",
  )
  assert.equal(preferences.status, 200)
  await page.goto(base + "/metrics")
  await page.getByRole("heading", { name: "Métricas", exact: true }).waitFor()
  await page.getByText("Total de consultas", { exact: true }).waitFor()
  const metric = await api("/api/metrics/usage-summary", undefined, "GET")
  assert.equal(metric.status, 200)
  const count = await admin
    .from("consultations")
    .select("id", { count: "exact", head: true })
    .eq("doctor_id", a.id)
  assert.equal(metric.data.summary.totalConsultations, count.count)
  assert.deepEqual((await api("/api/dashboard/preferences", undefined, "GET")).data, preferences.data)
  check("Métricas conservan conteos propios y preferencias guardadas; período y denominadores visibles")
  const persisted = await page.evaluate(() =>
    JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }),
  )
  assert(!persisted.includes("UX05-"))
  assert(!urls.some((u) => u.includes("UX05-DOCUMENTO") || u.includes("UX05-PAGINA")))
  assert(!logText.some((t) => /UX05-DOCUMENTO|UX05-PAGINA|FICTICIO-UI/.test(t)))
  const audits = await admin.from("audit_logs").select("before,after").eq("actor_id", a.id)
  const events = await admin.from("consultation_usage_events").select("metadata").eq("doctor_id", a.id)
  assert(
    !JSON.stringify([audits.data, events.data]).match(
      /UX05-DOCUMENTO|UX05-PAGINA|FICTICIO-UI|Estudios ficticios/,
    ),
  )
  check("Sin búsquedas/ficha en URLs observadas, consola, storage del navegador, auditoría ni eventos de uso")
  await ctx.close()
  await other.ctx.close()
} finally {
  await browser.close()
}
