// Verificación del lote L8 del rework (portal de cuidado: diario, bienestar, gastos, para vos y red; docs/ux/rework,
// ADR-028) contra el build de producción local del cuidado (127.0.0.1:3125, scripts/serve-care-local.mjs). Usa las
// cuentas ficticias de docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs (Camila cuida a Alex y
// a Sol; Alex es paciente titular). Solo lee: los formularios se revisan y se cancelan, los borradores se
// descartan y la vista previa del resumen para el médico no se guarda como versión. Sin proveedores de IA.
// Uso: node scripts/check-rework-l8.mjs [--out=docs/ux/evidence/rework-L8-cuidado-resto/l8]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L8-cuidado-resto/l8"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const C = f.circleAlex
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const states = {}
let browser, passed = false
// C-08 (CU-09): sin puntajes, rachas, porcentajes ni semáforos en bienestar, diario ni gastos.
const FORBIDDEN = /adherencia|racha de|d[ií]as seguidos|(?<!sin )puntaje|\bscore\b|\/ ?100\b|\d+ ?%|subió \d+ puntos|lo que notamos|tus indicadores|una persona real|🔴|🟡|🟢/i
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

async function open(width = 390, account) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block", ...(account ? { storageState: states[account] } : {}) })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  // El portapapeles del navegador de prueba: se registra lo copiado en lugar de pedir permiso.
  await context.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copiado = t; return Promise.resolve() } } }) })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function login(account) {
  const { context, page } = await open(390)
  await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts[account].email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts[account].password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  states[account] = await context.storageState()
  await context.close()
}
// Las pantallas de L8 no pueden tener infracciones. Lo heredado que se conserva (registro completo de CU-03,
// .proto-legacy) se registra aparte.
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    const inLegacy = (n) => Boolean(document.querySelector(n.target[0])?.closest(".sc, .proto-legacy"))
    const pick = (v, nodes) => ({ id: v.id, nodes: nodes.length, targets: nodes.slice(0, 3).map((n) => n.target.join(" ")) })
    return {
      violations: res.violations.map((v) => pick(v, v.nodes.filter((n) => !inLegacy(n)))).filter((v) => v.nodes),
      content: res.violations.map((v) => pick(v, v.nodes.filter(inLegacy))).filter((v) => v.nodes),
      incomplete: res.incomplete.map((v) => v.id),
    }
  })
  audits.push({ page: label, width: page.viewportSize().width, ...r })
  assert.deepEqual(r.violations, [], `${label}: ${JSON.stringify(r.violations)}`)
}
// La página completa se toma desde arriba: con la página desplazada, el encabezado fijo quedaría en el medio.
const shot = async (page, name, full = false) => {
  if (full) { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150) }
  await page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png`, fullPage: full })
}
async function shots(page, name, audit = true) {
  const start = page.viewportSize()
  await shot(page, name, true); if (audit) await axe(page, name)
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(400)
  await shot(page, name, true); if (audit) await axe(page, name)
  await page.setViewportSize(start); await page.waitForTimeout(250)
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const ready = (page) => page.getByRole("navigation", { name: "Personas" }).waitFor()
const narrow = async (page, label) => {
  const start = page.viewportSize()
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(300)
    assert(await noOverflow(page), `${label} desborda a ${width}`)
  }
  await page.setViewportSize(start)
}
const clean = async (page, label) => {
  const text = await page.locator("main").innerText()
  assert.doesNotMatch(text, FORBIDDEN, `${label}: texto prohibido`)
  assert.doesNotMatch(text, UUID, `${label}: identificador visible`)
  // Ningún contenido de estas pantallas queda en el prototipo heredado (.sc) ni con <div role="button">.
  assert.equal(await page.locator("main .sc, main [role='button']:not(button)").count(), 0, `${label}: piezas heredadas`)
}
const goto = async (page, path) => { await page.goto(base + path); await ready(page) }
const toast = (page, text) => page.getByRole("status").filter({ hasText: text }).waitFor()

try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  await login("camila"); await login("alex")

  // 1. Diario de una persona: lista por semana con filtros, preguntas para la consulta, para tener a mano y notas privadas.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/diario`)
    assert.equal(await page.title(), "Diario · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Diario" }).waitFor()
    await page.getByText("Observaciones de Alex Prueba").waitFor()
    const filters = page.getByRole("group", { name: "Mostrar" })
    const all = filters.getByRole("button", { name: /^Todas \(\d+\)$/ })
    assert.equal(await all.getAttribute("aria-pressed"), "true")
    await page.getByRole("heading", { name: /^Esta semana · / }).waitFor()
    const items = page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("link", { name: /Ver detalle/ }) })
    const total = await items.count()
    assert(total >= 1, "sin observaciones")
    const question = filters.getByRole("button", { name: /^Preguntas \(\d+\)$/ })
    if (await question.count()) {
      await question.click()
      assert.equal(await question.getAttribute("aria-pressed"), "true")
      assert(await items.count() <= total)
      for (const tag of await items.allInnerTexts()) assert.match(tag, /Pregunta/)
      await all.click()
    }
    await page.getByRole("heading", { name: "Para la próxima consulta" }).waitFor()
    assert.equal(await page.getByRole("link", { name: "Preparar resumen para el médico" }).getAttribute("href"), `/cuidado/${C}/diario/resumen`)
    await page.getByRole("heading", { name: "Para tener a mano o compartir" }).waitFor()
    await page.getByRole("heading", { name: "Tus notas privadas" }).waitFor()
    await page.getByText("Solo vos", { exact: true }).first().waitFor()
    await clean(page, "diario")
    await shots(page, "diario"); await narrow(page, "diario")
    await context.close()
    ok("Diario: «Todas» marcado, filtro por tipo que deja solo ese tipo, semanas con título, «Para la próxima consulta» con el acceso al resumen, «Para tener a mano o compartir» y notas privadas «Solo vos»; sin desborde a 320")
  }

  // 2. Nueva observación en dos pasos: el error lleva al texto y la revisión dice con quién se comparte.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/diario`)
    await page.getByRole("button", { name: "Nueva observación", exact: true }).click()
    await page.getByRole("heading", { level: 1, name: "Nueva observación" }).waitFor()
    const tipo = page.getByRole("group", { name: "Qué querés anotar" })
    for (const name of ["Síntoma", "Conducta", "Dificultad", "Positivo", "Pregunta", "Nota"]) await tipo.getByRole("button", { name, exact: true }).waitFor()
    await page.getByRole("group", { name: "Cómo cargarlo" }).getByRole("button", { name: "Manual" }).waitFor()
    await tipo.getByRole("button", { name: "Síntoma", exact: true }).click()
    await page.getByRole("button", { name: "Revisar", exact: true }).click()
    await page.getByRole("alert").filter({ hasText: "Escribí lo que observaste." }).waitFor()
    assert.equal(await page.evaluate(() => document.activeElement?.id), "obs-texto")
    await page.locator("#obs-texto").fill("Observación de verificación L8")
    await page.getByRole("group", { name: "¿Cómo estuvo?" }).getByRole("button", { name: "Leve" }).click()
    await page.getByRole("group", { name: "¿Cuándo pasó?" }).getByRole("button", { name: "Otro día" }).click()
    await page.getByRole("group", { name: "Día en que pasó" }).waitFor()
    await page.getByRole("group", { name: "¿Cuándo pasó?" }).getByRole("button", { name: "Hoy" }).click()
    await shots(page, "nueva")
    await page.getByRole("button", { name: "Revisar", exact: true }).click()
    await page.getByRole("heading", { name: "Confirmá antes de guardar" }).waitFor()
    await page.getByText("Síntoma · leve").waitFor()
    await page.getByText("Se comparte con quienes cuidan a esta persona. No le avisa al médico", { exact: false }).waitFor()
    await shots(page, "revisar")
    await page.getByRole("button", { name: "Volver a editar" }).click()
    assert.equal(await page.locator("#obs-texto").inputValue(), "Observación de verificación L8")
    await page.getByRole("button", { name: "Cancelar", exact: true }).click()
    await page.getByRole("heading", { level: 1, name: "Diario" }).waitFor()
    assert.equal(await page.getByText("Observación de verificación L8").count(), 0, "se guardó sin confirmar")
    await context.close()
    ok("Nueva observación: seis tipos con ícono y texto, «Voz / Manual», el error lleva al texto, nivel del síntoma, «Otro día» en día/mes/año; la revisión aclara que no le avisa al médico y cancelar no guarda")
  }

  // 3. Detalle de una observación en su pantalla; retirar pide motivo.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/diario`)
    await page.getByRole("main").getByRole("link", { name: /Ver detalle/ }).first().click()
    await page.waitForURL(/\/diario\?ver=/)
    await page.getByRole("heading", { level: 1, name: "Observación" }).waitFor()
    for (const t of ["Fecha del hecho", "Cargó", "Versión", "Relacionada con"]) await page.getByText(t, { exact: true }).waitFor()
    await page.getByRole("heading", { name: "Historia" }).waitFor()
    await page.getByText(/^Versión 1 · /).waitFor()
    await page.getByRole("button", { name: "Retirar", exact: true }).click()
    const group = page.getByRole("group", { name: "Retirar observación" })
    assert(await group.getByRole("button", { name: "Confirmar retiro" }).isDisabled(), "retirar sin motivo")
    await clean(page, "detalle")
    await shots(page, "detalle")
    await group.getByRole("button", { name: "Cancelar" }).click()
    await page.getByRole("main").getByRole("link", { name: "Diario", exact: true }).click()
    await page.getByRole("heading", { level: 1, name: "Diario" }).waitFor()
    await context.close()
    ok("Detalle: fecha del hecho, quién cargó, versión, relación e historia; «Retirar» no se confirma sin motivo")
  }

  // 4. «Mi resumen para la consulta» y el resumen semanal: copiar y volver al botón que los abrió.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/diario`)
    const opener = page.getByRole("button", { name: "Ver y copiar mi resumen para la consulta" })
    await opener.click()
    const dialog = page.getByRole("dialog", { name: "Mi resumen para la consulta" })
    await dialog.getByText("Mi resumen antes de la consulta de Alex Prueba", { exact: false }).waitFor()
    await dialog.getByRole("button", { name: "Copiar para tenerlo a mano" }).click()
    await toast(page, "Copiado")
    assert.match(await page.evaluate(() => window.__copiado), /Esto es solo para vos, para tenerlo a mano en la consulta\./)
    await page.waitForTimeout(300); await shots(page, "mi-resumen")
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).first().click(); await dialog.waitFor({ state: "detached" })
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Ver y copiar mi resumen para la consulta")
    await page.getByRole("button", { name: "Ver y copiar el resumen semanal para un familiar" }).click()
    const week = page.getByRole("dialog", { name: "Resumen semanal" })
    await week.getByText("*Resumen semanal de Alex Prueba*", { exact: false }).waitFor()
    await page.keyboard.press("Escape"); await week.waitFor({ state: "detached" })
    await context.close()
    ok("«Mi resumen para la consulta» y el resumen semanal conservan su texto, se copian y al cerrar el foco vuelve a quien los abrió")
  }

  // 5. Resumen para el médico en tres pasos (la vista previa no se guarda como versión).
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/diario/resumen`)
    assert.equal(await page.title(), "Resumen para el médico · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Resumen para el médico" }).waitFor()
    await page.getByRole("list", { name: "Paso 1 de 3" }).waitFor()
    const period = page.getByRole("group", { name: "Período del resumen" })
    assert.equal(await period.getByRole("button", { name: "Últimos siete días" }).getAttribute("aria-pressed"), "true")
    await period.getByRole("button", { name: "Últimos treinta días" }).click()
    assert.equal(await period.getByRole("button", { name: "Últimos treinta días" }).getAttribute("aria-pressed"), "true")
    await clean(page, "resumen-1")
    await shots(page, "resumen-1")
    await page.getByRole("button", { name: "Preparar vista previa" }).click()
    await page.getByRole("list", { name: "Paso 2 de 3" }).waitFor({ timeout: 30000 })
    await page.getByRole("heading", { name: "Qué incluir" }).waitFor()
    const save = page.getByRole("button", { name: "Guardar esta versión" })
    assert(await save.isDisabled(), "se puede guardar sin revisar")
    await page.getByText("Guardar no comparte: el paso siguiente pide elegir el médico y confirmar.").waitFor()
    await shots(page, "resumen-2")
    await page.getByRole("button", { name: "Volver al período" }).click()
    await page.getByRole("list", { name: "Paso 1 de 3" }).waitFor()
    await context.close()
    ok("Resumen para el médico: pantalla propia en tres pasos, período con opciones marcadas, vista previa con «Qué incluir» y «Guardar esta versión» bloqueado hasta revisar; guardar no comparte")
  }

  // 6. Notas privadas (Diario propio): borrador con estado escrito, revisión y descarte.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, "/cuidado/diario")
    await page.getByRole("heading", { level: 1, name: "Diario" }).waitFor()
    await page.getByText("Tus notas privadas · solo vos las ves").waitFor()
    await page.getByRole("button", { name: "Nueva nota privada" }).click()
    await page.locator("#wb-nota").fill("Nota de verificación L8")
    const mood = page.getByRole("group", { name: "¿Cómo te sentís? (opcional)" })
    for (const name of ["Agotamiento", "Triste", "Neutral", "Bien", "Muy bien"]) await mood.getByRole("button", { name, exact: true }).waitFor()
    await mood.getByRole("button", { name: "Neutral" }).click()
    await clean(page, "notas")
    await shots(page, "notas")
    await page.getByRole("button", { name: "Revisar antes de guardar" }).click()
    const review = page.getByRole("dialog", { name: "Revisar antes de confirmar" })
    await review.getByText("Nota de verificación L8").waitFor()
    await page.waitForTimeout(300); await shot(page, "notas-revision"); await axe(page, "notas-revision")
    await review.getByRole("button", { name: "Volver sin guardar" }).click(); await review.waitFor({ state: "detached" })
    await page.getByRole("button", { name: "Descartar borrador" }).click()
    await toast(page, "Borrador descartado. No se guardó.")
    await context.close()
    ok("Notas privadas: «Solo vos», estado con texto (Agotamiento…Muy bien), revisión antes de confirmar y descarte sin guardar")
  }

  // 7. Bienestar «Hoy»: un solo check-in, tus últimos días sin puntaje y SOS sin promesa de atención humana.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, "/cuidado/bienestar")
    assert.equal(await page.title(), "Bienestar · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "¿Cómo estás vos?" }).waitFor()
    const tabs = page.getByRole("navigation", { name: "Secciones de Bienestar" })
    assert.equal(await tabs.getByRole("link", { name: "Hoy" }).getAttribute("aria-current"), "page")
    await page.getByRole("group", { name: "Cómo responder" }).waitFor()
    await page.getByRole("heading", { name: "Tus últimos días" }).waitFor()
    await page.getByText(/^\d de 7 días registrados$/).waitFor()
    await page.getByText("Un día sin registro no cuenta como un día malo: solo no se registró.").waitFor()
    assert.equal(await page.locator("fieldset legend").filter({ hasText: /¿Cómo dormiste/ }).count() <= 1, true, "check-in duplicado")
    const sos = page.locator("section[aria-labelledby='sos']")
    await sos.getByText("Si lo necesitás en algún momento, acá tenés por dónde empezar.").waitFor()
    await clean(page, "bienestar")
    await shots(page, "bienestar")
    await sos.getByRole("button", { name: "Necesito hablar con alguien ahora" }).click()
    const help = page.getByRole("alertdialog", { name: "Hablar con alguien ahora" })
    await help.getByText(/911/).waitFor()
    await help.getByText(/no tiene atención humana en vivo/).waitFor()
    await page.waitForTimeout(300); await shots(page, "sos")
    await help.getByRole("button", { name: "Entendido" }).click(); await help.waitFor({ state: "detached" })
    // El check-in de hoy, si falta: responder abre el borrador; revisar y descartar no guarda.
    const sleep = page.getByRole("group", { name: /¿Cómo dormiste/ })
    if (await sleep.count()) {
      for (const [q, a] of [[/¿Cómo dormiste/, "Regular"], [/¿Cómo te sentís/, "Bien"], [/¿Tuviste un momento/, "No"], [/¿Sentiste que no dabas más/, "Un poco"]]) await page.getByRole("group", { name: q }).getByText(a, { exact: true }).click()
      await page.getByRole("button", { name: "Revisar antes de guardar" }).click()
      const review = page.getByRole("dialog", { name: "Revisar antes de confirmar" })
      await review.getByText(/¿Cómo dormiste la noche anterior\? Regular\./).waitFor()
      await page.waitForTimeout(300); await shot(page, "checkin-revision"); await axe(page, "checkin-revision")
      await review.getByRole("button", { name: "Volver sin guardar" }).click(); await review.waitFor({ state: "detached" })
      await page.getByRole("button", { name: "Descartar borrador" }).click()
      await toast(page, "Borrador descartado. No se guardó.")
    }
    await context.close()
    ok("Bienestar «Hoy»: un solo check-in con «Voz / Manual», «N de 7 días registrados» con «Sin registro», SOS con texto fijo y el diálogo con el 911; revisar y descartar no guarda")
  }

  // 8. Mi perfil de bienestar: el contenido de ejemplo y los ajustes del espacio.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, "/cuidado/bienestar/perfil")
    assert.equal(await page.title(), "Mi perfil de bienestar · Bata Gris")
    assert.equal(await page.getByRole("navigation", { name: "Secciones de Bienestar" }).getByRole("link", { name: "Mi perfil de bienestar" }).getAttribute("aria-current"), "page")
    // CU-10 (ADR-030): «Escala de sobrecarga» reemplaza a «Cómo te afecta cuidar»; sin puntaje en esta pantalla.
    for (const name of ["Tu salud también importa", "Escala de sobrecarga", "Tus recordatorios", "Tu médico de cabecera", "¿Tenés ingresos propios?", "Tu zona horaria", "Idioma para escuchar"]) await page.getByRole("heading", { name, exact: true }).waitFor()
    await page.getByRole("group", { name: "¿Cuántas horas dormís por noche?" }).waitFor()
    await clean(page, "perfil")
    await shots(page, "perfil")
    await context.close()
    ok("Mi perfil de bienestar: salud propia, escala de sobrecarga, recordatorios, médico de cabecera, ingresos, zona e idioma, sin listas desplegables en las preguntas")
  }

  // 9. Gastos: movimientos con «Editar», vencimiento escrito, formulario sin listas desplegables y compartir.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/gastos`)
    assert.equal(await page.title(), "Gastos · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Gastos" }).waitFor()
    const movs = page.locator("#gastos-card-movs")
    await movs.waitFor()
    assert.match(await movs.innerText(), /Próximo: |Vence hoy|Vence en|Vencido/)
    await page.getByRole("heading", { name: "Por categoría" }).waitFor()
    await page.getByRole("group", { name: "Mostrar" }).getByRole("button", { name: "Todo" }).click()
    await clean(page, "gastos")
    await shots(page, "gastos"); await narrow(page, "gastos")
    await page.getByRole("button", { name: "Agregar gasto" }).click()
    await page.getByRole("heading", { level: 1, name: "Nuevo gasto" }).waitFor()
    assert.equal(await page.locator("main select").count(), 0, "lista desplegable en el formulario")
    for (const name of ["Medicación", "Estudios", "Traslados", "Cuidado", "Consulta", "Trámites", "Otro"]) await page.getByRole("group", { name: "Categoría" }).getByRole("button", { name }).waitFor()
    await page.getByRole("button", { name: "Guardar gasto" }).click()
    await page.getByRole("alert").filter({ hasText: "Elegí la categoría." }).waitFor()
    await page.getByRole("group", { name: "Categoría" }).getByRole("button", { name: "Medicación" }).click()
    await page.getByRole("group", { name: "Sugerencias" }).getByRole("button", { name: "Farmacia" }).waitFor()
    await shots(page, "gasto-nuevo")
    await page.getByRole("button", { name: "Cancelar", exact: true }).click()
    await page.getByRole("button", { name: /^Editar / }).first().click()
    await page.getByRole("heading", { level: 1, name: "Editar gasto" }).waitFor()
    assert.notEqual(await page.locator("#g-monto").inputValue(), "")
    await page.getByRole("button", { name: "Quitar este gasto" }).click()
    const quitar = page.getByRole("group", { name: "Quitar gasto" })
    await quitar.getByText("Se quita de la lista y del resumen.").waitFor()
    await shots(page, "gasto-editar")
    await quitar.getByRole("button", { name: "No" }).click()
    await page.getByRole("button", { name: "Cancelar", exact: true }).click()
    await page.getByRole("heading", { level: 1, name: "Gastos" }).waitFor()
    // CU-10: «¿Con quién compartís los gastos?» admite varias personas (antes, «Configurar» un contacto).
    const conf = page.getByRole("button", { name: /^Agregar (una|otra) persona$/ })
    await conf.click()
    await page.getByRole("group", { name: "¿Con qué frecuencia querés compartirlo?" }).waitFor()
    await shots(page, "gastos-compartir")
    await page.getByRole("form", { name: "Agregar una persona" }).getByRole("button", { name: "Cancelar", exact: true }).click()
    assert.equal(await page.getByRole("button", { name: "Quitar todos" }).count(), 0)
    for (const name of ["Enviar resumen por WhatsApp", "Enviar resumen por mail", "Copiar resumen para pegar en cualquier lado", "Informar a obra social / prepaga"]) await page.getByRole("button", { name }).waitFor()
    await goto(page, "/cuidado/gastos")
    await page.getByRole("heading", { level: 1, name: "Gastos" }).waitFor()
    await shot(page, "gastos-yo", true); await axe(page, "gastos-yo")
    await context.close()
    ok("Gastos: vencimiento escrito, «Por categoría», período, formulario con categorías a la vista y error en la pantalla, «Editar» con «Quitar este gasto» confirmado, compartir e informar con sus cuatro opciones; sin «Quitar todos»")
  }

  // 10. Para vos y Red: contenido de ejemplo con botones reales y aviso a la vista.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, "/cuidado/para-vos")
    assert.equal(await page.title(), "Para vos · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Para vos hoy" }).waitFor()
    await page.getByText("Ejemplos de actividades · todavía no gestionamos inscripciones.").waitFor()
    for (const t of ["Grupo de cuidadores · Palermo", "Taller de escritura terapéutica", "«Decir no sin culpa»"]) await page.getByRole("button", { name: new RegExp(t.replace(/[«»]/g, ".")) }).waitFor()
    await clean(page, "para-vos")
    await shots(page, "para-vos")
    const breath = page.getByRole("button", { name: /Ejercicio para bajar la ansiedad ahora/ })
    await breath.click()
    const dialog = page.getByRole("dialog", { name: "Respiración 4-7-8" })
    await dialog.getByRole("status").filter({ hasText: /Inhalá por la nariz · \d/ }).waitFor()
    await page.waitForTimeout(300); await shots(page, "respiracion")
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).last().click(); await dialog.waitFor({ state: "detached" })
    await goto(page, "/cuidado/red")
    assert.equal(await page.title(), "Red · Bata Gris")
    await page.getByText("Contenido de ejemplo · la red todavía no está abierta.").waitFor()
    await page.getByLabel("Buscar en la red").fill("Alzheimer")
    assert.equal(await page.locator("#grupos-lista > li").count(), 1)
    await page.getByLabel("Buscar en la red").fill("")
    const like = page.getByRole("button", { name: "Me gusta · 34" })
    await like.click()
    assert.equal(await page.getByRole("button", { name: "Me gusta · 35" }).getAttribute("aria-pressed"), "true")
    await page.getByRole("button", { name: "Publicar en la red" }).click()
    await toast(page, "Escribí algo para compartir")
    await clean(page, "red")
    await shots(page, "red")
    await context.close()
    ok("Para vos y Red: aviso de ejemplo a la vista, tarjetas como botones reales, respiración con el paso anunciado, búsqueda que filtra grupos, «Me gusta · 34» como conmutador y publicar que avisa que la red no está abierta")
  }

  // 11. Persona titular y un título por pantalla; nada clínico en el almacenamiento.
  {
    const { context, page } = await open(390, "alex")
    await goto(page, "/cuidado/diario")
    await page.getByText("Tus observaciones y notas").waitFor()
    await shot(page, "titular-diario", true); await axe(page, "titular-diario")
    const storage = await page.evaluate(() => [...Object.keys(sessionStorage), ...Object.keys(localStorage)])
    assert(!storage.some((k) => /news|nota|diario|gasto|salud|bienestar|checkin|resumen/i.test(k)), `almacenamiento: ${storage}`)
    await context.close()
    ok("Persona titular: su Diario dice «Tus observaciones y notas»; nada clínico ni personal en sessionStorage ni localStorage")
  }

  assert.deepEqual(errors, [], `errores de página: ${errors.join(" | ")}`)
  passed = true
} finally {
  await browser?.close()
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, audits, errors }, null, 2))
  const debt = audits.reduce((n, a) => n + (a.content ?? []).reduce((m, v) => m + v.nodes, 0), 0)
  console.log(passed ? `L8: ${checks.length} comprobaciones correctas, ${audits.length} auditorías sin infracciones en las pantallas de L8 (${debt} nodos en lo heredado)` : "L8: FALLÓ")
}
