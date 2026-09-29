// Captures real local pages with temporary CSS. No production theme changes.
import fs from "node:fs"
import path from "node:path"
import assert from "node:assert/strict"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { pathToFileURL } from "node:url"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
import { directions, directionCSS } from "./lib/color-directions.mjs"
import { renderColorGallery } from "./lib/color-gallery.mjs"

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const settings = localTestSettings(), base = "http://127.0.0.1:3121"
const out = "docs/ux/evidence/color-directions"
fs.mkdirSync(out, { recursive: true })
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const { emptyDocument } = load("lib/voice/contracts.ts")
const sql = query => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: query, encoding: "utf8" }).trim()
const report = { passed: false, generatedAt: new Date().toISOString(), captures: [], audits: [], interactions: [], contrasts: [], errors: [] }
let doctor, browser, page

async function rpc(name, args) {
  const result = await client.rpc(name, args)
  assert.ifError(result.error); assert.equal(result.data.status, 200)
  return result.data
}
async function command(id, payload) {
  const { record } = await rpc("voice_read", { p_id: id })
  return rpc("voice_command", { p_id: id, p_request: { ...payload, operationId: randomUUID(), version: record.version } })
}
function ratio(a, b) {
  const luminance = color => {
    const [r, g, b] = color.match(/[a-f\d]{2}/gi).map(value => parseInt(value, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    return .2126 * r + .7152 * g + .0722 * b
  }
  const x = luminance(a), y = luminance(b)
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05)
}
for (const palette of directions.slice(1)) {
  for (const [name, foreground, background, minimum] of [
    ["acción", "#FFFFFF", palette.primary, 4.5], ["hover", "#FFFFFF", palette.hover, 4.5],
    ["acento tenue", palette.ink, palette.soft, 4.5], ["texto", "#1E293B", palette.background, 4.5],
    ["texto secundario", "#526077", palette.background, 4.5], ["texto secundario en cabecera", "#526077", palette.soft, 4.5],
    ["foco", palette.primary, palette.background, 3], ["borde de campo", "#65758B", "#FFFFFF", 3],
  ]) {
    const contrast = ratio(foreground, background)
    assert(contrast >= minimum, `${palette.id}: ${name} ${contrast}`)
    report.contrasts.push({ palette: palette.id, name, ratio: Number(contrast.toFixed(2)), minimum })
  }
}
async function audit(name) {
  if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const result = await page.evaluate(async () => {
    const { violations, incomplete } = await window.axe.run(document, { runOnly: ["color-contrast"] })
    return {
      violations: violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, reason: n.failureSummary })) })),
      incomplete: incomplete.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })),
    }
  })
  report.audits.push({ name, ...result })
  assert.equal(result.violations.length, 0, `${name}: contraste; consultar results.json`)
}
async function applyPalette(palette) {
  await page.evaluate(css => {
    document.querySelector("#color-direction-preview")?.remove()
    const style = document.createElement("style")
    style.id = "color-direction-preview"; style.textContent = css; document.head.append(style)
  }, directionCSS(palette))
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}
async function clinicalColors() {
  return page.evaluate(() => {
    const priority = [...document.querySelectorAll("h3")].find(n => n.textContent === "Prioridad orientativa")?.parentElement
    const targets = [priority, ...document.querySelectorAll('[aria-label="Estado del diagnóstico 1"] label, .voice-finalize-bar .button-solid')].filter(Boolean)
    return targets.map(n => { const s = getComputedStyle(n); return [s.backgroundColor, s.color, parseFloat(s.borderWidth) ? s.borderColor : null] })
  })
}

try {
  const email = `palette-${randomUUID()}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(created.error); doctor = created.data.user.id
  assert.ifError((await admin.from("doctors").insert({ id: doctor, email, name: "Profesional de prueba visual", license_number: "PALETA" })).error)
  assert.ifError((await client.auth.signInWithPassword({ email, password })).error)
  const draft = randomUUID(), confirmed = randomUUID()
  const started = await rpc("voice_start", { p_operation: confirmed, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  const document = {
    ...emptyDocument(), reason: "Consulta de seguimiento · Caso ficticio",
    summary: "La paciente refiere mejoría desde el control anterior. Se revisan los antecedentes y la evolución de los síntomas.\nSe acuerda continuar el seguimiento y registrar cualquier cambio relevante.",
    findings: "Sin hallazgos adicionales registrados en este ejemplo.",
    diagnoses: [{ name: "Hipótesis de ejemplo", status: "provisional", basis: "Caso ficticio para comparar la presentación de la consulta." }],
    triage: { level: 3, rationale: "Clasificación ficticia para revisar la diferenciación de estados.", missing: [] },
    followUp: "Control según evolución.", doctorTreatment: "Indicaciones registradas por el profesional de prueba.",
  }
  await command(confirmed, { kind: "save", document }); await command(confirmed, { kind: "finalize", reviewed: true })
  await rpc("voice_start", { p_operation: draft, p_patient: started.patientId }); await command(draft, { kind: "save", document })
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman", reducedMotion: "reduce" })
  page.setDefaultTimeout(30000)
  page.on("pageerror", error => report.errors.push(error.message))
  await page.route("**/*", route => {
    if ([base, settings.API_URL].includes(new URL(route.request().url()).origin)) return route.continue()
    report.errors.push("Solicitud fuera del entorno local bloqueada")
    return route.abort()
  })
  await page.goto(`${base}/login`)
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
  await page.waitForURL(base + "/")
  await page.clock.setFixedTime(new Date())
  for (const scene of ["inicio", "consulta"]) {
    if (scene === "inicio") {
      await page.getByText("Lucía Ejemplo", { exact: true }).first().waitFor()
      await page.getByText("No hay seguimientos previstos para próximos días", { exact: true }).waitFor()
      await page.getByRole("link", { name: "Ver historial →", exact: true }).waitFor()
      await page.waitForFunction(() => ![...document.querySelectorAll('[role="status"]')].some(n => n.textContent.includes("Cargando")))
    } else {
      await page.goto(`${base}/consultations/${draft}`)
      await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
      await page.getByText("Borrador guardado", { exact: true }).waitFor()
    }
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 960 })
      await applyPalette(directions[0])
      const content = await page.locator("body").innerText()
      const semantic = scene === "consulta" ? await clinicalColors() : null
      for (const palette of directions) {
        await applyPalette(palette)
        await page.evaluate(async () => { window.scrollTo(0, 0); await document.fonts.ready })
        await page.mouse.move(0, 0)
        assert.equal(await page.locator("body").innerText(), content, "Mismo contenido para todas las propuestas")
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${palette.id}/${scene}/${width}: overflow`)
        if (semantic) assert.deepEqual(await clinicalColors(), semantic, "Prioridad, diagnósticos y confirmación conservan sus colores")
        const name = `${palette.id}-${scene}-${width}`
        await page.screenshot({ path: `${out}/${name}.png`, animations: "disabled" })
        await page.screenshot({ path: `${out}/${name}-completa.png`, fullPage: true, animations: "disabled" })
        report.captures.push(name)
        await audit(name)
        if (palette.id !== "actual" && scene === "inicio" && width === 1440) {
          const action = page.locator(".page-banner .button-solid").first()
          const background = await action.evaluate(n => getComputedStyle(n).backgroundColor)
          await action.hover()
          await page.waitForFunction(({ element, background }) => getComputedStyle(element).backgroundColor !== background, { element: await action.elementHandle(), background })
          await page.keyboard.press("Tab")
          await action.focus()
          assert(await action.evaluate(n => n.matches(":focus-visible") && parseFloat(getComputedStyle(n).outlineWidth) >= 2), "Foco visible del botón principal")
          await page.screenshot({ path: `${out}/${palette.id}-foco.png`, animations: "disabled" })
          await action.evaluate(n => n.blur())
          await page.mouse.move(0, 0)
          report.interactions.push(`${palette.id}: hover y foco visibles`)
        }
      }
      for (const palette of directions.slice(1)) {
        await page.setViewportSize({ width: 320, height: 740 })
        await applyPalette(palette)
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${palette.id}/${scene}: overflow a 320`)
      }
    }
  }
  fs.writeFileSync(`${out}/index.html`, renderColorGallery())
  fs.writeFileSync(`${out}/palettes.json`, JSON.stringify(directions, null, 2) + "\n")
  await page.unroute("**/*")
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.goto(pathToFileURL(path.resolve(out, "index.html")).href)
  for (const palette of directions) {
    await page.locator(`input[name="palette"][value="${palette.id}"]`).check()
    for (const scene of ["inicio", "consulta"]) {
      await page.locator(`input[name="screen"][value="${scene}"]`).check()
      for (const width of ["1440", "390"]) {
        await page.locator("#device").selectOption(width)
        assert.equal(await page.locator("#preview").getAttribute("src"), `${palette.id}-${scene}-${width}.png`)
        await page.waitForFunction(() => [...document.images].every(n => n.complete && n.naturalWidth > 0))
      }
    }
  }
  await page.locator('input[name="palette"][value="petroleo"]').check()
  await page.locator('input[name="screen"][value="inicio"]').check()
  await page.locator("#device").selectOption("1440")
  await page.locator("#compare").check()
  assert(await page.locator("#before").isVisible())
  await page.reload()
  assert(await page.locator("#before").isVisible(), "La URL conserva la comparación")
  assert.equal(await page.locator('input[name="palette"]:checked').inputValue(), "petroleo")
  await audit("galeria-escritorio")
  await page.screenshot({ path: `${out}/galeria-comparacion.png`, fullPage: true })
  await page.locator("#compare").uncheck()
  await page.locator('input[name="palette"][value="azul"]').check()
  await page.screenshot({ path: `${out}/galeria.png`, fullPage: true })
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.locator("#device").selectOption("390")
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Galería: overflow a ${width}`)
    await audit(`galeria-${width}`)
  }
  report.interactions.push("Galería: 16 combinaciones, imágenes completas, comparación, URL restaurable y móvil a 320 px")
  assert.deepEqual(report.errors, [])
  report.passed = true
  if (fs.existsSync(`${out}/fallo.png`)) fs.unlinkSync(`${out}/fallo.png`)
  console.log(`Galería: ${out}/index.html · ${report.captures.length} vistas · ${report.audits.length} auditorías`)
} catch (error) {
  if (page) await page.screenshot({ path: `${out}/fallo.png` }).catch(() => {})
  throw error
} finally {
  if (browser) await browser.close()
  if (doctor) {
    sql(`begin; select set_config('request.jwt.claim.sub','${doctor}',true); delete from consultations where doctor_id='${doctor}'; delete from patient_registration_attempts where doctor_id='${doctor}'; delete from patients where doctor_id='${doctor}'; delete from audit_logs where actor_id='${doctor}'; delete from doctors where id='${doctor}'; commit;`)
    assert.ifError((await admin.auth.admin.deleteUser(doctor)).error)
  }
  await client.auth.signOut()
  fs.writeFileSync(`${out}/results.json`, JSON.stringify(report, null, 2) + "\n")
}
