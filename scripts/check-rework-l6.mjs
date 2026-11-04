// Verificación del lote L6 del rework (portal de cuidado: marco y acceso; docs/ux/rework, ADR-028) contra el
// build de producción local del cuidado (127.0.0.1:3125, scripts/serve-care-local.mjs). Usa las cuentas
// ficticias de docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs (Camila cuida a Alex y a
// Sol; Alex es paciente titular; el médico no tiene accesos de cuidado). Solo lee: no crea cuentas, no acepta
// la invitación pendiente ni guarda el perfil. Sin proveedores de IA.
// Uso: node scripts/check-rework-l6.mjs [--out=docs/ux/evidence/rework-L6-cuidado-sistema/l6]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L6-cuidado-sistema/l6"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const states = {}
let browser, passed = false

async function open(width = 390, account) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block", ...(account ? { storageState: states[account] } : {}) })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function login(account) {
  const { context, page } = await open(390)
  await page.goto(`${base}/login?care=1&modo=ingresar`)
  await page.getByLabel("Tu email", { exact: true }).fill(f.accounts[account].email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts[account].password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  states[account] = await context.storageState()
  await context.close()
}
// En las pantallas del portal, el contenido (.sc) se rediseña en L7 y L8: sus infracciones se registran
// aparte y no frenan este lote; el marco y las pantallas de acceso no pueden tener ninguna.
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    const inContent = (n) => Boolean(document.querySelector(n.target[0])?.closest(".sc"))
    const pick = (v, nodes) => ({ id: v.id, nodes: nodes.length, targets: nodes.slice(0, 3).map((n) => n.target.join(" ")) })
    return {
      violations: res.violations.map((v) => pick(v, v.nodes.filter((n) => !inContent(n)))).filter((v) => v.nodes),
      content: res.violations.map((v) => pick(v, v.nodes.filter(inContent))).filter((v) => v.nodes),
      incomplete: res.incomplete.map((v) => v.id),
    }
  })
  audits.push({ page: label, width: page.viewportSize().width, ...r })
  assert.deepEqual(r.violations, [], `${label}: ${JSON.stringify(r.violations)}`)
}
const shot = (page, name, full = false) => page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png`, fullPage: full })
// Misma escena a 390 y a 1440 (para la comparación con la maqueta) y vuelta al ancho de partida.
async function shots(page, name) {
  const start = page.viewportSize()
  await shot(page, name)
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(350); await shot(page, name)
  await page.setViewportSize(start); await page.waitForTimeout(200)
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const ready = (page) => page.getByRole("navigation", { name: "Personas" }).waitFor()
const narrow = async (page, label) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(300)
    assert(await noOverflow(page), `${label} desborda a ${width}`)
  }
}
// Comprobación del marco visible mientras se navega dentro de la cuenta (Bienestar conserva la de su
// espacio privado, CU-09, con su propio esqueleto).
const watchLoading = (page) => page.evaluate(() => {
  window.__cargas = 0
  new MutationObserver(() => { if (/Comprobando tu acceso|Cargando tu espacio…/.test(document.body.innerText)) window.__cargas++ }).observe(document.body, { subtree: true, childList: true, characterData: true })
})

try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  await login("camila"); await login("alex"); await login("doctor")

  // 1. Marco en el celular: personas arriba con nombre, cinco destinos abajo y sin pastillas flotantes.
  {
    const { context, page } = await open(390, "camila")
    await page.goto(`${base}/cuidado/${f.circleAlex}`); await ready(page)
    assert.equal(await page.title(), "Inicio · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Alex Prueba" }).waitFor()
    const people = page.getByRole("navigation", { name: "Personas" })
    assert.deepEqual(await people.getByRole("link").allInnerTexts(), ["Yo", "Alex", "Sol", "Sumar"])
    assert.equal(await people.getByRole("link", { name: "Alex Prueba (estás viendo)" }).getAttribute("aria-current"), "page")
    const bar = page.getByRole("navigation", { name: "Principal" }).filter({ visible: true })
    // C1 (ADR-037): «Hoy» entra en la barra y «Bienestar» pasa a «Más».
    assert.deepEqual((await bar.locator("a, button").allInnerTexts()).map((t) => t.trim()), ["Inicio", "Hoy", "Diario", "Gastos", "Más"])
    for (const box of await bar.locator("a, button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) assert(box >= 44, `destino de ${box}px`)
    for (const box of await people.getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) assert(box >= 44, `persona de ${box}px`)
    assert.equal(await page.getByText(/pantalla anterior|🚪 salir|ir al trabajo/).count(), 0)
    assert.equal(await page.locator("main").count(), 1)
    await shots(page, "circulo"); await axe(page, "marco-circulo")
    await narrow(page, "marco")
    await context.close()
    ok("Marco móvil: personas arriba con nombre y «estás viendo», cinco destinos de 44 px o más, una sola región principal y sin pastillas flotantes")
  }

  // 2. Escritorio: columna con los destinos, lo de «Más», ir al trabajo no aplica y Salir.
  {
    const { context, page } = await open(1440, "camila")
    await page.goto(`${base}/cuidado`); await ready(page)
    const rail = page.getByRole("complementary", { name: "Menú del portal" })
    // L9: «Mi perfil» lleva el nombre de la cuenta debajo.
    for (const name of ["Inicio", "Diario", "Gastos", "Bienestar", "Para vos", "Red", "Sumar a otra persona"]) await rail.getByRole("link", { name, exact: true }).waitFor()
    await rail.getByRole("link", { name: /^Mi perfil/ }).waitFor()
    await rail.getByRole("button", { name: "Salir" }).waitFor()
    // L9: en escritorio el menú se arma con «Lo tuyo» (o «Lo de …») y «Tu espacio»; la barra «Principal» es del celular.
    assert.equal(await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).count(), 0)
    await rail.getByRole("navigation", { name: "Lo tuyo" }).waitFor(); await rail.getByRole("navigation", { name: "Tu espacio" }).waitFor()
    await page.getByRole("heading", { level: 1, name: "Hola, Camila" }).waitFor()
    assert.equal(await page.getByRole("link", { name: "Yo (estás viendo)" }).getAttribute("aria-current"), "page")
    await shot(page, "yo"); await axe(page, "marco-yo")
    await context.close()
    ok("Escritorio: columna con Inicio, Diario, Gastos, Bienestar, Para vos, Red, Mi perfil, Sumar y Salir; «Yo» marcado")
  }

  // 3. Navegación dentro de la cuenta: sin recarga ni «Comprobando…», aviso «Viendo a…» y la persona se conserva.
  {
    const { context, page } = await open(390, "camila")
    await page.goto(`${base}/cuidado/${f.circleAlex}`); await ready(page)
    await page.evaluate(() => { window.__marca = 1 }); await watchLoading(page)
    await page.getByRole("link", { name: /^Sol Prueba/ }).click()
    await page.waitForURL(new RegExp(`/cuidado/${f.circleSol}$`))
    await page.getByRole("status").filter({ hasText: "Viendo a Sol Prueba" }).waitFor()
    await page.getByRole("heading", { level: 1, name: "Sol Prueba" }).waitFor()
    const bar = page.getByRole("navigation", { name: "Principal" }).filter({ visible: true })
    await bar.getByRole("link", { name: "Diario" }).click(); await page.waitForURL(new RegExp(`/cuidado/${f.circleSol}/diario$`))
    await page.getByRole("heading", { level: 1, name: "Diario" }).waitFor()
    await bar.getByRole("link", { name: "Hoy" }).click(); await page.waitForURL(/\/cuidado\/hoy$/)
    await bar.getByRole("link", { name: "Inicio" }).click(); await page.waitForURL(new RegExp(`/cuidado/${f.circleSol}$`))
    await page.getByRole("heading", { level: 1, name: "Sol Prueba" }).waitFor()
    assert.equal(await page.evaluate(() => window.__marca), 1, "hubo recarga completa")
    assert.equal(await page.evaluate(() => window.__cargas), 0, "se mostró «Comprobando…» al navegar")
    const storage = await page.evaluate(() => [...Object.keys(sessionStorage), ...Object.keys(localStorage)])
    assert(!storage.some((k) => /viendo|news|instruc|diario|gasto|salud/i.test(k)), `almacenamiento: ${storage}`)
    await context.close()
    ok("Navegación sin recarga: cambiar de persona y de destino no muestra «Comprobando…», avisa «Viendo a Sol Prueba» y vuelve a la última persona desde «Hoy»; nada clínico en el almacenamiento")
  }

  // 4. «Más» y salir: hoja con el resto, confirmación de cierre de sesión.
  {
    const { context, page } = await open(390, "camila")
    await page.goto(`${base}/cuidado/${f.circleAlex}`); await ready(page)
    await page.getByRole("button", { name: "Más" }).click()
    const sheet = page.getByRole("dialog", { name: "Camila Prueba" })
    for (const name of ["Para vos", "Red", "Mi perfil", "Sumar a otra persona"]) await sheet.getByRole("link", { name: new RegExp(`^${name}`) }).waitFor()
    await sheet.getByText("Cuida a Alex y a Sol").waitFor()
    await page.waitForTimeout(400); await shot(page, "mas"); await axe(page, "mas")
    await page.keyboard.press("Escape"); await sheet.waitFor({ state: "detached" })
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Más")
    await page.getByRole("button", { name: "Más" }).click()
    await sheet.getByRole("button", { name: "Salir" }).click()
    const confirm = page.getByRole("alertdialog", { name: "Vas a cerrar sesión" })
    await confirm.getByRole("button", { name: "Cerrar sesión" }).waitFor()
    await page.waitForTimeout(300); await shots(page, "salir"); await axe(page, "salir")
    await confirm.getByRole("button", { name: "Cancelar" }).click(); await confirm.waitFor({ state: "detached" })
    await page.waitForTimeout(200)
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Más", "el foco no volvió a «Más»")
    assert(page.url().includes("/cuidado/"))
    await context.close()
    ok("«Más»: hoja con Para vos, Red, Mi perfil y Sumar; Escape devuelve el foco a «Más»; Salir pide confirmar y Cancelar no cierra la sesión y vuelve a «Más»")
  }

  // 5. CU-02: sin conexión se oculta y bloquea; al volver se comprueba de nuevo. Un círculo revocado vuelve al inicio.
  {
    const { context, page } = await open(390, "camila")
    await page.goto(`${base}/cuidado/${f.circleAlex}`); await ready(page)
    await context.setOffline(true)
    await page.getByRole("alert").filter({ hasText: "No pudimos comprobar tu acceso." }).waitFor()
    assert.equal(await page.getByRole("heading", { level: 1, name: "Alex Prueba" }).count(), 0, "el contenido sigue visible sin conexión")
    // Desde L7 el inicio es un hub propio (sin #sc-inicio): se comprueba que el contenido del círculo quede inerte.
    assert.equal(await page.locator("[inert]").filter({ has: page.getByRole("heading", { level: 1, name: "Alex Prueba", includeHidden: true }) }).count(), 1)
    await shots(page, "sin-conexion"); await axe(page, "sin-conexion")
    await context.setOffline(false)
    await page.getByRole("button", { name: "Reintentar" }).click().catch(() => {})
    await page.getByRole("heading", { level: 1, name: "Alex Prueba" }).waitFor()
    // Primera carga lenta: esqueleto con estado, nunca datos.
    await page.route("**/api/care/session", async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue().catch(() => {}) })
    await page.reload(); await page.getByRole("status").filter({ hasText: "Cargando tu espacio…" }).waitFor()
    await shots(page, "cargando")
    await ready(page); await page.unroute("**/api/care/session")
    // Acceso revocado mientras se navega: la comprobación en segundo plano devuelve 404 y vuelve al inicio.
    await page.route(`**/api/care/circles/${f.circleSol}`, (r) => r.fulfill({ status: 404, body: "{}" }))
    await page.getByRole("link", { name: /^Sol Prueba/ }).click()
    await page.waitForURL((u) => u.pathname === "/cuidado", { timeout: 20000 })
    await page.unroute(`**/api/care/circles/${f.circleSol}`)
    // Sesión vencida: al volver al frente se va al ingreso.
    await ready(page)
    // (La cookie real sigue vigente, así que el ingreso devolvería al portal: alcanza con ver el pedido.)
    await page.route("**/api/care/session", (r) => r.fulfill({ status: 401, body: "{}" }))
    const toLogin = page.waitForRequest((r) => r.isNavigationRequest() && /\/login\?care=1/.test(r.url()), { timeout: 20000 })
    await page.evaluate(() => window.dispatchEvent(new Event("focus")))
    await toLogin
    await page.unroute("**/api/care/session")
    await context.close()
    ok("CU-02: sin conexión el contenido queda oculto e inerte con «Reintentar»; primera carga con esqueleto; círculo revocado vuelve a /cuidado y sesión vencida al ingreso")
  }

  // 6. Avisos: información y hecho se cierran solos; el error queda, dice qué hacer y se puede cerrar.
  {
    const { context, page } = await open(390, "camila")
    await context.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(Error("sin permiso")) } }) })
    await page.goto(`${base}/cuidado/${f.circleAlex}/diario`); await ready(page)
    // Desde L8, «Mi resumen para la consulta» se abre con «Ver y copiar».
    await page.getByRole("button", { name: "Ver y copiar mi resumen para la consulta" }).click()
    await page.getByRole("button", { name: /Copiar para tenerlo a mano/ }).click()
    const alert = page.getByRole("alert").filter({ hasText: "No pudimos copiar" })
    await alert.waitFor()
    await page.keyboard.press("Escape")
    await page.waitForTimeout(5000)
    assert(await alert.isVisible(), "el error se cerró solo")
    await shots(page, "avisos")
    await alert.getByRole("button", { name: "Cerrar aviso" }).click(); await alert.waitFor({ state: "detached" })
    await page.goto(`${base}/cuidado/gastos`); await ready(page)
    await page.getByRole("button", { name: /Copiar/ }).first().click().catch(() => {})
    const info = page.getByRole("status").filter({ hasText: "Todavía no cargaste gastos" })
    if (await info.count()) { await page.waitForTimeout(4800); assert.equal(await info.count(), 0, "la información no se cerró sola") }
    await context.close()
    ok("Avisos: el error («No pudimos copiar…») queda visible, se anuncia como alerta y se cierra con «Cerrar aviso»; la información se cierra sola")
  }

  // 7. Persona titular y cuenta sin accesos.
  {
    const { context, page } = await open(390, "alex")
    await page.goto(`${base}/cuidado`); await ready(page)
    await page.getByRole("heading", { level: 1, name: "Hola, Alex" }).waitFor()
    assert.equal(await page.getByRole("link", { name: /^Yo: Alex Prueba \(estás viendo\)/ }).getAttribute("aria-current"), "page")
    await shots(page, "titular"); await axe(page, "titular")
    await context.close()
    const doc = await open(390, "doctor")
    await doc.page.goto(`${base}/cuidado`)
    await doc.page.getByRole("heading", { level: 1, name: "No tenés accesos de cuidado habilitados" }).waitFor()
    assert.equal(await doc.page.getByRole("link", { name: "Ir al trabajo" }).getAttribute("href"), "/inicio")
    await doc.page.getByRole("button", { name: "Salir" }).click()
    await doc.page.getByRole("alertdialog", { name: "Vas a cerrar sesión" }).waitFor()
    await doc.page.keyboard.press("Escape")
    await shots(doc.page, "sin-acceso"); await axe(doc.page, "sin-acceso")
    await doc.context.close()
    ok("Persona titular con «Yo» marcado; cuenta sin accesos con pantalla propia, «Ir al trabajo» y Salir con confirmación")
  }

  // 8. Presentación y comerciales: contenido de ejemplo intacto; código de invitación visible con «Pegar».
  {
    const { context, page } = await open(390)
    await page.goto(`${base}/login/cuidado`)
    await page.getByRole("heading", { level: 1, name: /La app que cuida/ }).waitFor()
    for (const t of ["Cuidar también merece cuidado.", "Sin tarjeta · cancelás cuando querés"]) await page.getByText(t).waitFor()
    await shot(page, "presentacion"); await axe(page, "presentacion"); await narrow(page, "presentacion")
    await page.setViewportSize({ width: 390, height: 844 })
    const trigger = page.getByRole("button", { name: "Conocé Bata Gris" })
    await trigger.click()
    const dialog = page.getByRole("dialog", { name: "Código de invitación" })
    const code = dialog.getByLabel("Código de invitación", { exact: true })
    assert.equal(await code.getAttribute("type"), null)
    await dialog.getByRole("button", { name: "Pegar" }).waitFor()
    await code.fill("no-es-un-codigo"); await dialog.getByRole("button", { name: "Entrar" }).click()
    await dialog.getByRole("alert").filter({ hasText: "Ese código no es válido" }).waitFor()
    await page.waitForTimeout(300); await shots(page, "codigo"); await axe(page, "codigo")
    await page.keyboard.press("Escape"); await dialog.waitFor({ state: "detached" })
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Conocé Bata Gris")
    await page.getByRole("button", { name: "¿No tenés código? Solicitar demo" }).click()
    await page.getByRole("dialog", { name: "Solicitar demo de Bata Gris" }).getByLabel("Tu email").waitFor()
    await page.waitForTimeout(300); await shots(page, "demo"); await axe(page, "demo")
    await page.keyboard.press("Escape")
    await page.goto(`${base}/login/cuidado/conoce`)
    assert.equal(await page.title(), "Conocé Bata Gris")
    await page.getByText("con adherencia calculada", { exact: false }).waitFor()
    await page.getByText("BAC Credomatic · 2026").waitFor()
    await shot(page, "conoce"); await axe(page, "conoce")
    await page.goto(`${base}/login/cuidado/planes`)
    for (const t of ["Free", "Plan $12", "Plan $20 · Completo", "Recomendado", "Resumen semanal con IA para el médico"]) await page.getByText(t, { exact: true }).first().waitFor()
    await shot(page, "planes"); await axe(page, "planes")
    await page.goto(`${base}/login/cuidado/prueba-vencida`)
    await page.getByRole("heading", { level: 1, name: "Tu semana de prueba gratis terminó" }).waitFor()
    await shots(page, "prueba-vencida"); await axe(page, "prueba-vencida")
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const [path, name] of [["/login/cuidado", "presentacion"], ["/login/cuidado/conoce", "conoce"], ["/login/cuidado/planes", "planes"]]) {
      await page.goto(base + path); await page.waitForTimeout(500); await shot(page, name); await axe(page, `${name}-escritorio`)
    }
    await context.close()
    ok("Presentación, Conocé, planes y prueba vencida con su contenido de ejemplo; código visible con «Pegar», error en el diálogo y foco de vuelta al cerrar")
  }

  // 9. Ingreso, invitación y recuperación: error en la pantalla, mostrar contraseña y requisitos en vivo.
  {
    const { context, page } = await open(390)
    await page.goto(`${base}/login?care=1&modo=ingresar`)
    assert.equal(await page.title(), "Ingresar · Bata Gris")
    await shots(page, "ingresar"); await axe(page, "ingresar")
    await page.getByLabel("Tu email", { exact: true }).fill("nadie@example.test")
    await page.getByLabel("Contraseña", { exact: true }).fill("incorrecta-ficticia")
    await page.getByRole("button", { name: "Mostrar contraseña" }).click()
    assert.equal(await page.getByLabel("Contraseña", { exact: true }).getAttribute("type"), "text")
    await page.getByRole("button", { name: "Ingresar", exact: true }).click()
    await page.getByRole("alert").filter({ hasText: "No pudimos ingresar con esos datos." }).waitFor()
    assert.doesNotMatch(page.url(), /error=/)
    assert.equal(await page.getByLabel("Tu email", { exact: true }).inputValue(), "nadie@example.test")
    await shots(page, "ingresar-error"); await axe(page, "ingresar-error")
    if (f.pendingInviteToken) {
      await page.goto(`${base}/invite/care/${f.pendingInviteToken}`)
      await page.getByRole("heading", { level: 1, name: "Creá tu cuenta" }).waitFor()
      await page.getByText(/^Invitación para /).waitFor()
      assert(!(await page.content()).includes(`value="${f.pendingInviteToken}"`), "el código sigue en un campo")
      const create = page.getByRole("button", { name: "Crear cuenta" })
      assert(await create.isDisabled())
      await page.getByLabel("Contraseña", { exact: true }).fill("una-clave-larga-ficticia")
      await page.getByText("De 8 a 72 caracteres: cumplido").waitFor()
      await page.getByLabel("Confirmá la contraseña").fill("otra")
      assert(await create.isDisabled())
      await shots(page, "crear"); await axe(page, "crear")
    }
    for (const [path, name, text] of [["/invite/care/no-valido", "invitacion-invalida", "que la revise o que cree otra"], ["/reset-password/care/no-valido", "recuperacion-invalida", "recuperar tu acceso"]]) {
      await page.goto(base + path)
      await page.getByRole("heading", { level: 1, name: "Enlace no disponible" }).waitFor()
      await page.getByText(text, { exact: false }).waitFor()
      assert.equal(await page.getByRole("link", { name: "Ir al ingreso" }).getAttribute("href"), "/login?care=1&modo=ingresar")
      await shots(page, name); await axe(page, name)
    }
    await context.close()
    ok("Ingreso con error en la pantalla y el email conservado; mostrar contraseña; invitación con el correo enmascarado y requisitos en vivo; enlaces vencidos con salida al ingreso")
  }

  // 10. Perfil en dos pasos, bienvenida corta sin género fijo y «Sumar a otra persona» (sin guardar nada).
  {
    const { context, page } = await open(390, "camila")
    await page.goto(`${base}/cuidado/perfil`)
    await page.getByRole("list", { name: "Paso 1 de 2" }).waitFor()
    await page.getByLabel("Día").fill("31"); await page.getByLabel("Mes").fill("2"); await page.getByLabel("Año").fill("1990")
    await page.getByRole("button", { name: "Continuar" }).click()
    await page.getByText("Revisá el día, el mes y el año.").waitFor()
    await page.getByLabel("Día").fill("14"); await page.getByLabel("Mes").fill("3")
    await page.getByText(/^\d+ años$/).waitFor()
    await page.getByRole("radio", { name: "No binario" }).check()
    await shots(page, "perfil-1"); await axe(page, "perfil-1")
    await page.getByRole("button", { name: "Continuar" }).click()
    await page.getByRole("list", { name: "Paso 2 de 2" }).waitFor()
    await page.getByRole("button", { name: "📚 leer" }).waitFor()
    await shots(page, "perfil-2"); await axe(page, "perfil-2")
    await page.getByRole("button", { name: "Atrás" }).click()
    assert.equal(await page.getByLabel("Día").inputValue(), "14")
    assert(await page.getByRole("radio", { name: "No binario" }).isChecked())
    await page.goto(`${base}/cuidado/bienvenida`)
    await page.getByText("Acá sos vos primero.").waitFor()
    const text = await page.locator("main").innerText()
    assert.doesNotMatch(text, /juntas|emprendedora/)
    await page.getByRole("link", { name: "Empezar" }).waitFor()
    await shots(page, "bienvenida"); await axe(page, "bienvenida")
    await page.goto(`${base}/cuidado/agregar`)
    // CU-11: la persona nueva la carga la cuidadora; los pasos del hospital quedan en un desplegable.
    await page.getByRole("form", { name: "Cargar a la persona que cuidás" }).waitFor()
    await page.getByText("¿Ya se atiende en un hospital que usa Bata Gris?").click()
    for (const t of ["Pedí acceso al hospital", "Abrí la invitación", "Aparece arriba, con su color"]) await page.getByRole("heading", { name: t }).waitFor()
    await shot(page, "agregar"); await axe(page, "agregar")
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(300); await shot(page, "agregar"); await axe(page, "agregar-escritorio")
    await context.close()
    ok("Perfil en dos pasos con fecha validada, género a la vista y «Atrás» que conserva lo escrito; bienvenida sin «juntas» ni «emprendedora»; Sumar con el formulario para cargar a la persona y los pasos del hospital (CU-11)")
  }

  // 11. Un título por pantalla.
  {
    const { context, page } = await open(390, "camila")
    for (const [path, title] of [["/cuidado/diario", "Diario · Bata Gris"], ["/cuidado/gastos", "Gastos · Bata Gris"], ["/cuidado/bienestar", "Bienestar · Bata Gris"], ["/cuidado/para-vos", "Para vos · Bata Gris"], ["/cuidado/red", "Red · Bata Gris"], ["/cuidado/perfil", "Mi perfil · Bata Gris"]]) {
      await page.goto(base + path); assert.equal(await page.title(), title)
    }
    await page.goto(`${base}/cuidado/para-vos`); await ready(page); await shots(page, "para-vos"); await axe(page, "para-vos")
    await page.goto(`${base}/cuidado/bienestar`); await ready(page); await page.waitForTimeout(1200); await axe(page, "bienestar")
    await context.close()
    ok("Un título por pantalla: Diario, Gastos, Bienestar, Para vos, Red y Mi perfil")
  }

  assert.deepEqual(errors, [], `errores de página: ${errors.join(" | ")}`)
  passed = true
} finally {
  await browser?.close()
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, audits, errors }, null, 2))
  const debt = audits.reduce((n, a) => n + (a.content ?? []).reduce((m, v) => m + v.nodes, 0), 0)
  console.log(passed ? `L6: ${checks.length} comprobaciones correctas, ${audits.length} auditorías sin infracciones en el marco ni en el acceso (${debt} nodos con infracciones en el contenido heredado, para L7 y L8)` : "L6: FALLÓ")
}
