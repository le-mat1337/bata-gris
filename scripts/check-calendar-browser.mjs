import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const base = "http://127.0.0.1:3125",
  hospital = randomUUID(),
  users = [],
  patients = []
const sqlcheck = (r) => {
  assert.ifError(r.error)
  return r.data
}
let browser
try {
  sqlcheck(
    await admin.from("hospitals").insert({ id: hospital, name: "Hospital navegador ficticio" }),
  )
  async function account(role, name = role === "doctor" ? "Dra. Ana Pérez" : "Lucía Recepción") {
    const email = `hospital-${randomUUID()}@example.test`,
      password = randomBytes(24).toString("hex")
    const user = sqlcheck(
      await admin.auth.admin.createUser({ email, password, email_confirm: true }),
    ).user
    users.push(user.id)
    sqlcheck(
      await admin.from("staff_profiles").insert({
        user_id: user.id,
        hospital_id: hospital,
        role,
        name,
        email,
      }),
    )
    if (role === "doctor")
      sqlcheck(
        await admin.from("doctors").insert({
          id: user.id,
          organization_id: hospital,
          name,
          email,
          license_number: "TEST",
        }),
      )
    const client = createClient(s.API_URL, s.ANON_KEY, { auth: { persistSession: false } })
    sqlcheck(await client.auth.signInWithPassword({ email, password }))
    return { id: user.id, email, password, client }
  }
  const doctor = await account("doctor"),
    secretary = await account("secretary")
  const registration = {
    first_name: "Paciente",
    last_name: "Agenda",
    full_name: "Paciente Agenda",
    document_unknown: true,
    birth_date_unknown: true,
    no_contact: true,
    coverage_status: "unknown",
  }
  const p = sqlcheck(
    await secretary.client.rpc("register_patient", {
      p_data: registration,
      p_attempt_id: randomUUID(),
    }),
  )
  assert(p.patientId)
  patients.push(p.patientId)
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Tucuman",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
  const future = new Date(`${day}T12:00:00Z`)
  future.setUTCDate(future.getUTCDate() + 2)
  const bookingDay = future.toISOString().slice(0, 10)
  const send = async (client, kind, data) => {
    const result = sqlcheck(
      await client.rpc("schedule_command", {
        p_request: { kind, data, operationId: randomUUID() },
      }),
    )
    assert.equal(result.status, 200, JSON.stringify(result))
    return result
  }
  await send(secretary.client, "rule", {
    id: randomUUID(),
    version: 0,
    doctorId: doctor.id,
    weekday: future.getUTCDay(),
    from: "09:00",
    until: "13:00",
    validFrom: day,
  })
  const colleague = await account("doctor", "Dr. Tomás López")
  await send(secretary.client, "rule", {
    id: randomUUID(),
    version: 0,
    doctorId: colleague.id,
    weekday: future.getUTCDay(),
    from: "09:00",
    until: "17:00",
    validFrom: day,
  })
  const other = sqlcheck(
    await secretary.client.rpc("register_patient", {
      p_data: { ...registration, first_name: "Otro", full_name: "Otro Agenda" },
      p_attempt_id: randomUUID(),
    }),
  )
  patients.push(other.patientId)
  const reservePatient = sqlcheck(
    await secretary.client.rpc("register_patient", {
      p_data: { ...registration, first_name: "Irene", full_name: "Irene Reserva" },
      p_attempt_id: randomUUID(),
    }),
  )
  patients.push(reservePatient.patientId)
  await send(secretary.client, "appointment", {
    id: randomUUID(),
    version: 0,
    doctorId: doctor.id,
    patientId: p.patientId,
    localStart: `${bookingDay}T09:00`,
    minutes: 30,
    room: "Consultorio 1",
  })
  await send(secretary.client, "appointment", {
    id: randomUUID(),
    version: 0,
    doctorId: colleague.id,
    patientId: other.patientId,
    localStart: `${bookingDay}T09:30`,
    minutes: 45,
    room: "Consultorio 2",
  })
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  })
  const errors = []
  async function login(person, zone = "Europe/Madrid", width = 1440) {
    const context = await browser.newContext({
      baseURL: base,
      viewport: { width, height: 1050 },
      locale: "es-AR",
      timezoneId: zone,
    })
    const page = await context.newPage()
    page.on("pageerror", (error) => errors.push(error.message))
    await page.goto(`${base}/login`)
    await page.getByLabel("Email", { exact: true }).fill(person.email)
    await page.getByLabel("Contraseña", { exact: true }).fill(person.password)
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
    await page.waitForURL((url) => url.pathname !== "/login")
    await page.goto(`${base}/schedule?day=${bookingDay}`)
    await page.locator(".rbc-event").first().waitFor()
    return page
  }
  console.log("Fixtures listos")
  const reception = await login(secretary)
  const med = await login(doctor, "America/Argentina/Tucuman")
  assert.equal(await reception.getByRole("link", { name: "Inicio", exact: true }).count(), 0)
  assert.equal(await med.getByRole("link", { name: "Inicio", exact: true }).count(), 1)
  assert.equal(await reception.locator(".schedule-resource").count(), 2)
  assert.equal(await med.locator(".schedule-resource").count(), 1)
  const keyboardEvent = reception.locator(".rbc-event").filter({ hasText: "Paciente Agenda" })
  await keyboardEvent.focus()
  await keyboardEvent.press("Enter")
  await reception
    .getByRole("dialog")
    .getByText("09:00–09:30 · Consultorio 1", { exact: true })
    .waitFor()
  await reception.keyboard.press("Escape")
  await reception.getByRole("dialog").waitFor({ state: "hidden" })
  await reception.screenshot({ path: "/tmp/calendar-day.png", fullPage: true })
  await reception.getByRole("button", { name: "Semana", exact: true }).click()
  await reception.getByLabel("Médico de la agenda").last().waitFor()
  await reception.getByText("Seleccioná un espacio libre para reservar", { exact: true }).waitFor()
  await reception.locator(".rbc-event").first().waitFor()
  await reception.screenshot({ path: "/tmp/calendar-week.png", fullPage: true })
  await reception.getByRole("button", { name: "Mes", exact: true }).click()
  await reception.locator(".rbc-month-view").waitFor()
  await reception.locator(".rbc-event").first().waitFor()
  await reception.screenshot({ path: "/tmp/calendar-month.png", fullPage: true })
  const monthEvent = reception.locator(".rbc-event").filter({ hasText: "Paciente Agenda" })
  await monthEvent.focus()
  await monthEvent.press("Space")
  await reception.getByRole("dialog").waitFor()
  await reception.keyboard.press("Escape")
  await reception.getByRole("dialog").waitFor({ state: "hidden" })
  assert(await monthEvent.evaluate((el) => el === document.activeElement))
  console.log("Vistas, teclado y zonas horarias OK")
  const monthRead = await reception.request.get(`/api/scheduling?day=${day}&days=42`)
  assert.equal(monthRead.status(), 200)
  assert.equal((await reception.request.get(`/api/scheduling?day=${day}&days=43`)).status(), 400)
  await reception.getByRole("button", { name: "Día", exact: true }).click()
  await reception.locator(".rbc-time-view").waitFor()
  await reception.getByText("Seleccioná un espacio libre para reservar", { exact: true }).waitFor()
  // Click a real free cell in the first doctor's column, 10:00 in hospital time.
  const slot = reception.locator(".rbc-day-slot").nth(1).locator(".rbc-time-slot").nth(8)
  const box = await slot.boundingBox()
  assert(box)
  await reception.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  console.log("Grilla seleccionada")
  let dialog = reception.getByRole("dialog")
  await dialog.getByRole("heading", { name: "Nuevo turno", exact: true }).waitFor()
  assert.equal(await dialog.getByLabel(/^Fecha/).inputValue(), bookingDay)
  const select = dialog.getByLabel("Horario disponible", { exact: false })
  await select.locator("option").nth(1).waitFor({ state: "attached" })
  assert.equal(
    new Date(await select.inputValue()).toISOString(),
    `${bookingDay}T13:00:00.000Z`,
    "Grid click uses hospital zone",
  )
  await dialog.getByRole("button", { name: "Agregar paciente", exact: true }).click()
  await reception.getByRole("dialog", { name: "Nuevo paciente", exact: true }).waitFor()
  await reception.keyboard.press("Escape")
  await reception
    .getByRole("dialog", { name: "Nuevo paciente", exact: true })
    .waitFor({ state: "hidden" })
  await dialog.getByRole("button", { name: /Irene Reserva/ }).click()
  await dialog.locator("summary").filter({ hasText: "Consultorio" }).click()
  await dialog.getByLabel("Consultorio (opcional)").fill("Conservar durante actualización")
  await reception.waitForTimeout(5500)
  assert.equal(
    await dialog.getByLabel("Consultorio (opcional)").inputValue(),
    "Conservar durante actualización",
  )
  await reception.screenshot({ path: "/tmp/calendar-booking.png", fullPage: true })
  let loseResponse = true
  await reception.route("**/api/scheduling", async (route) => {
    if (route.request().method() === "POST" && loseResponse) {
      loseResponse = false
      await route.fetch()
      await route.abort("failed")
    } else await route.continue()
  })
  await dialog.getByRole("button", { name: "Guardar turno", exact: true }).click()
  await dialog.getByRole("button", { name: "Comprobar / reintentar la misma operación" }).click()
  await dialog.waitFor({ state: "hidden" })
  await med.locator(".rbc-event").filter({ hasText: "Irene Reserva" }).waitFor({ timeout: 15000 })
  const saved = sqlcheck(
    await secretary.client.rpc("schedule_read", { p_day: bookingDay }),
  ).appointments.filter(
    (a) => a.doctor_id === doctor.id && a.patient_id === reservePatient.patientId,
  )
  assert.equal(saved.length, 1)
  // Edit from detail, then cancel with a contextual reason. No global reason field.
  await reception.locator(".rbc-event").filter({ hasText: "Paciente Agenda" }).click()
  await reception
    .getByRole("dialog")
    .getByRole("button", { name: "Reprogramar", exact: true })
    .click()
  dialog = reception.getByRole("dialog")
  const available = dialog.getByLabel("Horario disponible", { exact: false })
  await available.locator("option").nth(1).waitFor({ state: "attached" })
  assert(await available.inputValue(), "Existing time is preselected")
  await available.selectOption({ index: 2 })
  await dialog
    .getByLabel("Motivo administrativo del cambio o excepción")
    .fill("Prueba de reprogramación")
  await dialog.getByRole("button", { name: "Guardar turno", exact: true }).click()
  await dialog.waitFor({ state: "hidden" })
  await reception.locator(".rbc-event").filter({ hasText: "Paciente Agenda" }).click()
  await reception
    .getByRole("dialog")
    .getByRole("button", { name: "Cancelar turno", exact: true })
    .click()
  await reception.getByLabel("Motivo administrativo", { exact: true }).fill("Cancelación de prueba")
  await reception.getByRole("button", { name: "Confirmar cambio", exact: true }).click()
  await reception.getByRole("dialog").waitFor({ state: "hidden" })
  assert.equal(
    await reception.locator(".rbc-event").filter({ hasText: "Paciente Agenda" }).count(),
    0,
  )
  await reception.getByLabel("Ver cancelados").check()
  await reception.locator(".rbc-event").filter({ hasText: "Paciente Agenda" }).waitFor()
  await reception.reload()
  assert(new URL(reception.url()).searchParams.get("day") === bookingDay)
  // Confirmed visit -> administrative request -> calendar booking.
  const cid = randomUUID()
  sqlcheck(
    await doctor.client.rpc("voice_start", {
      p_operation: cid,
      p_patient: reservePatient.patientId,
    }),
  )
  const visit = sqlcheck(await doctor.client.rpc("voice_read", { p_id: cid }))
  const savedVisit = sqlcheck(
    await doctor.client.rpc("voice_command", {
      p_id: cid,
      p_request: {
        operationId: randomUUID(),
        kind: "save",
        version: visit.record.version,
        document: { ...visit.record.document, summary: "Consulta ficticia para probar controles" },
      },
    }),
  )
  const finalized = sqlcheck(
    await doctor.client.rpc("voice_command", {
      p_id: cid,
      p_request: {
        operationId: randomUUID(),
        kind: "finalize",
        version: savedVisit.record.version,
        reviewed: true,
      },
    }),
  )
  assert.equal(finalized.status, 200)
  await send(doctor.client, "request", {
    id: randomUUID(),
    consultationId: cid,
    dueDate: bookingDay,
  })
  await reception.getByRole("button", { name: /^Controles pendientes/ }).click()
  await reception
    .getByRole("button", { name: "Asignar turno", exact: true })
    .waitFor({ timeout: 15000 })
  await reception
    .getByLabel("Contacto / coordinación administrativa")
    .fill("Contacto pendiente, conservar nota")
  await reception.waitForTimeout(5500)
  assert.equal(
    await reception.getByLabel("Contacto / coordinación administrativa").inputValue(),
    "Contacto pendiente, conservar nota",
  )
  await reception.getByRole("button", { name: "Guardar gestión", exact: true }).click()
  await reception.getByRole("button", { name: "Asignar turno", exact: true }).click()
  await reception.getByRole("button", { name: "Período siguiente", exact: true }).click()
  await reception.getByRole("button", { name: "Período siguiente", exact: true }).click()
  await reception.getByText("Seleccioná un espacio libre para reservar", { exact: true }).waitFor()
  const controlSlot = await reception
    .locator(".rbc-day-slot")
    .first()
    .locator(".rbc-time-slot")
    .nth(10)
    .boundingBox()
  await reception.mouse.click(
    controlSlot.x + controlSlot.width / 2,
    controlSlot.y + controlSlot.height / 2,
  )
  await reception
    .getByRole("dialog")
    .getByLabel("Horario disponible", { exact: false })
    .locator("option")
    .nth(1)
    .waitFor({ state: "attached" })
  await reception
    .getByRole("dialog")
    .getByRole("button", { name: "Guardar turno", exact: true })
    .click()
  await reception.getByRole("dialog").waitFor({ state: "hidden" })
  assert.equal(
    sqlcheck(await secretary.client.rpc("schedule_read", { p_day: bookingDay })).requests.length,
    0,
  )
  console.log("Reservas, reintentos y controles OK")
  // Reception and clinical permissions, using an unscheduled arrival today.
  await reception.getByRole("button", { name: /^Recepción/ }).click()
  await reception.getByRole("button", { name: "Hoy", exact: true }).click()
  await reception.getByRole("button", { name: "Llegada sin turno", exact: true }).click()
  dialog = reception.getByRole("dialog")
  await dialog.getByRole("button", { name: /Paciente Agenda/ }).click()
  await dialog.getByLabel(/^Médico/).selectOption(doctor.id)
  await dialog.getByRole("button", { name: "Registrar llegada", exact: true }).click()
  await dialog.waitFor({ state: "hidden" })
  await reception.getByRole("button", { name: "Ver turno", exact: true }).first().click()
  assert.equal(
    await reception.getByRole("button", { name: "Iniciar atención", exact: true }).count(),
    0,
  )
  await reception.keyboard.press("Escape")
  await med.goto(`${base}/schedule?tab=reception&day=${day}`)
  await med.getByRole("button", { name: "Ver turno", exact: true }).first().click()
  await med.getByRole("button", { name: "Iniciar atención", exact: true }).click()
  await med.waitForURL(/\/consultations\/[a-f0-9-]+$/)
  await med
    .getByRole("button", { name: "Terminar atención y continuar escribiendo", exact: true })
    .click()
  await reception.getByText("Atendido", { exact: true }).waitFor({ timeout: 15000 })
  await reception.screenshot({ path: "/tmp/calendar-reception.png", fullPage: true })
  await reception.setViewportSize({ width: 390, height: 844 })
  await reception
    .getByRole("navigation", { name: "Secciones de agenda" })
    .getByRole("button", { name: "Agenda", exact: true })
    .click()
  await reception.locator(".rbc-time-view").waitFor()
  assert.equal(await reception.locator(".schedule-resource").count(), 1)
  assert(await reception.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await reception.screenshot({ path: "/tmp/calendar-mobile.png", fullPage: true })
  await reception.getByRole("button", { name: "Nuevo turno", exact: true }).click()
  assert(await reception.getByRole("dialog").isVisible())
  assert(await reception.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  const competing = await Promise.all(
    [doctor.client, secretary.client].map((client, i) =>
      client.rpc("schedule_command", {
        p_request: {
          operationId: randomUUID(),
          kind: "appointment",
          data: {
            id: randomUUID(),
            version: 0,
            doctorId: doctor.id,
            patientId: i ? other.patientId : p.patientId,
            localStart: `${bookingDay}T12:00`,
            minutes: 30,
          },
        },
      }),
    ),
  )
  assert.deepEqual(competing.map((r) => sqlcheck(r).status).sort(), [200, 409])
  assert.deepEqual(errors, [])
  console.log(
    "OK: calendario día/semana/mes, columnas, zona horaria, reserva desde grilla, reintento, sincronización, edición, cancelación, recepción y móvil",
  )
} catch (error) {
  if (browser) {
    for (const [i, context] of browser.contexts().entries()) {
      const page = context.pages()[0]
      if (page)
        await page
          .screenshot({ path: `/tmp/calendar-failure-${i}.png`, fullPage: true })
          .catch(() => {})
    }
  }
  throw error
} finally {
  if (browser) await browser.close()
  // Fixture teardown is restricted to the random hospital created above.
  await admin.from("schedule_requests").delete().eq("hospital_id", hospital)
  await admin.from("schedule_appointments").delete().eq("hospital_id", hospital)
  await admin.from("schedule_exceptions").delete().eq("hospital_id", hospital)
  await admin.from("schedule_rules").delete().eq("hospital_id", hospital)
  for (const id of users) await admin.from("schedule_operations").delete().eq("actor_id", id)
  // Keep the fictitious center disabled when historical clinical constraints retain records.
  await admin.from("hospitals").update({ active: false }).eq("id", hospital)
  for (const id of users)
    await admin
      .from("staff_profiles")
      .update({ deactivated_at: new Date().toISOString() })
      .eq("user_id", id)
}
