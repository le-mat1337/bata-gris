// Focused keyboard/visual check against real local CU-02 fixtures. Does not save records.
import fs from "node:fs"
import assert from "node:assert/strict"
import path from "node:path"
import { pathToFileURL } from "node:url"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Real local Supabase required")
const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname), "Local app required")
const fixtures = JSON.parse(fs.readFileSync("/tmp/cu02-fixtures.json", "utf8"))
const out = "docs/cuidador/evidence/cu-02/implementation"
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const report = { keyboard: [], metrics: [], gallery: [] }
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
    serviceWorkers: "block",
  })
  await context.route("**/*", (r) =>
    ["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname)
      ? r.continue()
      : r.abort(),
  )
  const page = await context.newPage()
  await page.goto(`${base}/login?care=1`)
  await page.getByLabel("Tu email", { exact: true }).fill(fixtures.accounts.owner.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(fixtures.accounts.owner.password)
  await page.getByRole("button", { name: "Ingresar →", exact: true }).click()
  await page.waitForURL((u) => u.pathname !== "/login")
  await page.goto(`${base}/cuidado/${fixtures.circleA}`)
  const addMedication = page.getByRole("button", { name: "+ agregar medicamento", exact: true })
  const sectionHeading = page.getByRole("heading", {
    name: "Indicaciones y tratamiento",
    exact: true,
  })
  await addMedication.waitFor()
  const focused = async (locator) => {
    await page.waitForFunction(() => document.activeElement !== document.body)
    assert.equal(await locator.evaluate((e) => e === document.activeElement), true)
  }
  const keyboardButton = async (locator) => {
    await locator.focus()
    await page.keyboard.press("Enter")
  }
  await keyboardButton(addMedication)
  await focused(page.locator("#med-nombre"))
  await page.keyboard.type("Medicamento ficticio para teclado")
  await page.keyboard.press("Tab")
  await focused(page.getByLabel("Dosis o cantidad", { exact: true }))
  await page.keyboard.type("1")
  await page.keyboard.press("Tab")
  await focused(page.getByLabel("Unidad", { exact: true }))
  await page.keyboard.type("comprimido")
  await page.keyboard.press("Tab")
  const once = page.getByRole("button", { name: "1 vez por día", exact: true })
  await focused(once)
  await page.keyboard.press("Space")
  assert.equal(await once.getAttribute("aria-pressed"), "true")
  await page.keyboard.press("Tab")
  const eight = page.getByRole("button", { name: "cada 8 horas", exact: true })
  await focused(eight)
  await page.keyboard.press("Enter")
  assert.equal(await eight.getAttribute("aria-pressed"), "true")
  assert.equal(await once.getAttribute("aria-pressed"), "false")
  const original = JSON.parse(
    fs.readFileSync("docs/cuidador/evidence/cu-02/reference/results.json", "utf8"),
  )
  await page.evaluate(() => document.fonts.ready)
  assert(
    await page.evaluate(
      () => document.fonts.check("400 16px CareDM") && document.fonts.check("700 16px CareSyne"),
    ),
  )
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const metrics = await page.evaluate(() => {
      const style = (selector) => {
        const s = getComputedStyle(document.querySelector(selector))
        return {
          fontSize: s.fontSize,
          padding: s.padding,
          borderRadius: s.borderRadius,
          backgroundColor: s.backgroundColor,
          fontFamily: s.fontFamily,
        }
      }
      return {
        form: style(".care-instruction-form"),
        input: style("#med-nombre"),
        overflow: document.documentElement.scrollWidth > innerWidth,
        buttons: [...document.querySelectorAll(".care-instruction-form button")].map(
          (e) => e.getBoundingClientRect().height,
        ),
      }
    })
    const reference = original.find((r) => r.width === width).metrics
    for (const key of ["fontSize", "padding", "borderRadius", "backgroundColor"])
      assert.equal(metrics.input[key], reference.input[key], `Input ${key}, ${width}`)
    for (const key of ["padding", "borderRadius", "backgroundColor"])
      assert.equal(metrics.form[key], reference.form[key], `Form ${key}, ${width}`)
    assert(metrics.input.fontFamily.includes("CareDM"), "Local DM Sans alias")
    assert.equal(metrics.overflow, false)
    assert(metrics.buttons.every((h) => h >= 44))
    report.metrics.push({ width, ...metrics })
  }
  await keyboardButton(page.getByRole("button", { name: "Revisar carga", exact: true }))
  await focused(page.getByRole("heading", { name: "Revisá antes de guardar", exact: true }))
  await page.keyboard.press("Tab")
  const checked = page.getByRole("checkbox", {
    name: "Revisé el paciente, la carga, su fuente y los datos que faltan.",
  })
  await focused(checked)
  const confirm = page.getByRole("button", { name: "Confirmar guardado", exact: true })
  assert.equal(await confirm.isDisabled(), true)
  await page.keyboard.press("Space")
  assert.equal(await checked.isChecked(), true)
  await page.keyboard.press("Tab")
  await focused(confirm)
  await page.keyboard.press("Tab")
  await focused(page.getByRole("button", { name: "Corregir carga", exact: true }))
  await page.keyboard.press("Enter")
  await focused(page.locator("#med-nombre"))
  assert.equal(await page.locator("#med-nombre").inputValue(), "Medicamento ficticio para teclado")
  await keyboardButton(page.getByRole("button", { name: "Cancelar", exact: true }))
  await focused(sectionHeading)
  report.keyboard.push(
    "Medicación: foco inicial, Tab por campos, Space/Enter en frecuencia, revisión, confirmación bloqueada hasta atestar, corregir y cancelar con foco restaurado",
  )

  const general = page.getByRole("button", { name: /Indicaciones generales 📋/ })
  await keyboardButton(general)
  assert.equal(await general.getAttribute("aria-expanded"), "true")
  const addGeneral = page.getByRole("button", { name: "+ agregar indicación", exact: true })
  await keyboardButton(addGeneral)
  await focused(page.locator("#fi-texto"))
  await page.keyboard.type("Texto ficticio para revisar con teclado.")
  await keyboardButton(page.getByRole("button", { name: "Revisar carga", exact: true }))
  await focused(page.getByRole("heading", { name: "Revisá antes de guardar", exact: true }))
  await keyboardButton(page.getByRole("button", { name: "Corregir carga", exact: true }))
  await focused(page.locator("#fi-texto"))
  await keyboardButton(page.getByRole("button", { name: "Cancelar", exact: true }))
  await focused(sectionHeading)
  const suspend = page.getByRole("button", { name: "Registrar suspensión", exact: true }).first()
  await keyboardButton(suspend)
  await focused(page.locator("#care-change-reason"))
  await keyboardButton(page.getByRole("button", { name: "Cancelar", exact: true }))
  await focused(sectionHeading)
  report.keyboard.push(
    "Indicación general y cambio de estado: abrir por teclado enfoca texto/motivo, volver desde revisión conserva texto y cancelar devuelve al título de la sección",
  )

  const gallery = await browser.newPage()
  await gallery.route("**/*", (r) =>
    r.request().url().startsWith("file:") ? r.continue() : r.abort(),
  )
  await gallery.goto(
    pathToFileURL(path.resolve("docs/cuidador/evidence/cu-02/comparacion.html")).href,
  )
  for (const width of ["320", "390", "1440"]) {
    await gallery.locator("#width").selectOption(width)
    for (const state of ["medication-form", "general-form", "cards", "empty", "review"]) {
      await gallery.locator("#state").selectOption(state)
      await gallery.waitForFunction(() =>
        [...document.images].every((i) => i.complete && i.naturalWidth > 0),
      )
      report.gallery.push({ width: Number(width), state, images: "loaded" })
    }
  }
  fs.writeFileSync(`${out}/keyboard-visual-report.json`, JSON.stringify(report, null, 2) + "\n")
  console.log(
    "PASS CU-02: teclado, foco inicial y retorno, revisión explícita, métricas de campos/formularios coincidentes con HTML a 320/390/1440 y 15 combinaciones de galería local.",
  )
} finally {
  await browser.close()
}
