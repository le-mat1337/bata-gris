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
const out = "docs/cuidador/evidence/cu-01/reference"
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
      go("auth")
      authModo = "crear"
      authActualizarTextos()
    })
    await page.evaluate(async faces => {
      await Promise.all(faces.map(f => document.fonts.load(`${f.weight} 16px "${f.family}"`)))
      await document.fonts.ready
    }, manifest)
    const metrics = await page.evaluate(() => {
      const measure = (selector) => {
        const el = document.querySelector(selector),
          s = getComputedStyle(el)
        return Object.fromEntries(
          ["fontSize", "fontWeight", "padding", "borderRadius", "backgroundColor", "color"].map(
            (k) => [k, s[k]],
          ),
        )
      }
      return {
        input: measure("#auth-pass"),
        button: measure("#auth-btn-principal"),
        title: measure("#auth-titulo"),
      }
    })
    await page.screenshot({
      path: `${out}/signup-${width}.png`,
      fullPage: true,
      animations: "disabled",
    })
    await page.locator("#auth-toggle-btn").click()
    assert.equal(await page.locator("#auth-titulo").textContent(), "Ingresá")
    await page.screenshot({
      path: `${out}/login-${width}.png`,
      fullPage: true,
      animations: "disabled",
    })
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
    await page.screenshot({
      path: `${out}/selection-${width}.png`,
      fullPage: true,
      animations: "disabled",
    })
    await page.locator("#selector-familiar-wrap").getByText("Sol Prueba", { exact: true }).click()
    assert.equal(await page.locator("#ini-n").textContent(), "Info de Sol Prueba")
    await page.screenshot({
      path: `${out}/selected-${width}.png`,
      fullPage: true,
      animations: "disabled",
    })
    await page.locator("#selector-familiar-wrap").getByText("Yo", { exact: true }).click()
    assert.equal(await page.locator("#ini-n").textContent(), "Hola, Camila")
    report.push({
      width,
      metrics,
      externalRequestsBlocked: blocked,
      fontsLoaded: await page.evaluate(
        () => document.fonts.check('16px "DM Sans"') && document.fonts.check("700 16px Syne"),
      ),
      tested: ["signup/login toggle", "explicit person selection", "own context"],
    })
    await context.close()
  }
} finally {
  await browser.close()
}
fs.writeFileSync(`${out}/results.json`, JSON.stringify(report, null, 2) + "\n")
console.log(
  "Prototype captured at 320, 390, 1440; external services blocked; fictitious context only.",
)
