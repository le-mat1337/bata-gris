// Solo Supabase local; datos ficticios. No imprime identificadores ni datos personales.
import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
const s = JSON.parse(fs.readFileSync("/tmp/patient-registration-supabase.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.PATIENT_WORKSPACE_URL || "http://127.0.0.1:3114"
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/)
const out = "docs/ux/evidence/patient-scroll"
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
let browser
try {
  const a = await doctor(),
    b = await doctor()
  const id = randomUUID(),
    other = randomUUID()
  const patient = {
    id,
    doctor_id: a.id,
    full_name: "Florencia Toledo",
    first_name: "Florencia",
    last_name: "Toledo",
    dni: "28450123",
    birth_date: "1983-03-12",
    email: "florencia@example.test",
    country: "AR",
    locality: "San Miguel de Tucumán",
    coverage_status: "with_coverage",
    coverage: "OSDE",
    nationalities: ["AR"],
    address: "Av. Sarmiento 123",
    apartment: "2° B",
  }
  assert.ifError(
    (
      await admin.from("patients").insert(
        [
          patient,
          { id: other, doctor_id: b.id, full_name: "Ajeno" },
          ...Array.from({ length: 12 }, (_, i) => ({
            doctor_id: a.id,
            full_name: `Paciente ficticio ${i}`,
          })),
        ],
        { defaultToNull: false },
      )
    ).error,
  )
  const statuses = ["draft", "summarized", "transcribed", "ai_generated", "validated"]
  const rows = Array.from({ length: 13 }, (_, i) => ({
    id: randomUUID(),
    doctor_id: a.id,
    patient_id: id,
    status: statuses[i % 5],
    created_at: `2026-09-${String(25 - i).padStart(2, "0")}T13:30:00Z`,
    clinical_summary: `Resumen guardado ficticio ${i}`,
    structured_data: { motivoConsulta: `Control ficticio ${i}` },
    follow_up_required: true,
    follow_up_date: "2026-10-28",
  }))
  assert.ifError((await admin.from("consultations").insert(rows)).error)
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox"],
  })
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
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
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
  await page.waitForURL(base + "/")
  assert.equal(
    (await page.request.post(`${base}/api/patients/${other}/history`, { data: {} })).status(),
    404,
  )
  assert.equal(
    (await page.request.post(`${base}/api/patients/${id}/history`, { data: { page: 0 } })).status(),
    400,
  )
  for (const [status, count] of [
    ["all", 13],
    ["pending", 11],
    ["validated", 2],
  ]) {
    const r = await page.request.post(`${base}/api/patients/${id}/history`, { data: { status } })
    assert.equal(r.status(), 200)
    assert.equal((await r.json()).total, count)
  }
  check(
    "Historial real: conteos, estados explícitos, validación de filtros y aislamiento por médico",
  )
  await page.goto(base + "/patients")
  await page.addStyleTag({ content: "nextjs-portal { display:none !important }" })
  await page.getByRole("button", { name: "Ver ficha", exact: true }).first().click()
  await page.getByRole("heading", { name: "Florencia Toledo", exact: true }).waitFor()

  for (const [width, height] of [
    [1862, 831],
    [1440, 900],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(300)
    const panel = page.locator("aside#quick-patient")
    const body = page.getByTestId("quick-scroll")
    const initial = await panel.boundingBox()
    const initialHeight = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.mouse.move(100, height / 2)
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, 700)
      await page.waitForTimeout(40)
    }
    await page.waitForTimeout(200)
    const after = await panel.boundingBox()
    assert(Math.abs(after.y - initial.y) < 2, "La ficha se movió al desplazar el listado")
    assert(Math.abs(after.height - initial.height) < 2, "La ficha cambió de altura con el scroll")
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollHeight),
      initialHeight,
      "La página creció al desplazarla",
    )
    assert.equal(
      await body.evaluate((el) => el.scrollTop),
      0,
      "La página desplazó el interior de la ficha",
    )
    assert(after.y + after.height <= height)
    await body.hover()
    const pageY = await page.evaluate(() => scrollY)
    await page.mouse.wheel(0, 10000)
    await page.waitForTimeout(150)
    await page.mouse.wheel(0, 10000)
    await page.waitForTimeout(100)
    assert.equal(
      await page.evaluate(() => scrollY),
      pageY,
      "El scroll del panel se propagó al listado",
    )
    await page.mouse.wheel(0, -10000)
    await page.waitForTimeout(100)
    await page.mouse.wheel(0, -10000)
    await page.waitForTimeout(100)
    assert.equal(
      await page.evaluate(() => scrollY),
      pageY,
      "El extremo superior arrastró al listado",
    )
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(100)
    for (const part of [
      panel.locator("#quick-title"),
      panel.getByRole("button", { name: "＋ Nueva consulta", exact: true }),
    ]) {
      await part.hover()
      await page.mouse.wheel(0, 500)
      await page.waitForTimeout(100)
      assert.equal(
        await page.evaluate(() => scrollY),
        0,
        "El encabezado o el pie arrastró al listado",
      )
    }
    await page.screenshot({ path: out + `/ficha-fija-${width}.png` })
  }
  // Short/empty patient content must not leak wheel events either.
  await page.getByRole("button", { name: "Ver ficha", exact: true }).nth(1).click()
  await page.locator("aside").getByText("Sin consultas", { exact: true }).waitFor()
  await page.getByTestId("quick-scroll").hover()
  const shortY = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, 1000)
  await page.waitForTimeout(150)
  assert.equal(await page.evaluate(() => scrollY), shortY)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("dialog").waitFor()
  assert.equal(await page.locator("aside#quick-patient").count(), 0)
  await page.getByRole("button", { name: "Cerrar ficha rápida", exact: true }).click()
  assert.equal(await page.getByRole("dialog").count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    "OK: altura de página estable, ficha fija y scroll aislado en cuerpo, extremos, encabezado, pie y ficha corta; transición móvil correcta",
  )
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
        `select set_config('request.jwt.claim.sub','${id}',false); delete from consultation_usage_events where doctor_id='${id}'; delete from partial_reviews where doctor_id='${id}'; delete from partial_review_cycles where consultation_id in (select id from consultations where doctor_id='${id}'); delete from consultations where doctor_id='${id}'; delete from patient_registration_attempts where doctor_id='${id}'; delete from patients where doctor_id='${id}'; delete from audit_logs where actor_id='${id}'; delete from doctors where id='${id}';`,
      ],
      { stdio: "pipe" },
    )
    assert.ifError((await admin.auth.admin.deleteUser(id)).error)
  }
}
