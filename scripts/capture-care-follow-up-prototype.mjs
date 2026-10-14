// Isolated original HTML: every network request is fulfilled locally or blocked.
import fs from "node:fs"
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
const out = "docs/cuidador/evidence/cu-03/reference"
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
      const today = ciHoy()
      localStorage.setItem(
        "bg_habitos",
        JSON.stringify([
          {
            id: "fictional",
            nombre: "Medicación ficticia mañana y noche",
            medico: "Profesional declarado",
            familiar: "Alex Prueba",
            creado: today,
            marcas: [],
          },
        ]),
      )
      localStorage.setItem(
        "bg_indicaciones",
        JSON.stringify([
          {
            id: "fictional-ind",
            texto: "Caminata ficticia revisada",
            medico: "Profesional declarado",
            familiar: "Alex Prueba",
            fecha: today,
            checkins: {},
          },
        ]),
      )
      await renderHabitos()
      await renderIndicaciones()
      document.getElementById("acc-indicaciones").classList.add("open")
    })
    await page.locator("#habitos-lista").scrollIntoViewIfNeeded()
    await page.screenshot({
      path: `${out}/habits-${width}.png`,
      fullPage: true,
    })
    await page.screenshot({ path: `${out}/viewport-habits-${width}.png` })
    await page.evaluate(async () => {
      await habToggle("fictional")
      indCheckin("fictional-ind")
    })
    await page.screenshot({
      path: `${out}/marked-${width}.png`,
      fullPage: true,
    })
    report.push({
      width,
      blocked,
      habits: await page.locator("#habitos-lista").innerText(),
      indications: await page.locator("#indicaciones-lista").innerText(),
    })
    await context.close()
  }
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(report, null, 2))
} finally {
  await browser.close()
}
