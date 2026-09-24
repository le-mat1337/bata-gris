// Componentes reales, reloj y zonas emulados; respuestas de lectura ficticias.
import assert from "node:assert/strict"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const cases = [
  ["Europe/Madrid", "2026-09-25", "viernes, 25 de septiembre", "01:30"],
  ["America/Los_Angeles", "2026-09-24", "jueves, 24 de septiembre", "16:30"],
  ["Asia/Kolkata", "2026-09-25", "viernes, 25 de septiembre", "05:00"],
  ["Pacific/Kiritimati", "2026-09-25", "viernes, 25 de septiembre", "13:30"],
  ["Pacific/Honolulu", "2026-09-24", "jueves, 24 de septiembre", "13:30"],
]
try {
  for (const [timeZone, day, heading, time] of cases) {
    const context = await browser.newContext()
    const page = await context.newPage()
    const session = await context.newCDPSession(page)
    await session.send("Emulation.setTimezoneOverride", { timezoneId: timeZone })
    const requests = [],
      errors = []
    let documents = 0
    page.on("pageerror", (e) => errors.push(e.message))
    page.on("request", (r) => {
      if (r.isNavigationRequest()) documents++
    })
    await page.clock.install({ time: new Date("2026-09-24T23:30:00Z") })
    await page.route("**/api/home", async (route) => {
      const body = route.request().postDataJSON()
      requests.push(body)
      const row = {
        id: "ficticio",
        status: "draft",
        created_at: "2026-09-24T23:30:00Z",
        validated_at: null,
        patient: null,
        follow_up_date: body.day,
        follow_up_notes: null,
      }
      await route.fulfill({
        json: {
          rows: ["pending", "today"].includes(body.block) ? [row] : [],
          total: 1,
          today: body.day,
          next: null,
        },
      })
    })
    await page.goto("http://127.0.0.1:3110")
    await page.getByText(heading, { exact: true }).waitFor()
    await page.getByText(`Hoy, ${time}`, { exact: true }).waitFor()
    await page
      .getByRole("button", { name: "Ver seguimiento", exact: true })
      .waitFor()
    assert(requests.length >= 4)
    const deviceZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
    assert(requests.every((r) => r.day === day && r.timeZone === deviceZone))
    const initial = requests.length
    await page.clock.runFor(30000)
    assert.equal(
      requests.length,
      initial,
      "El tick del reloj no vuelve a cargar bloques en el mismo día",
    )
    assert.equal(documents, 1, "Sin recarga de página")
    assert.deepEqual(errors, [])
    if (timeZone === "Europe/Madrid") {
      await page.clock.setSystemTime(new Date("2026-09-25T22:00:00Z"))
      await page.evaluate(() => window.dispatchEvent(new Event("focus")))
      await page
        .getByText("sábado, 26 de septiembre", { exact: true })
        .waitFor()
      await page.waitForFunction(
        () => document.querySelectorAll('[role="status"]').length === 0,
      )
      assert(requests.some((r) => r.day === "2026-09-26"))
      await session.send("Emulation.setTimezoneOverride", {
        timezoneId: "America/Los_Angeles",
      })
      await page.evaluate(() => window.dispatchEvent(new Event("focus")))
      await page
        .getByText("viernes, 25 de septiembre", { exact: true })
        .waitFor()
      await page.waitForFunction(
        () => document.querySelectorAll('[role="status"]').length === 0,
      )
      assert(
        requests.some(
          (r) => r.timeZone === "America/Los_Angeles" && r.day === "2026-09-25",
        ),
      )
      assert.equal(documents, 1, "Cambio de zona sin recarga")
    }
    await context.close()
    console.log("OK:", timeZone, day)
  }
} finally {
  await browser.close()
}
