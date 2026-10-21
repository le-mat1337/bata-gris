// Captura las maquetas "Después" del rework (docs/ux/rework/mockups/*.despues*.html) a 1440 y 390.
// Sirve como referencia para verificar la implementación contra lo aprobado.
// Uso: node scripts/capture-rework-mockups.mjs [00-fundamentos]
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { createRecorder } from "./lib/rework-capture.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const dir = "docs/ux/rework/mockups"
const only = process.argv[2]
const files = fs.readdirSync(dir).filter((f) => /\.despues(\.[a-z0-9-]+)?\.html$/.test(f) && (!only || f.startsWith(only)))
const rec = createRecorder({ out: "docs/ux/rework/despues", stage: "before", side: "maquetas", merge: true })
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
try {
  const page = await browser.newPage({ locale: "es-AR" })
  for (const file of files) {
    const [view, , state = "inicial"] = file.replace(/\.html$/, "").split(".")
    await page.goto(pathToFileURL(path.resolve(dir, file)).href, { waitUntil: "networkidle" })
    await page.evaluate(() => document.fonts.ready)
    await rec.capture(page, view, state, { widths: [1440, 390] })
    console.log(`✓ ${file}`)
  }
} finally {
  await browser.close()
}
