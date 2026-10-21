// Captura compartida del rework UX/UI: WebP, control de desborde, axe opcional y registro acumulativo.
// No contiene datos ni credenciales; cada script aporta sus fixtures ficticios locales.
import fs from "node:fs"
import path from "node:path"
import sharp from "sharp"

export const HEIGHTS = { 1440: 900, 1024: 768, 390: 844, 320: 640 }

export function parseArgs(argv = process.argv.slice(2)) {
  const get = (name, fallback) => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
  return {
    stage: get("stage", "before"),
    only: get("only", "").split(",").filter(Boolean),
    out: get("out", ""),
    lote: get("lote", ""),
  }
}

export function createRecorder({ out, stage, side, merge = false }) {
  fs.mkdirSync(out, { recursive: true })
  const results = { side, stage, startedAt: new Date().toISOString(), captures: [], skipped: [], errors: [] }
  const file = path.join(out, "results.json")
  // Con --only se conserva el registro previo y solo se reemplazan las capturas repetidas.
  if (merge && fs.existsSync(file)) results.captures = JSON.parse(fs.readFileSync(file, "utf8")).captures ?? []

  async function capture(page, view, state, { widths = [1440, 390], full = true, prepare } = {}) {
    for (const width of widths) {
      const height = HEIGHTS[width] ?? 900
      await page.setViewportSize({ width, height })
      if (prepare) await prepare(width)
      await page.evaluate(() => document.fonts.ready).catch(() => {})
      await page.waitForTimeout(350)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
      let buffer
      if (full) {
        // Estira el viewport a la altura del documento: así las barras fijas quedan abajo, como en el uso real.
        const measure = () => page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight))
        let h = await measure()
        for (let i = 0; i < 3; i++) {
          await page.setViewportSize({ width, height: Math.min(Math.max(h, height), 15000) })
          await page.waitForTimeout(250)
          const next = await measure()
          if (next <= h) break
          h = next
        }
        buffer = await page.screenshot({ fullPage: false, animations: "disabled" })
        await page.setViewportSize({ width, height })
      } else {
        buffer = await page.screenshot({ fullPage: false, animations: "disabled" })
      }
      const name = `${view}-${state}-${width}.webp`
      let image = sharp(buffer, { limitInputPixels: false })
      const meta = await image.metadata()
      // WebP limita cada lado a 16383 px: las páginas muy largas se reducen proporcionalmente.
      if (meta.height > 16000) image = image.resize({ height: 16000 })
      await image.webp({ quality: 78 }).toFile(path.join(out, name))
      const entry = { view, state, width, file: name, full, viewportHeight: height, pageHeight: meta.height, overflow }
      if (stage === "after") entry.axe = await audit(page)
      results.captures = results.captures.filter((c) => c.file !== name)
      results.captures.push(entry)
      save()
    }
  }

  async function audit(page) {
    await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
    return page.evaluate(async () => {
      const r = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
      return {
        violations: r.violations.map((v) => ({ id: v.id, nodes: v.nodes.length })),
        incomplete: r.incomplete.map((v) => ({ id: v.id, nodes: v.nodes.length })),
      }
    })
  }

  // Recorte de un componente real (para el mockup de fundamentos). Alto máximo para no repetir la página entera.
  async function crop(page, name, locator, { width = 1440, maxHeight = 640 } = {}) {
    await page.setViewportSize({ width, height: HEIGHTS[width] ?? 900 })
    const target = locator.first()
    await target.scrollIntoViewIfNeeded()
    await page.waitForTimeout(300)
    const buffer = await target.screenshot({ animations: "disabled" })
    let image = sharp(buffer, { limitInputPixels: false })
    const meta = await image.metadata()
    if (meta.height > maxHeight) image = image.extract({ left: 0, top: 0, width: meta.width, height: maxHeight })
    const file = `fundamentos-${name}-${width}.webp`
    await image.webp({ quality: 85 }).toFile(path.join(out, file))
    results.captures = results.captures.filter((c) => c.file !== file)
    results.captures.push({ view: "fundamentos", state: name, width, file, full: false, crop: true, pageHeight: Math.min(meta.height, maxHeight), overflow: false })
    save()
  }

  function skip(view, state, reason) {
    results.skipped.push({ view, state, reason })
    save()
  }

  function error(view, state, message) {
    results.errors.push({ view, state, message: String(message).slice(0, 300) })
    save()
  }

  function save() {
    fs.writeFileSync(file, JSON.stringify({ ...results, updatedAt: new Date().toISOString() }, null, 2))
  }

  // Ejecuta un paso; si falla, registra el error y sigue con el resto del recorrido.
  async function step(view, state, fn) {
    try {
      await fn()
    } catch (e) {
      console.error(`✗ ${view}/${state}: ${e.message.split("\n")[0]}`)
      error(view, state, e.message.split("\n")[0])
    }
  }

  return { capture, crop, skip, error, step, results, save }
}
