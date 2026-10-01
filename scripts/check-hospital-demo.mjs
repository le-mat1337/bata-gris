// Read-only smoke test: preserves all manual changes made in Hospital Demo.
import assert from "node:assert/strict"
import fs from "node:fs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const demo = JSON.parse(fs.readFileSync(".env.hospital-demo.json", "utf8"))
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const errors = []
try {
  const snapshots = []
  for (const role of ["secretary", "doctor"]) {
    const context = await browser.newContext({
      baseURL: "http://localhost:3125",
      viewport: { width: 1440, height: 1000 },
      locale: "es-AR",
      timezoneId: role === "secretary" ? "Europe/Madrid" : "America/Argentina/Tucuman",
    })
    const page = await context.newPage()
    page.on("pageerror", (error) => errors.push(error.message))
    await page.goto("/login")
    await page.getByLabel("Email", { exact: true }).fill(demo.accounts[role].email)
    await page.getByLabel("Contraseña", { exact: true }).fill(demo.accounts[role].password)
    await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
    await page.waitForURL((url) => url.pathname !== "/login")
    await page.goto(`/schedule?day=${demo.day}`)
    await page.getByText("Seleccioná un espacio libre para reservar", { exact: true }).waitFor()
    await page.locator(".rbc-time-view").waitFor()
    const response = await page.request.get(`/api/scheduling?day=${demo.day}&days=42`)
    assert.equal(response.status(), 200)
    const data = await response.json()
    assert.equal(data.hospital.name, "Hospital Demo")
    snapshots.push(data.appointments.map((a) => a.id).sort())
    if (role === "secretary") {
      assert.equal(await page.getByRole("link", { name: "Inicio", exact: true }).count(), 0)
      await page.screenshot({ path: "/tmp/hospital-demo-calendar.png", fullPage: true })
      await page.setViewportSize({ width: 390, height: 844 })
      await page.getByRole("button", { name: "Elegir fecha", exact: true }).waitFor()
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.screenshot({ path: "/tmp/hospital-demo-mobile.png", fullPage: true })
    }
    await context.close()
  }
  assert.deepEqual(snapshots[0], snapshots[1])
  assert.deepEqual(errors, [])
  console.log(
    "Hospital Demo OK: ambas cuentas, agenda compartida, calendario y móvil. Sin modificar datos.",
  )
} finally {
  await browser.close()
}
