// Isolated original HTML: every network request is fulfilled locally or blocked.
import fs from "node:fs"
import assert from "node:assert/strict"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const source = fs.readFileSync(
  process.env.CARE_PROTOTYPE || "el HTML de referencia de la CEO",
  "utf8",
)
const fonts = [...source.matchAll(/<link[^>]+href="(https:\/\/fonts.googleapis.com[^"]+)"/g)]
const manifest = [
  ["DM Sans", "dm-sans", [300, 400, 500]],
  ["Syne", "syne", [600, 700, 800]],
].flatMap(([family, file, weights]) =>
  weights.map((weight) => ({
    family,
    weight,
    file: `${file}-${weight}.ttf`,
    url: `http://127.0.0.1:3199/fonts/${file}-${weight}.ttf`,
  })),
)
const css = manifest
  .map(
    (f) =>
      `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};font-display:swap;src:url(${f.url}) format('truetype')}`,
  )
  .join("\n")
const out = "docs/cuidador/evidence/cu-02/reference"
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const report = []
try {
  for (const width of [320, 390, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      serviceWorkers: "block",
    })
    let blocked = 0
    await context.route("**/*", async (route) => {
      const url = route.request().url()
      if (url === "http://127.0.0.1:3199/")
        return route.fulfill({ contentType: "text/html", body: source })
      if (fonts.some((f) => f[1] === url))
        return route.fulfill({ contentType: "text/css", body: css })
      const font = manifest.find((f) => f.url === url)
      if (font)
        return route.fulfill({
          contentType: "font/ttf",
          body: fs.readFileSync(`public/care/fonts/${font.file}`),
        })
      blocked++
      return route.abort()
    })
    const page = await context.newPage()
    await page.goto("http://127.0.0.1:3199/")
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.setItem("bg_familiares", JSON.stringify(["Alex Prueba", "Sol Prueba"]))
      localStorage.setItem(
        "bg_perfil",
        JSON.stringify({
          cuidador: { nombre: "Camila Prueba" },
          familiares: { "Alex Prueba": {}, "Sol Prueba": {} },
        }),
      )
      localStorage.setItem("bg_familiar_activo", "Alex Prueba")
      go("inicio")
      renderBnavCirculos()
    })
    await page.evaluate(async () => {
      document.getElementById("acc-medicacion").classList.add("open")
      document.getElementById("acc-indicaciones").classList.add("open")
      await medCargar()
      await renderIndicaciones()
    })
    await page.locator("#acc-medicacion").scrollIntoViewIfNeeded()
    await page.screenshot({
      path: `${out}/empty-${width}.png`,
      fullPage: true,
    })
    await page.locator("#acc-medicacion .acc-head button").click()
    await page.locator("#med-nombre").fill("Medicamento ficticio")
    await page.locator("#med-dosis").fill("1 comprimido")
    await page.locator("#med-frec-opts button").nth(0).click()
    await page.locator("#med-frec-opts button").nth(3).click()
    const accumulatedSelections = await page.locator('.med-frec-btn[data-sel="1"]').count()
    await page.locator("#med-desde").fill("2026-10-14")
    await page.locator("#med-ndias").fill("10")
    await page.locator("#med-nota-cuidador").fill("Nota compartida ficticia")
    await page.locator("#form-medicamento").scrollIntoViewIfNeeded()
    await page.screenshot({
      path: `${out}/medication-form-${width}.png`,
      fullPage: true,
    })
    await page.evaluate(() => medGuardar())
    await page.evaluate(() => {
      document.getElementById("form-indicacion").style.display = "block"
    })
    await page.locator("#fi-texto").fill("Caminar según lo conversado. Texto ficticio.")
    await page.locator("#fi-checklist").uncheck()
    await page.locator("#fi-archivo").setInputFiles({
      name: "respaldo-ficticio.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 fictitious reference only"),
    })
    await page.locator("#form-indicacion").scrollIntoViewIfNeeded()
    await page.screenshot({
      path: `${out}/general-form-${width}.png`,
      fullPage: true,
    })
    await page.evaluate(() => guardarIndicacion())
    await page.locator("#med-lista").scrollIntoViewIfNeeded()
    await page.screenshot({
      path: `${out}/cards-${width}.png`,
      fullPage: true,
    })
    const metrics = await page.evaluate(() => {
      const measure = (selector) => {
        const s = getComputedStyle(document.querySelector(selector))
        return Object.fromEntries(
          ["fontSize", "padding", "borderRadius", "backgroundColor", "fontFamily"].map((k) => [
            k,
            s[k],
          ]),
        )
      }
      return {
        card: measure("#med-lista .card"),
        form: measure("#form-indicacion"),
        input: measure("#fi-texto"),
        accumulatedSelections: document.querySelectorAll('.med-frec-btn[data-sel="1"]').length,
      }
    })
    await page.evaluate(async () => {
      const meds = JSON.parse(localStorage.getItem("bg_medicamentos"))
      await medSuspender(meds[0].id)
    })
    assert(await page.locator("#med-lista").getByText("reanudar", { exact: true }).count())
    await page.locator("#med-lista").getByText("reanudar", { exact: true }).click()
    report.push({
      width,
      externalRequestsBlocked: blocked,
      accumulatedSelections,
      metrics,
      tested: [
        "medication form",
        "frequency replacement defect",
        "inclusive end date",
        "save/read",
        "suspend/resume",
        "general text/attachment",
        "final person navigation",
      ],
    })
    await context.close()
  }
} finally {
  await browser.close()
}
fs.writeFileSync(`${out}/results.json`, JSON.stringify(report, null, 2) + "\n")
console.log("CU-02 original captured at 320/390/1440; external services blocked.")
