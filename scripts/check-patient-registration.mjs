// Solo Supabase local; datos ficticios. No imprime identificadores ni datos personales.
import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
const s = JSON.parse(fs.readFileSync("/tmp/patient-registration-supabase.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = "http://127.0.0.1:3113"
const out = "docs/ux/evidence/patient-registration"
fs.mkdirSync(out, { recursive: true })
const results = []
const check = (label) => {
  results.push(label)
  console.log("OK:", label)
}
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const doctors = []
async function doctor() {
  const email = `registration-${randomUUID()}@example.test`,
    password = randomBytes(24).toString("hex")
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  assert.ifError(error)
  const id = data.user.id
  doctors.push(id)
  assert.ifError(
    (
      await admin
        .from("doctors")
        .insert({ id, email, name: "Profesional ficticio", license_number: "TEST" })
    ).error,
  )
  return { id, email, password }
}
const unknown = {
  firstName: "李 Ana-María",
  lastName: "O’Connor",
  documentUnknown: true,
  birthDateUnknown: true,
  noContact: true,
  coverageStatus: "unknown",
}
let browser
try {
  const a = await doctor(),
    b = await doctor()
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    locale: "es-AR",
    timezoneId: "America/Argentina/Buenos_Aires",
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  const errors = []
  page.on("pageerror", (e) => errors.push(e.message))
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(a.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(a.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL(base + "/inicio")
  const api = async (data, attemptId = randomUUID(), confirmedMatchIds = []) => {
    const r = await page.request.post(base + "/api/patients", {
      data: { data, attemptId, confirmedMatchIds },
    })
    return { status: r.status(), ...(await r.json()) }
  }
  let r = await api(unknown)
  assert.equal(r.status, 200)
  const first = r.patientId
  const persisted = await admin.from("patients").select("*").eq("id", first).single()
  assert.ifError(persisted.error)
  assert.equal(persisted.data.dni, null)
  assert.equal(persisted.data.birth_date, null)
  assert.equal(persisted.data.no_contact, true)
  for (const bad of [
    { ...unknown, firstName: " " },
    { ...unknown, lastName: "" },
    { ...unknown, birthDateUnknown: false, birthDate: "2999-01-01" },
    { ...unknown, birthDateUnknown: false, birthDate: "2025-02-30" },
    {
      ...unknown,
      noContact: false,
      email: "no-es-email",
      phone: "+14155552671",
      phoneCountry: "US",
    },
    { ...unknown, nationalities: ["XX"] },
    { ...unknown, country: "", address: "Ficticia" },
    { ...unknown, coverageStatus: "" },
    { ...unknown, coverageStatus: "with_coverage" },
    { ...unknown, documentUnknown: false, dni: "12", documentCountry: "AR" },
  ])
    assert.equal((await api(bad)).status, 400)
  check(
    "API: excepciones explícitas persistidas; nombres Unicode; fecha futura/irreal, email incluso con teléfono válido, países, domicilio, cobertura y documento rechazados",
  )
  const data = {
    ...unknown,
    firstName: "Prueba pasaporte",
    documentUnknown: false,
    documentType: "passport",
    documentCountry: "US",
    dni: "AB-001.239",
    nationalities: ["AR", "US"],
    noContact: false,
    phoneCountry: "US",
    phone: "+1 (415) 555-2671",
    contactOwner: "responsible",
    responsibleName: "Responsable ficticio",
    responsibleRelationship: "Madre",
    country: "AR",
    locality: "Tucumán",
    address: "Calle ficticia",
    apartment: "2 B",
    postalCode: "T4000ABC",
    coverageStatus: "with_coverage",
    coverageNameUnknown: true,
  }
  const attempt = randomUUID()
  r = await api(data, attempt)
  assert.equal(r.status, 200)
  const passportId = r.patientId
  assert.equal((await api(data, attempt)).patientId, passportId)
  let conflict = await api(data)
  assert.equal(conflict.status, 409)
  assert.equal(conflict.matches[0].id, passportId)
  r = await api(data, randomUUID(), [passportId])
  assert.equal(r.status, 200)
  conflict = await api(data, randomUUID(), [passportId])
  assert.equal(conflict.status, 409)
  const [c1, c2] = await Promise.all([
    api({ ...data, dni: "AB7777" }),
    api({ ...data, dni: "AB7777" }),
  ])
  assert.deepEqual([c1.status, c2.status].sort(), [200, 409])
  const same = randomUUID()
  const [i1, i2] = await Promise.all([
    api({ ...unknown, firstName: "Intento concurrente" }, same),
    api({ ...unknown, firstName: "Intento concurrente" }, same),
  ])
  assert.equal(i1.patientId, i2.patientId)
  const row = (await admin.from("patients").select("*").eq("id", passportId).single()).data
  assert.equal(row.dni, "AB001239")
  assert.equal(row.phone, "+14155552671")
  assert.deepEqual(row.nationalities, ["AR", "US"])
  assert.equal(row.apartment, "2 B")
  assert.equal(row.coverage, null)
  assert.equal(row.responsible_name, data.responsibleName)
  check(
    "Persistencia: pasaporte normalizado, nacionalidades múltiples, responsable, teléfono E.164, piso y cobertura desconocida; concurrencia y reintento idempotente",
  )
  const otherId = randomUUID()
  assert.ifError(
    (
      await admin
        .from("patients")
        .insert({ id: otherId, doctor_id: b.id, full_name: "Ajeno ficticio", dni: "98765432" })
    ).error,
  )
  const matches = await page.request.post(base + "/api/patients/matches", {
    data: { documentType: "dni", documentCountry: "AR", dni: "98765432" },
  })
  assert.deepEqual((await matches.json()).matches, [])
  const legacyId = randomUUID()
  assert.ifError(
    (
      await admin
        .from("patients")
        .insert({ id: legacyId, doctor_id: a.id, full_name: "Histórico ficticio" })
    ).error,
  )
  const edit = await page.request.patch(base + `/api/patients/${legacyId}`, {
    data: { version: 1, data: { email: "historico@example.test" } },
  })
  assert.equal(edit.status(), 200)
  const anonymous = await browser.newContext()
  assert.equal(
    (
      await anonymous.request.post(base + "/api/patients", {
        data: { data: unknown, attemptId: randomUUID() },
      })
    ).status(),
    401,
  )
  await anonymous.close()
  check("Sesión y aislamiento de coincidencias; edición puntual de una ficha histórica incompleta")
  await page.goto(base + "/patients")
  await page
    .getByLabel("Buscar por nombre, apellido o documento")
    .fill("Filtro ficticio sin resultados")
  await page.getByText("No hay coincidencias para estos filtros.").waitFor()
  await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "Nuevo paciente" })
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  await dialog.getByText("Ingresá el nombre", { exact: true }).waitFor()
  assert.equal(
    await page.locator("#new-firstName").evaluate((e) => e === document.activeElement),
    true,
  )
  await dialog.getByLabel("Nombre", { exact: false }).first().fill("Florencia ficticia")
  await page.keyboard.press("Escape")
  await page.getByRole("alertdialog").waitFor()
  await page.getByRole("button", { name: "Seguir editando", exact: true }).click()
  assert.equal(await page.locator("#new-firstName").inputValue(), "Florencia ficticia")
  await dialog.waitFor({ state: "visible" })
  await page.mouse.click(5, 5)
  await dialog.waitFor({ state: "visible" })
  await page.locator("#new-lastName").fill("Toledo ficticio")
  await page.locator("#new-dni").fill("28450123")
  const pick = async (id, text) => {
    await page.locator("#new-" + id).click()
    await page.locator("#new-" + id).fill(text)
    await page
      .getByRole("option", {
        name: text === "argentina" ? "Argentina" : "Estados Unidos",
        exact: true,
      })
      .click()
  }
  await pick("documentCountry", "argentina")
  await page.locator("#new-birthDate").fill("12/03/1983")
  await page.locator("#new-gender").selectOption("female")
  await pick("nationalities", "argentina")
  await pick("nationalities", "Estados Unidos")
  await page.getByRole("button", { name: "Continuar", exact: true }).waitFor({ state: "visible" })
  await page.waitForFunction(
    () => !document.querySelector('[role="dialog"] footer button:last-child').disabled,
  )
  const capture = async (name, width = 1440, height = 1000) => {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(120)
    await page
      .getByRole("heading", { level: 2 })
      .filter({ hasText: /Identificá al paciente|Contacto y domicilio|Cobertura y confirmación/ })
      .evaluate((e) => e.parentElement.scrollTo(0, 0))
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.screenshot({ path: `${out}/${name}-${width}.png` })
  }
  await capture("identificacion")
  await capture("identificacion", 390, 844)
  await capture("identificacion-zoom", 720, 500)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.locator("#new-phoneCountry").selectOption("AR")
  await page.locator("#new-phone").fill("11 5555-0142")
  await page.locator("#new-email").fill("florencia@example.test")
  await pick("country", "argentina")
  await page.locator("#new-locality").fill("San Miguel de Tucumán")
  await page.locator("#new-address").fill("Av. Ficticia 123")
  await page.locator("#new-apartment").fill("2 B")
  await page.locator("#new-postalCode").fill("T4000ABC")
  await capture("contacto")
  await capture("contacto", 390, 844)
  await capture("contacto-teclado", 390, 460)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await dialog.getByRole("button", { name: "Atrás", exact: true }).click()
  assert.equal(await page.locator("#new-firstName").inputValue(), "Florencia ficticia")
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  assert.equal(await page.locator("#new-email").inputValue(), "florencia@example.test")
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  await dialog.getByLabel("Con cobertura", { exact: true }).check()
  await page.locator("#new-coverage").fill("OSDE ficticio")
  await capture("cobertura")
  await capture("cobertura", 390, 844)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await dialog.getByRole("button", { name: "Editar Identificación", exact: true }).click()
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  // POST se completa y se pierde su respuesta. El siguiente click reenvía el mismo intento.
  let sentAttempt
  let calls = 0
  await page.route("**/api/patients", async (route) => {
    calls++
    const body = route.request().postDataJSON()
    if (!sentAttempt) {
      sentAttempt = body.attemptId
      await route.fetch()
      await route.abort("failed")
    } else {
      assert.equal(body.attemptId, sentAttempt)
      await route.continue()
    }
  })
  await dialog.getByRole("button", { name: "Guardar paciente", exact: true }).click()
  await dialog.getByRole("button", { name: "Reintentar guardado", exact: true }).waitFor()
  assert(await dialog.getByText("OSDE ficticio", { exact: false }).isVisible())
  await dialog.getByRole("button", { name: "Reintentar guardado", exact: true }).click()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(calls, 2)
  await page.unroute("**/api/patients")
  const created = (
    await admin
      .from("patients")
      .select("*")
      .eq("doctor_id", a.id)
      .eq("first_name", "Florencia ficticia")
  ).data
  assert.equal(created.length, 1)
  assert.equal(created[0].nationalities.length, 2)
  await page
    .getByRole("heading", { name: "Florencia ficticia Toledo ficticio", exact: true })
    .waitFor()
  assert.equal(
    await page.getByLabel("Buscar por nombre, apellido o documento").inputValue(),
    "Filtro ficticio sin resultados",
  )
  await page.getByText("No hay coincidencias para estos filtros.").waitFor()
  await page.getByLabel("Buscar por nombre, apellido o documento").fill("")
  await page.reload()
  await page.getByRole("button", { name: "Ver ficha", exact: true }).first().waitFor()
  check(
    "UI: errores y foco inicial, cierre con descarte cancelado, fondo conserva datos, Atrás/Continuar, Editar resumen, tres pasos desktop/móvil/zoom y teclado reducido; respuesta perdida sin duplicación y recarga",
  )
  // Entrada directa, retorno de foco y excepción recuperable.
  await page.goto(base + "/patients/new")
  await dialog.waitFor()
  await page.locator("#new-firstName").fill("Nombre único")
  await page.locator("#new-lastName").fill("Apellido temporal")
  await dialog.getByLabel("Sin apellido", { exact: true }).check()
  await dialog.getByLabel("Sin apellido", { exact: true }).uncheck()
  assert.equal(await page.locator("#new-lastName").inputValue(), "Apellido temporal")
  for (let n = 0; n < 20; n++) {
    await page.keyboard.press("Tab")
    assert(await page.evaluate(() => !!document.activeElement.closest('[role="dialog"]')))
  }
  await dialog.getByRole("button", { name: "Cancelar", exact: true }).click()
  await page.getByRole("button", { name: "Descartar y cerrar", exact: true }).click()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(new URL(page.url()).pathname, "/patients")
  assert.equal(
    await page.locator("#new-patient").evaluate((e) => e === document.activeElement),
    true,
  )
  check("Ruta directa abre modal; excepción recupera texto; foco contenido y retorno al disparador")
  // Una ficha existente termina el alta sin crear otra.
  await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click()
  await page.locator("#new-dni").fill("28450123")
  await pick("documentCountry", "argentina")
  await dialog.getByRole("button", { name: "Usar esta ficha", exact: true }).click()
  await dialog.waitFor({ state: "hidden" })
  assert.equal(
    (await admin.from("patients").select("id").eq("doctor_id", a.id).eq("dni", "28450123")).data
      .length,
    1,
  )
  check("Coincidencia dentro de Identificación permite usar ficha existente sin crear paciente")
  // Conflicto aparecido después de revisar Identificación y fallo recuperable.
  await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click()
  await page.locator("#new-firstName").fill("Separada ficticia")
  await dialog.getByLabel("Sin apellido", { exact: true }).check()
  await page.locator("#new-dni").fill("38450123")
  await pick("documentCountry", "argentina")
  await dialog.getByLabel("Fecha no informada", { exact: true }).check()
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  await dialog.getByLabel("Sin contacto disponible", { exact: true }).check()
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  await dialog.getByLabel("No informada", { exact: true }).check()
  const racing = await api({
    ...unknown,
    documentUnknown: false,
    documentCountry: "AR",
    dni: "38450123",
  })
  assert.equal(racing.status, 200)
  await dialog.getByRole("button", { name: "Guardar paciente", exact: true }).click()
  await dialog.getByRole("heading", { name: "Identificá al paciente", exact: true }).waitFor()
  assert.equal(await page.locator("#new-firstName").inputValue(), "Separada ficticia")
  await dialog.getByRole("button", { name: "Crear ficha separada", exact: true }).click()
  await page.getByRole("button", { name: "Confirmar ficha separada", exact: true }).click()
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  assert(await dialog.getByLabel("Sin contacto disponible", { exact: true }).isChecked())
  await dialog.getByRole("button", { name: "Continuar", exact: true }).click()
  let fail = true
  await page.route("**/api/patients", async (route) => {
    if (fail) {
      fail = false
      await route.fulfill({ status: 400, json: { error: "Fallo recuperable ficticio" } })
    } else await route.continue()
  })
  await dialog.getByRole("button", { name: "Guardar paciente", exact: true }).click()
  await dialog.getByText("Fallo recuperable ficticio").waitFor()
  await dialog.getByRole("button", { name: "Guardar paciente", exact: true }).dblclick()
  await dialog.waitFor({ state: "hidden" })
  await page.unroute("**/api/patients")
  const separateRows = (
    await admin
      .from("patients")
      .select("id,last_name,no_last_name")
      .eq("doctor_id", a.id)
      .eq("dni", "38450123")
  ).data
  assert.equal(separateRows.length, 2)
  assert(separateRows.some((p) => p.no_last_name && p.last_name === null))
  check(
    "Filtro conservado con ficha fuera de resultados; coincidencia concurrente vuelve al paso 1; ficha separada explícita; nombre único, contacto/nacimiento desconocidos, fallo recuperable y doble clic",
  )
  await page.goto(base + "/consultations/new")
  await page.getByRole("button", { name: "Nuevo paciente", exact: true }).click()
  await dialog.waitFor()
  await page.locator("#new-dni").fill("28450123")
  await pick("documentCountry", "argentina")
  await dialog.getByRole("button", { name: "Usar esta ficha", exact: true }).click()
  await page.getByRole("button", { name: "Crear consulta y continuar", exact: true }).waitFor()
  check("Callback devuelve el ID al flujo de selección de nueva consulta")
  assert.deepEqual(errors, [])
  fs.writeFileSync(out + "/resultados.json", JSON.stringify(results, null, 2) + "\n")
} finally {
  if (browser) await browser.close()
  for (const id of doctors) {
    execFileSync(
      "psql",
      [
        "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        `select set_config('request.jwt.claim.sub','${id}',false); delete from patient_registration_attempts where doctor_id='${id}'; delete from patients where doctor_id='${id}'; delete from audit_logs where actor_id='${id}'; delete from doctors where id='${id}';`,
      ],
      { stdio: "pipe" },
    )
    assert.ifError((await admin.auth.admin.deleteUser(id)).error)
  }
}
