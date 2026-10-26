// CU-10 en navegador: escala de sobrecarga del cuidador (Zarit) de punta a punta. Build local
// 127.0.0.1:3125 y Supabase local; fixtures ficticias nuevas. Ítems con el texto oficial de la versión española (CU-11).
// Uso: node scripts/check-care-zarit-browser.mjs [--out=docs/cuidador/evidence/cu-10/escala]
import fs from "node:fs"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createFixtures } from "./lib/care-feedback-local.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(/^http:\/\/127\.0\.0\.1:312[56]$/.test(base), "Solo el servidor local de cuidado")
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-10/escala"
fs.mkdirSync(out, { recursive: true })
// C-08 fuera de la escala: Bienestar y su perfil siguen sin puntajes ni semáforos.
const FORBIDDEN = /adherencia|racha de|d[ií]as seguidos|(?<!sin )puntaje|\bscore\b|\/ ?100\b|\d+ ?%|subió \d+ puntos|lo que notamos|tus indicadores|🔴|🟡|🟢|\d+ de 88/i
const f = await createFixtures()
// Las tablas privadas no tienen permisos ni para service_role: se leen con psql sobre la base local.
const sql = (q) => {
  const r = spawnSync("psql", ["postgresql://postgres:postgres@127.0.0.1:55322/postgres", "-X", "-At", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const perfilDe = () => JSON.parse(sql(`select coalesce((select data::text from public.care_personal_profiles where owner_id='${f.accounts.camila.id}'),'{}')`))
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
let browser
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })).violations.map((v) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })))
  audits.push({ page: label, width: page.viewportSize().width, violations: r })
  assert.deepEqual(r, [], `${label}: ${JSON.stringify(r)}`)
}
async function shots(page, name) {
  const start = page.viewportSize()
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 })
    await page.waitForTimeout(350)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name} desborda a ${width}`)
    await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150)
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true })
    if (width !== 320) await axe(page, name)
  }
  await page.setViewportSize(start)
}
async function login(page, account) {
  await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts[account].email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts[account].password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
}
const OPC = ["Nunca", "Rara vez", "Algunas veces", "Bastantes veces", "Casi siempre"]
async function responder(page, desde, valores) {
  for (let i = desde; i < valores.length; i++) {
    await page.getByText(`Pregunta ${i + 1} de 22`, { exact: true }).waitFor()
    await page.getByRole("radio", { name: OPC[valores[i]], exact: true }).check()
    await page.getByRole("button", { name: i === 21 ? "Ver mi resultado" : "Siguiente" }).click()
  }
}
async function empezar(page) {
  await page.goto(`${base}/cuidado/bienestar/sobrecarga`)
  const nueva = page.getByRole("button", { name: "Empezar de nuevo" })
  const empezar = page.getByRole("button", { name: "Empezar", exact: true })
  await nueva.or(empezar).first().waitFor()
  await (await nueva.count() ? nueva : empezar).click()
  await page.getByRole("checkbox", { name: /Acepto que Bata Gris guarde mis respuestas/ }).check()
  await page.getByRole("button", { name: "Seguir" }).click()
}
const filas = async () => JSON.parse(sql(`select coalesce(json_agg(json_build_object('total',total,'level',level,'profile',profile,'consent',consent,'answers',answers) order by taken_at),'[]') from public.care_burden_assessments where owner_id='${f.accounts.camila.id}'`))
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block" })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  if (process.env.ZB_DEBUG) page.on("response", async (r) => r.url().includes("/api/care/profile") && r.request().method() === "PUT" && console.log("PUT", r.status(), (await r.text().catch(() => "")).slice(0, 120), (r.request().postData() || "").match(/"respuestas":\[[^\]]*\]/)?.[0]))
  await login(page, "camila")
  // País para los recursos de apoyo del resultado.
  await page.goto(`${base}/cuidado/perfil`)
  await page.getByRole("button", { name: "Continuar" }).and(page.locator(":enabled")).waitFor()
  await page.getByLabel("País de residencia").selectOption("Argentina")
  await page.getByRole("button", { name: "Continuar" }).click()
  await page.getByRole("button", { name: "Guardar", exact: true }).click()
  await page.waitForURL((u) => u.pathname === "/cuidado")

  // 1. La escala reemplaza a «Cómo te afecta cuidar»; Bienestar sigue sin puntajes.
  await page.goto(`${base}/cuidado/bienestar/perfil`)
  await page.getByRole("region", { name: "Escala de sobrecarga" }).waitFor()
  assert.equal(await page.getByText("Cómo te afecta cuidar").count(), 0)
  assert.doesNotMatch(await page.locator("main").innerText(), FORBIDDEN)
  await page.getByRole("region", { name: "Escala de sobrecarga" }).getByRole("link", { name: "Empezar" }).click()
  await page.waitForURL((u) => u.pathname === "/cuidado/bienestar/sobrecarga")
  await page.getByText("Este cuestionario es orientativo y no reemplaza una evaluación profesional.").waitFor()
  await page.getByText("Te lleva unos 5 minutos.").waitFor()
  await shots(page, "escala-intro")
  ok("La escala está en «Mi perfil de bienestar» en lugar de la tarjeta de 4 preguntas; intro con duración y aviso orientativo")

  // 2. Consentimiento obligatorio; no avanza sin responder; barra de progreso.
  await page.getByRole("button", { name: "Empezar", exact: true }).click()
  await page.getByRole("button", { name: "Seguir" }).click()
  await page.getByRole("alert").filter({ hasText: "Para seguir, marcá la casilla." }).waitFor()
  await shots(page, "escala-consentimiento")
  await page.getByRole("checkbox", { name: /Acepto que Bata Gris guarde mis respuestas/ }).check()
  await page.getByRole("button", { name: "Seguir" }).click()
  await page.getByText("Pregunta 1 de 22", { exact: true }).waitFor()
  assert.equal(await page.getByRole("progressbar").getAttribute("aria-valuenow"), "1")
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), "H2", "El foco va a la pregunta")
  // CU-11: la pregunta muestra el texto oficial, sin «pendiente de licencia».
  await page.getByRole("heading", { level: 2, name: "¿Piensa que su familiar le pide más ayuda de la que realmente necesita?" }).waitFor()
  assert.doesNotMatch(await page.locator("main").innerText(), /licencia|pendiente/i)
  await page.getByRole("button", { name: "Siguiente" }).click()
  await page.getByRole("alert").filter({ hasText: "Elegí una respuesta para seguir." }).waitFor()
  for (const o of OPC) await page.getByRole("radio", { name: o, exact: true }).waitFor()
  await shots(page, "escala-pregunta")
  ok("Consentimiento obligatorio; una pregunta por pantalla con «Pregunta 1 de 22», barra de progreso, opciones de 0 a 4 y sin avanzar sin responder")

  // 3. Avance guardado en la cuenta: salir y retomar.
  const leve = [...Array(10).fill(2), ...Array(8).fill(1), ...Array(4).fill(0)] // ejemplo de la CEO: 28
  await responder(page, 0, leve.slice(0, 5))
  await page.getByText("Pregunta 6 de 22", { exact: true }).waitFor()
  // Cada respuesta se guarda en la cuenta: se espera a que la quinta esté en la base antes de salir.
  for (let t = 0; t < 50; t++) {
    if (perfilDe().zaritBorrador?.respuestas?.[4] === 2) break
    assert(t < 49, "La quinta respuesta no llegó a la base")
    await page.waitForTimeout(100)
  }
  await page.goto(`${base}/cuidado/bienestar`)
  await page.getByRole("region", { name: "Escala de sobrecarga" }).getByText("Tenés una sin terminar.").waitFor()
  await page.goto(`${base}/cuidado/bienestar/sobrecarga`)
  await page.getByRole("button", { name: "Continuar donde dejaste" }).click()
  await page.getByText("Pregunta 6 de 22", { exact: true }).waitFor()
  await page.getByRole("button", { name: "Atrás" }).click()
  assert(await page.getByRole("radio", { name: "Algunas veces", exact: true }).isChecked(), "La respuesta anterior se conserva")
  await page.getByRole("button", { name: "Siguiente" }).click()
  assert.equal(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage })).then((s) => /respuestas|zarit/i.test(s)), false, "Nada en el navegador")
  ok("Si sale a mitad, retoma desde la misma pregunta con sus respuestas; el avance vive en la cuenta, no en el navegador")

  // 4. Resultado leve (28): nivel con color e ícono, mensaje, recomendaciones, recordatorio.
  await responder(page, 5, leve)
  await page.getByRole("heading", { name: "Tu resultado" }).waitFor()
  await page.getByText("Sobrecarga leve", { exact: true }).waitFor()
  await page.getByText("28 de 88 puntos").waitFor()
  await page.getByText("Estás cargando bastante.").waitFor()
  await page.getByText(/Martín M, Salvadó I/).waitFor()
  assert.equal(await page.getByRole("link", { name: "Ver recursos de apoyo" }).count(), 0, "Leve: sin botón de recursos")
  await shots(page, "escala-resultado-leve")
  await page.getByRole("group", { name: "¿Querés que te recordemos repetirla?" }).getByRole("button", { name: "Cada mes" }).click()
  await page.getByRole("status").filter({ hasText: "Te lo vamos a recordar" }).waitFor()
  let rows = await filas()
  assert.equal(rows.length, 1); assert.equal(rows[0].total, 28); assert.equal(rows[0].level, "leve"); assert.equal(rows[0].profile, "es_martin_1996"); assert.equal(rows[0].consent, true); assert.deepEqual(rows[0].answers, leve)
  const perfil = perfilDe()
  assert.equal(perfil.zaritBorrador ?? null, null, "El borrador se borra al terminar"); assert.equal(perfil.zaritRecordatorioMeses, 1)
  ok("Ejemplo de la CEO (28): «Sobrecarga leve», mensaje e ideas de autocuidado, cita de los cortes; se guardan fecha, respuestas, total, nivel y perfil")

  // 5. Resultado intenso: mensaje empático, consultar a un profesional y recursos de apoyo del país.
  await empezar(page)
  await responder(page, 0, Array(22).fill(4))
  await page.getByText("Sobrecarga intensa", { exact: true }).waitFor()
  await page.getByText("88 de 88 puntos").waitFor()
  await page.getByText(/no tenés que hacerlo sola o solo/).waitFor()
  await page.getByText(/hablar con un profesional de salud/).waitFor()
  await page.getByRole("link", { name: "Ver recursos de apoyo" }).click()
  await page.getByRole("region", { name: "Recursos de apoyo en Argentina" }).getByRole("link", { name: "Llamar al 911" }).waitFor()
  assert.doesNotMatch(await page.locator("main").innerText(), /fallaste|grave/i)
  await shots(page, "escala-resultado-intensa")
  ok("Sobrecarga intensa: mensaje empático, recomendación de consultar a un profesional y botón a recursos de apoyo de su país")

  // 6. Historial con gráfico de evolución y tabla; recordatorio en «Tus recordatorios».
  await page.goto(`${base}/cuidado/bienestar/sobrecarga/historial`)
  await page.getByRole("region", { name: "Evolución de tu puntaje" }).waitFor()
  const puntos = page.getByRole("img", { name: /de 88/ })
  await puntos.nth(1).waitFor()
  assert.equal(await puntos.count(), 2)
  await puntos.first().focus()
  await page.locator("svg").getByText(/de 88 · /).waitFor()
  assert.equal(await page.getByRole("table").getByRole("row").count(), 3)
  await shots(page, "escala-historial")
  await page.goto(`${base}/cuidado/bienestar/perfil`)
  await page.getByRole("region", { name: "Tus recordatorios" }).getByText(/Escala de sobrecarga: te la recordamos el/).waitFor()
  assert.doesNotMatch(await page.locator("main").innerText(), FORBIDDEN, "C-08 fuera de la escala")
  await page.goto(`${base}/cuidado/bienestar`)
  assert.doesNotMatch(await page.locator("main").innerText(), FORBIDDEN, "C-08 en Hoy")
  ok("Historial con gráfico (puntos enfocables con tooltip) y tabla equivalente; recordatorio en la app; Bienestar sigue sin puntajes fuera de la escala")

  // 7. Privacidad: otra cuenta no ve nada; borrar historial borra de verdad.
  const otra = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })
  const op = await otra.newPage()
  await login(op, "alex")
  await op.goto(`${base}/cuidado/bienestar/sobrecarga/historial`)
  await op.getByText(/Todavía no hiciste la escala/).waitFor()
  assert.equal((await (await op.request.get(`${base}/api/care/burden`)).json()).items.length, 0)
  await otra.close()
  await page.goto(`${base}/cuidado/bienestar/sobrecarga/historial`)
  await page.getByRole("button", { name: "Borrar mi historial" }).click()
  const dlg = page.getByRole("alertdialog", { name: "¿Borrar todas tus evaluaciones?" })
  await dlg.getByText(/No se pueden recuperar/).waitFor()
  await dlg.getByRole("button", { name: "Sí, borrar todo" }).click()
  await page.getByText(/Todavía no hiciste la escala/).waitFor()
  rows = await filas()
  assert.equal(rows.length, 0, "Borrado real en la base")
  ok("Otra cuenta (incluso del mismo círculo) no ve evaluaciones ajenas; «Borrar mi historial» confirma y borra en la base")

  assert.deepEqual(errors, [], errors.join(" | "))
  await context.close()
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-zarit-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser?.close()
}
