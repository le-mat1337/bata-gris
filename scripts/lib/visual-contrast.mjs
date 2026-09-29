import assert from "node:assert/strict"

// Verify the selected identity, readable surfaces, controls and focus colors.
export async function checkPaletteContrast(page) {
  const colors = await page.evaluate(() => {
    const probe = document.createElement("span")
    document.body.append(probe)
    const read = value => { probe.style.color = value; return getComputedStyle(probe).color.match(/[\d.]+/g).slice(0, 3).map(Number) }
    const result = {}
    for (const role of ["brand", "home", "patient", "analysis", "account", "success", "warning", "danger", "neutral"]) {
      result[role] = Object.fromEntries(["", "-ink", "-soft", "-tint"].map(suffix => [suffix || "solid", read(`var(--${role}${suffix})`)]))
    }
    result.muted = read("hsl(var(--muted-foreground))")
    result.input = read("hsl(var(--input))")
    result.foreground = read("hsl(var(--foreground))")
    result.background = read("hsl(var(--background))")
    result.hover = read("var(--brand-hover)")
    result.ring = read("hsl(var(--ring))")
    probe.remove()
    return result
  })
  const luminance = rgb => rgb.map(c => { const v = c / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0)
  const ratio = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05) }
  const report = []
  function check(label, foreground, background, minimum = 4.5) {
    const value = ratio(foreground, background)
    report.push({ label, ratio: Number(value.toFixed(2)), minimum })
    assert(value >= minimum, `${label}: ${value.toFixed(2)} < ${minimum}`)
  }
  const white = [255, 255, 255]
  assert.deepEqual(colors.brand.solid, [79, 70, 229], "Identidad C: índigo")
  assert.deepEqual(colors.brand["-soft"], [238, 242, 255], "Identidad C: lavanda tenue")
  for (const role of ["home", "patient", "analysis", "account"]) {
    assert.deepEqual(colors[role], colors.brand, `${role}: identidad común`)
  }
  for (const [role, c] of Object.entries(colors)) {
    if (Array.isArray(c)) continue
    check(`${role}: texto de botón`, white, c.solid)
    check(`${role}: texto de botón hover`, white, c["-ink"])
    check(`${role}: texto sobre fondo tenue`, c["-ink"], c["-soft"])
    check(`${role}: texto sobre tarjeta`, c["-ink"], c["-tint"])
    check(`${role}: texto secundario sobre tarjeta`, colors.muted, c["-tint"])
  }
  check("Botón principal hover", white, colors.hover)
  check("Texto de página", colors.foreground, colors.background)
  check("Texto secundario de página", colors.muted, colors.background)
  check("Título de cabecera clara", colors.foreground, colors.brand["-soft"])
  check("Descripción de cabecera clara", colors.muted, colors.brand["-soft"])
  check("Foco sobre página", colors.ring, colors.background, 3)
  check("Límite de campo sobre blanco", colors.input, white, 3)
  return report
}
