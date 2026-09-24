// Ejecutar contra el harness temporal documentado; respuestas ficticias, sin base de datos.
import assert from "node:assert/strict"
import fs from "node:fs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: "reduce",
})
page.on("pageerror", (e) => console.log("ERROR navegador:", e.message))
await page.clock.setFixedTime(new Date("2026-09-24T15:00:00Z"))
const output = "docs/ux/evidence/inicio"
fs.mkdirSync(output, { recursive: true })
let error = false,
  empty = false,
  created = 0
const patient = {
  id: "patient-selected",
  full_name: "María Alejandra Fernández de los Ríos",
  dni: "FICTICIO-123",
  birth_date: "1980-01-20",
}
const row = (i, status) => ({
  id: `consulta-${i}`,
  status,
  patient: i === 4 ? null : {
    ...patient,
    dni: i === 3 ? null : patient.dni,
    full_name: i === 1 ? patient.full_name : `Paciente ficticio ${i === 21 ? 20 : i}`,
  },
  created_at: i === 2 ? "2026-09-23T13:30:00Z" : "2026-09-24T13:30:00Z",
  validated_at: "2026-09-24T12:00:00Z",
  follow_up_date: "2026-09-24",
  follow_up_notes: "Nota ficticia guardada para esta consulta.",
})
await page.route("**/api/home", async (route) => {
  const { block, cursor, day, timeZone } = route.request().postDataJSON()
  assert.equal(day, "2026-09-24")
  assert(timeZone)
  if (error && block === "pending")
    return route.fulfill({ status: 500, json: { error: "simulado" } })
  const rows = empty
    ? []
    : block === "pending"
      ? ["draft", "summarized", "ai_generated", "transcribed", "draft"].map(
          (s, i) => row(i, s),
        )
      : block === "recent"
        ? [row(10, "validated"), row(11, "validated"), row(12, "validated")]
        : [
            row(cursor ? 22 : 20, "summarized"),
            row(cursor ? 23 : 21, "validated"),
          ].map((r) => ({
            ...r,
            follow_up_date: block === "today" ? "2026-09-24" : "2026-09-25",
          }))
  await route.fulfill({
    json: {
      rows,
      total: empty ? 0 : 137,
      today: "2026-09-24",
      next:
        !empty && !cursor && ["today", "future"].includes(block)
          ? { date: "2026-09-25", id: "next" }
          : null,
    },
  })
})
await page.route("**/api/patients/search", async (route) => {
  const { query } = route.request().postDataJSON()
  if (query === "lenta") await new Promise((r) => setTimeout(r, 900))
  await route.fulfill({
    json: {
      patients:
        query === "sin resultados"
          ? []
          : [
              {
                ...patient,
                full_name:
                  query === "lenta" ? "Respuesta antigua" : patient.full_name,
              },
            ],
      before: "2026-09-24T15:00:00Z",
      next: null,
    },
  })
})
await page.route("**/api/consultations", async (route) => {
  created++
  assert.equal(
    route.request().postDataJSON().patient.patientId,
    "patient-selected",
  )
  await route.fulfill({ json: { consultationId: "created-correct-id" } })
})
try {
  await page.goto("http://127.0.0.1:3110")
  await page.getByRole("heading", { name: "Tu día" }).waitFor()
  await page.getByText("137", { exact: true }).waitFor()
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.screenshot({ path: `${output}/${width}.png`, fullPage: true })
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `overflow ${width}`,
    )
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  const follow = page
    .getByRole("button", { name: "Ver seguimiento", exact: true })
    .first()
  await follow.click()
  await page.getByRole("dialog").waitFor()
  assert.match(
    await page.getByRole("dialog").innerText(),
    /Nota ficticia guardada/,
  )
  await page.keyboard.press("Escape")
  await page.waitForTimeout(400)
  assert(await follow.evaluate((el) => el === document.activeElement))
  await page
    .getByRole("button", { name: "Cargar más de hoy", exact: true })
    .click()
  assert.equal(
    await page
      .getByRole("region", { name: "Para hoy", exact: true })
      .getByRole("button", { name: "Ver seguimiento" })
      .count(),
    4,
  )
  const search = page.getByRole("textbox", {
    name: "Buscar paciente por nombre o DNI",
  })
  await search.fill("lenta")
  await page.waitForTimeout(350)
  await search.fill("actual")
  await page.waitForTimeout(1300)
  assert.equal(await page.getByText("Respuesta antigua").count(), 0)
  assert.equal(created, 0)
  await page
    .getByRole("button", { name: "Iniciar consulta", exact: true })
    .waitFor()
  await search.press("Escape")
  assert.equal(
    await page
      .getByRole("button", { name: "Iniciar consulta", exact: true })
      .count(),
    0,
  )
  assert.equal(
    await page
      .getByRole("link", { name: "Ver todas las pendientes" })
      .getAttribute("href"),
    "/consultations?status=pending",
  )
  assert.equal(
    await page
      .getByRole("link", { name: "Generar análisis", exact: true })
      .getAttribute("href"),
    "/consultations/consulta-1#resultado",
  )
  await page.getByRole("button", { name: "Mi cuenta" }).click()
  await page.getByRole("menuitem", { name: "Administración" }).waitFor()
  await page.keyboard.press("Escape")
  error = true
  await page.reload()
  await page.getByRole("button", { name: "Reintentar", exact: true }).waitFor()
  assert(
    (await page
      .getByRole("link", { name: "Ver informe", exact: true })
      .count()) > 0,
  )
  await page.screenshot({
    path: `${output}/error-parcial.png`,
    fullPage: true,
  })
  error = false
  await page.getByRole("button", { name: "Reintentar", exact: true }).click()
  await page.getByText("137", { exact: true }).waitFor()
  empty = true
  await page.reload()
  await page
    .getByText("No tenés consultas por terminar", { exact: true })
    .waitFor()
  await page
    .getByText("Todavía no hay consultas validadas", { exact: true })
    .waitFor()
  await page.screenshot({ path: `${output}/vacios.png`, fullPage: true })
  await search.fill("paciente")
  await page
    .getByRole("button", { name: "Iniciar consulta", exact: true })
    .click()
  await page.waitForURL("**/consultations/created-correct-id")
  assert.equal(created, 1)
  console.log(
    "OK: Chromium 1440/768/390/320 sin overflow; panel/Escape/foco; paginación; búsqueda tardía; enlaces; cuenta/admin; error independiente/reintento; vacíos. Respuestas simuladas.",
  )
} finally {
  await browser.close()
}
