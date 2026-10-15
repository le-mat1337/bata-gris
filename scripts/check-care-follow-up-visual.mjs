import fs from "node:fs"
import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const { dayInZone, shiftDay } = load("lib/care/follow-up.ts")
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const settings = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(settings.API_URL, "http://127.0.0.1:55321")
const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname))
const f = JSON.parse(fs.readFileSync("/tmp/cu03-fixtures.json", "utf8"))
const out = process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-03/implementation",
  report = []
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
    timezoneId: "Asia/Tokyo",
    serviceWorkers: "block",
  })
  await context.route("**/*", (route) =>
    ["localhost", "127.0.0.1"].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.abort(),
  )
  const page = await context.newPage()
  await page.goto(base + "/login?care=1")
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts.owner.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts.owner.password)
  await page.getByRole("button", { name: "Ingresar →", exact: true }).click()
  await page.waitForURL((u) => u.pathname !== "/login")
  await page.goto(`${base}/cuidado/${f.circleA}`)
  await page.getByLabel("Seguimiento de la indicación").selectOption(f.demoSchedule)
  await page.getByRole("button", { name: "Registrar lo ocurrido", exact: true }).first().waitFor()
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
    const violations = await page.evaluate(async () =>
      (
        await axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        })
      ).violations.map((v) => v.id),
    )
    assert.equal(violations.length, 0, violations.join(","))
    const metrics = await page
      .locator(".care-follow-occasion")
      .first()
      .evaluate((e) => {
        const s = getComputedStyle(e)
        return {
          padding: s.padding,
          borderRadius: s.borderRadius,
          background: s.backgroundColor,
          font: s.fontFamily,
          width: e.getBoundingClientRect().width,
          overflow: document.documentElement.scrollWidth > innerWidth,
        }
      })
    assert.equal(metrics.padding, "14px")
    assert.equal(metrics.borderRadius, "12px")
    assert.equal(metrics.overflow, false)
    await page.locator(".care-follow-summary").scrollIntoViewIfNeeded()
    await page.screenshot({ path: `${out}/final-today-${width}.png`, fullPage: true })
    report.push({ width, metrics, violations })
  }
  const open = page.getByRole("button", { name: "Organizar una indicación revisada", exact: true })
  await open.focus()
  await page.keyboard.press("Enter")
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    "Organizar seguimiento",
  )
  await page.keyboard.press("Tab")
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "SUMMARY")
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Completar y revisar con voz")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Tab")
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "SELECT")
  await page.getByRole("button", { name: "Cancelar organización", exact: true }).focus()
  await page.keyboard.press("Enter")
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    "Hábitos de seguimiento",
  )
  await page.getByRole("button", { name: "Registrar lo ocurrido", exact: true }).first().focus()
  await page.keyboard.press("Enter")
  await page
    .getByLabel("Día declarado", { exact: true })
    .fill(dayInZone("America/Argentina/Tucuman"))
  const check = page.getByRole("checkbox", { name: /Confirmo esta declaración/ })
  await check.focus()
  await page.keyboard.press("Space")
  assert(await check.isChecked())
  await page.getByRole("button", { name: "Cerrar sin guardar", exact: true }).focus()
  await page.keyboard.press("Enter")
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    "Hábitos de seguimiento",
  )
  report.push({
    keyboard: "Enter abre/cierra, foco inicial/retorno, Tab al selector, Space confirma sin enviar",
    timezone: "Asia/Tokyo",
    patientDay: dayInZone("America/Argentina/Tucuman"),
    nextDay: shiftDay(dayInZone("America/Argentina/Tucuman"), 1),
  })
  await page.getByRole("button", { name: "Registrar lo ocurrido", exact: true }).first().click()
  const note = page.getByLabel("Motivo o nota de esta ocasión (opcional)")
  await note.fill("Borrador ficticio conservado al cambiar de día")
  await note.evaluate(e => { window.__cu03Note = e })
  await page.clock.install({time:new Date()})
  const nextDay = shiftDay(dayInZone("America/Argentina/Tucuman"),1)
  await page.clock.setSystemTime(new Date(nextDay + "T03:05:00Z"))
  await page.clock.fastForward(16000)
  await page.waitForFunction(expected => document.querySelector(".care-follow input[type=date]")?.value === expected,nextDay)
  assert.equal(await note.inputValue(),"Borrador ficticio conservado al cambiar de día")
  assert(await note.evaluate(e=>window.__cu03Note===e))
  report.push({automaticMidnight:"PASS: 15-second poll with controlled clock changes patient day while preserving the same edit node and text"})
  await page.clock.setSystemTime(new Date())
  fs.writeFileSync(`${out}/visual-keyboard.json`, JSON.stringify(report, null, 2) + "\n")
  console.log("CU-03 visual metrics, axe 320/390/1440 and keyboard: PASS")
} finally {
  await browser.close()
}
