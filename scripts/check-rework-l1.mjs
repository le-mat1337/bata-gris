// Verificación del lote L1 del rework (shell, acceso y perfil; docs/ux/rework, ADR-028) contra el build de
// producción local (127.0.0.1:3121, scripts/visual-test-server.mjs). Fixtures propios, creados y eliminados por
// el script; sin proveedores de IA ni bases remotas.
// Uso: node scripts/check-rework-l1.mjs [--out=docs/ux/evidence/rework-L1-shell/l1]
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = "http://127.0.0.1:3121"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L1-shell/l1"
fs.mkdirSync(out, { recursive: true })
const admin = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const client = createClient(settings.API_URL, settings.ANON_KEY, { auth: { persistSession: false } })
const { emptyDocument } = load("lib/voice/contracts.ts")
const sql = (q) => execFileSync("psql", [settings.DB_URL, "-X", "-v", "ON_ERROR_STOP=1", "-At"], { input: q, encoding: "utf8" }).trim()
const hash = (t) => createHash("sha256").update(t).digest("hex")
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const users = {}
let hospital, browser, passed = false

async function account(key, name, { role, license, isAdmin } = {}) {
  const email = `rework-l1-${key}-${randomUUID().slice(0, 8)}@example.test`, password = randomBytes(20).toString("hex")
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true }); assert.ifError(created.error)
  const id = created.data.user.id
  users[key] = { id, email, password, name }
  if (role) assert.ifError((await admin.from("staff_profiles").insert({ user_id: id, hospital_id: hospital, role, name, email })).error)
  if (license !== undefined) assert.ifError((await admin.from("doctors").insert({ id, email, name, license_number: license })).error)
  if (isAdmin) assert.ifError((await admin.from("admin_users").insert({ user_id: id, email })).error)
  return users[key]
}
async function rpc(name, a) { const r = await client.rpc(name, a); assert.ifError(r.error); assert.equal(r.data.status, 200, JSON.stringify(r.data).slice(0, 200)); return r.data }
async function command(id, payload) { const v = (await rpc("voice_read", { p_id: id })).record.version; return rpc("voice_command", { p_id: id, p_request: { ...payload, operationId: randomUUID(), version: v } }) }
async function open(width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function login(page, user) {
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(user.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(user.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 })
}
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    return { violations: res.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) })), incomplete: res.incomplete.map((v) => v.id) }
  })
  audits.push({ page: label, width: page.viewportSize().width, ...r })
  return r.violations
}
const shot = (page, name, full = false) => page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png`, fullPage: full })
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

try {
  hospital = randomUUID()
  assert.ifError((await admin.from("hospitals").insert({ id: hospital, name: "Centro Médico Ficticio" })).error)
  const doctor = await account("medica", "Dra. Paula Ficticia", { role: "doctor", license: "MP 00000", isAdmin: true })
  const secretary = await account("secretaria", "Lucía Demo", { role: "secretary" })
  const first = await account("primera", "Dr. Nuevo Ficticio", { role: "doctor", license: "" })
  const orphan = await account("sinperfil", "Cuenta Sin Perfil")
  const adminOnly = await account("admin", "Administración Ficticia", { isAdmin: true })
  const inviteToken = randomBytes(32).toString("base64url"), resetToken = randomBytes(32).toString("base64url")
  const expires = new Date(Date.now() + 864e5).toISOString()
  assert.ifError((await admin.from("doctor_invitations").insert({ email: `rework-l1-invitada-${randomUUID().slice(0, 8)}@example.test`, name: "Dra. Invitada Ficticia", license_number: "MP 11111", token_hash: hash(inviteToken), expires_at: expires, hospital_id: hospital, staff_role: "doctor", invited_by: doctor.id })).error)
  assert.ifError((await admin.from("password_reset_requests").insert({ doctor_id: doctor.id, token_hash: hash(resetToken), expires_at: expires, created_by: doctor.id })).error)
  assert.ifError((await client.auth.signInWithPassword({ email: doctor.email, password: doctor.password })).error)
  const draft = randomUUID()
  await rpc("voice_start", { p_operation: draft, p_identity: { first_name: "Lucía", last_name: "Ejemplo", full_name: "Lucía Ejemplo", no_last_name: false, dni: "30123456", document_type: "dni", document_country: "AR", birth_date: "1986-01-01" } })
  await command(draft, { kind: "save", document: { ...emptyDocument(), reason: "Control ficticio", summary: "Resumen ficticio para verificar L1.", triage: { level: 4, rationale: "Fundamento ficticio.", missing: [] } } })
  await client.auth.signOut()

  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })

  // 1. Ingreso: título claro, sin mínimo de longitud, mostrar contraseña, error en lenguaje llano y email conservado.
  {
    const { context, page } = await open(1440)
    await page.goto(base + "/login")
    await page.getByRole("heading", { name: "Ingresá a BataGris", exact: true }).waitFor()
    const pass = page.getByLabel("Contraseña", { exact: true })
    assert.equal(await pass.getAttribute("minlength"), null, "El ingreso no exige longitud mínima")
    await pass.fill("abc")
    await page.getByRole("button", { name: "Mostrar contraseña" }).click()
    assert.equal(await pass.getAttribute("type"), "text")
    assert.equal(await page.getByRole("button", { name: "Mostrar contraseña" }).getAttribute("aria-pressed"), "true")
    assert.equal(await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).getAttribute("href"), "/login/recuperar")
    assert.equal(await page.getByRole("link", { name: "Ingresá al portal de cuidado" }).getAttribute("href"), "/login?care=1")
    assert.equal(await page.getByRole("link", { name: "Política de privacidad" }).getAttribute("href"), "/privacidad")
    assert.deepEqual(await axe(page, "login"), [])
    await page.getByLabel("Email", { exact: true }).fill(doctor.email)
    await page.getByRole("button", { name: "Ingresar", exact: true }).click()
    await page.getByRole("alert").filter({ hasText: "No pudimos ingresar con esos datos." }).waitFor()
    assert.equal(await page.getByLabel("Email", { exact: true }).inputValue(), doctor.email, "El email queda escrito")
    assert.equal(await pass.inputValue(), "", "La contraseña se vacía para reintentar")
    assert.equal(new URL(page.url()).search, "", "Nada viaja por la dirección")
    await page.waitForFunction(() => document.activeElement?.id === "password")
    await shot(page, "ingreso-error")
    await page.setViewportSize({ width: 390, height: 844 }); await shot(page, "ingreso-error")
    assert(await noOverflow(page))
    assert.deepEqual(await axe(page, "login-error"), [])
    await context.close()
    ok("Ingreso: sin mínimo de longitud, mostrar contraseña, ayuda fija y error llano que conserva el email sin usar la dirección")
  }

  // 1a. Política de privacidad (ADR-034): pública, enlazada desde los dos ingresos y accesible.
  {
    const { context, page } = await open(390)
    await page.goto(base + "/login?care=1&modo=ingresar")
    assert.equal(await page.getByRole("link", { name: "Política de privacidad" }).getAttribute("href"), "/privacidad")
    await page.goto(base + "/privacidad")
    assert.equal(new URL(page.url()).pathname, "/privacidad", "Se ve sin sesión")
    await page.getByRole("heading", { name: "Política de privacidad", level: 1 }).waitFor()
    await shot(page, "privacidad")
    assert(await noOverflow(page))
    assert.deepEqual(await axe(page, "privacidad"), [])
    await context.close()
    ok("Política de privacidad: pública, enlazada desde ambos ingresos, sin desborde a 390 px y sin violaciones de axe")
  }

  // 1b. El ingreso del portal de cuidado comparte la validación (rediseñado en L6): error en la pantalla y email conservado.
  {
    const { context, page } = await open(390)
    await page.goto(base + "/login?care=1&modo=ingresar")
    await page.getByLabel("Tu email", { exact: true }).fill(doctor.email)
    await page.getByLabel("Contraseña", { exact: true }).fill("incorrecta-ficticia")
    await page.getByRole("button", { name: "Ingresar", exact: true }).click()
    await page.getByRole("alert").filter({ hasText: "No pudimos ingresar con esos datos" }).waitFor()
    assert.doesNotMatch(page.url(), /error=/)
    assert.equal(await page.getByLabel("Tu email", { exact: true }).inputValue(), doctor.email)
    await page.getByLabel("Contraseña", { exact: true }).fill(doctor.password)
    await page.getByRole("button", { name: "Ingresar", exact: true }).click()
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 })
    await context.close()
    ok("El ingreso del portal de cuidado (L6) muestra el error en la pantalla, conserva el email y entra con la contraseña correcta")
  }

  // 2. Invitación y nueva contraseña: datos de solo lectura y requisitos verificados mientras se escribe.
  {
    const { context, page } = await open(1440)
    for (const [path, title, button] of [[`/invite/${inviteToken}`, "Activá tu cuenta", "Activar cuenta"], [`/reset-password/${resetToken}`, "Elegí una contraseña nueva", "Guardar contraseña"]]) {
      await page.goto(base + path)
      await page.getByRole("heading", { name: title, exact: true }).waitFor()
      const submit = page.getByRole("button", { name: button, exact: true })
      const rules = page.getByRole("list", { name: "Requisitos de la contraseña" })
      assert(await submit.isDisabled())
      await page.getByLabel("Contraseña nueva", { exact: true }).fill("corta")
      await rules.getByText("Entre 8 y 72 caracteres (pendiente)").waitFor()
      await page.getByLabel("Contraseña nueva", { exact: true }).fill("contraseña-ficticia-larga")
      await rules.getByText("Entre 8 y 72 caracteres (cumplido)").waitFor()
      await page.getByLabel("Repetí la contraseña", { exact: true }).fill("contraseña-ficticia-larg")
      await rules.getByText("Las dos contraseñas coinciden (pendiente)").waitFor()
      assert(await submit.isDisabled())
      await page.getByLabel("Repetí la contraseña", { exact: true }).fill("contraseña-ficticia-larga")
      await rules.getByText("Las dos contraseñas coinciden (cumplido)").waitFor()
      assert(await submit.isEnabled())
      assert.equal(await page.locator("input:disabled").count(), 0, "Sin campos grises que parecen editables")
      assert.deepEqual(await axe(page, path.split("/")[1]), [])
      await shot(page, path.split("/")[1])
    }
    await page.getByText("Dra. Invitada Ficticia").count()
    for (const path of ["/invite/enlace-ficticio-invalido", "/reset-password/enlace-ficticio-invalido"]) {
      await page.goto(base + path)
      await page.getByRole("heading", { name: "Este enlace ya no se puede usar", exact: true }).waitFor()
      assert.equal(await page.getByRole("link", { name: "Ir a iniciar sesión" }).getAttribute("href"), "/login")
      assert.equal(await page.locator("input[type=password]").count(), 0)
    }
    await context.close()
    ok("Invitación y restablecimiento: resumen de solo lectura, requisitos en vivo y botón habilitado al cumplirlos; enlaces no válidos dicen qué hacer")
  }

  // 3. Médica en escritorio: encabezado fijo, «Nueva consulta», navegación y menú de cuenta.
  const desk = await open(1440)
  const page = desk.page
  await login(page, doctor)
  await page.goto(base + "/consultations"); await page.locator('text="Lucía Ejemplo" >> visible=true').first().waitFor()
  const header = page.locator("header.app-header")
  assert.equal(await header.evaluate((n) => getComputedStyle(n).position), "sticky")
  const nav = page.getByRole("navigation", { name: "Principal", exact: true })
  assert.deepEqual(await nav.getByRole("link").allInnerTexts(), ["Inicio", "Agenda", "Pacientes", "Consultas", "Métricas"])
  assert.equal(await nav.getByRole("link", { name: "Consultas" }).getAttribute("aria-current"), "page")
  await header.getByRole("button", { name: "Nueva consulta", exact: true }).click()
  await page.getByRole("dialog").waitFor(); await page.keyboard.press("Escape"); await page.getByRole("dialog").waitFor({ state: "hidden" })
  const accountButton = header.getByRole("button", { name: /Mi cuenta/ })
  assert.match(await accountButton.innerText(), /PF\s*Dra\. Paula Ficticia/)
  await accountButton.click()
  const menu = page.getByRole("menu"); await menu.waitFor()
  await menu.getByText("Matrícula MP 00000 · Centro Médico Ficticio", { exact: true }).waitFor()
  assert.deepEqual((await menu.getByRole("menuitem").allInnerTexts()).map((t) => t.trim()), ["Mi perfil", "Administración", "Salir"])
  await page.waitForTimeout(400); await shot(page, "menu-cuenta")
  assert.deepEqual(await axe(page, "menu-cuenta"), [])
  await page.keyboard.press("Escape")
  ok("Escritorio: encabezado fijo, «Nueva consulta» siempre a la vista y menú con iniciales, nombre, matrícula y hospital")

  // 4. Dentro de la consulta (escritorio): encabezado no fijo y «volver» que respeta el origen.
  await page.goto(`${base}/consultations/${draft}`); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  assert.equal(await header.evaluate((n) => getComputedStyle(n).position), "relative")
  assert.equal(await page.locator(".app-bottom-nav").evaluate((n) => getComputedStyle(n).display), "none")
  assert.equal(await page.locator(".voice-header-back").getAttribute("href"), "/consultations")
  await page.goto(`${base}/consultations/${draft}?returnTo=${encodeURIComponent("/metrics/records?period=all")}`); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  assert.equal(await page.locator(".voice-header-back").innerText(), "Métricas")
  assert.equal(await page.locator(".voice-header-back").getAttribute("href"), "/metrics/records?period=all")
  await page.goto(`${base}/consultations/${draft}?returnTo=${encodeURIComponent("//sitio.example/robo")}`); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  assert.equal(await page.locator(".voice-header-back").getAttribute("href"), "/consultations")
  await shot(page, "consulta")
  ok("Consulta en escritorio: encabezado no fijo, sin barra inferior y «volver» al origen solo con rutas internas")

  // 5. Perfil dentro de la app: guardar sin salir, aviso «Perfil guardado» y errores junto al campo.
  await page.goto(base + "/profile"); await page.getByRole("heading", { name: "Mi perfil", exact: true }).waitFor()
  await page.getByRole("navigation", { name: "Principal", exact: true }).waitFor()
  const account_ = page.getByRole("region", { name: "Cuenta" })
  for (const t of [doctor.email, "Centro Médico Ficticio", "Médico"]) await account_.getByText(t, { exact: true }).waitFor()
  const save = page.getByRole("button", { name: "Guardar cambios", exact: true })
  assert(await save.isDisabled())
  await page.getByLabel("Nombre y apellido", { exact: true }).fill("Dra. Paula Ficticia Editada")
  assert(await save.isEnabled())
  await save.click()
  await page.getByText("Perfil guardado.", { exact: true }).waitFor()
  assert.equal(new URL(page.url()).pathname, "/profile")
  await header.getByRole("button", { name: /Dra\. Paula Ficticia Editada/ }).waitFor()
  assert.equal((await admin.from("doctors").select("name").eq("id", doctor.id).single()).data.name, "Dra. Paula Ficticia Editada")
  await shot(page, "perfil-guardado")
  assert.deepEqual(await axe(page, "perfil"), [])
  await page.getByLabel("Matrícula", { exact: true }).fill("")
  await save.click()
  const licenseError = page.getByText(/Escribí tu matrícula para continuar/)
  await licenseError.waitFor()
  assert.equal(await page.getByLabel("Matrícula", { exact: true }).getAttribute("aria-invalid"), "true")
  assert.match(await page.getByLabel("Matrícula", { exact: true }).getAttribute("aria-describedby"), /license_number-error/)
  assert.equal(new URL(page.url()).search, "", "El error no viaja por la dirección")
  assert.equal((await admin.from("doctors").select("license_number").eq("id", doctor.id).single()).data.license_number, "MP 00000")
  ok("Perfil: dentro de la app, cuenta de solo lectura, guardar habilitado al cambiar, «Perfil guardado» sin salir y error junto al campo")

  // 6. Administración: encabezado propio con «Ir a la app clínica» y Salir.
  await page.goto(base + "/admin"); await page.getByRole("heading", { name: "Administración", exact: true, level: 1 }).waitFor()
  assert.equal(await page.getByRole("link", { name: "Ir a la app clínica" }).first().getAttribute("href"), "/inicio")
  await page.getByRole("button", { name: /Mi cuenta/ }).click()
  await page.getByRole("menuitem", { name: "Salir" }).waitFor(); await page.keyboard.press("Escape")
  await page.waitForTimeout(400); await shot(page, "admin")
  for (const path of ["/admin/hospitals", "/admin/cuidado"]) {
    await page.goto(base + path); await page.getByRole("link", { name: "Ir a la app clínica" }).first().waitFor()
  }

  // 7. Error al salir: pantalla con marca, explicación y reintento; nunca como éxito.
  await page.goto(base + "/inicio")
  await page.route("**/logout", (r) => r.fulfill({ status: 503, body: "" }))
  await header.getByRole("button", { name: /Mi cuenta/ }).click(); await page.getByRole("menuitem", { name: "Salir" }).click()
  const failure = page.getByRole("alertdialog", { name: "No pudimos cerrar la sesión" }); await failure.waitFor()
  await failure.getByRole("button", { name: "Volver a intentar" }).waitFor()
  assert(await failure.evaluate((n) => n.contains(document.activeElement)), "El foco queda en el aviso")
  await page.waitForTimeout(300); await shot(page, "salida-error")
  assert.deepEqual(await axe(page, "salida-error"), [])
  await failure.getByRole("button", { name: "Volver a BataGris" }).click(); await failure.waitFor({ state: "hidden" })
  assert.equal(new URL(page.url()).pathname, "/inicio")
  await page.unroute("**/logout")
  ok("Administración con encabezado propio y salida; el error al salir se explica con marca y reintento")

  // 8. Móvil: «Nueva consulta» arriba, barra de cuatro destinos más «Más», y Métricas dentro de «Más».
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + "/inicio"); await page.locator("main h1").first().waitFor()
  assert(await header.getByRole("button", { name: "Nueva consulta", exact: true }).isVisible())
  assert(!(await header.getByRole("button", { name: /Mi cuenta/ }).isVisible()))
  const bottom = page.getByRole("navigation", { name: "Principal móvil" })
  assert.deepEqual((await bottom.locator("a, button").allInnerTexts()).map((t) => t.trim()), ["Inicio", "Agenda", "Pacientes", "Consultas", "Más"])
  for (const box of await bottom.locator("a, button").evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().height))) assert(box >= 56, `destino de ${box}px`)
  await bottom.getByRole("button", { name: "Más" }).click()
  const more = page.getByRole("dialog", { name: "Dra. Paula Ficticia Editada" }); await more.waitFor()
  for (const t of ["Métricas", "Mi perfil", "Administración"]) await more.getByRole("link", { name: t, exact: true }).waitFor()
  await more.getByRole("button", { name: "Salir" }).waitFor()
  await page.waitForTimeout(500); await shot(page, "mas")
  assert.deepEqual(await axe(page, "mas"), [])
  await more.getByRole("link", { name: "Métricas", exact: true }).click(); await page.waitForURL(/\/metrics/); await more.waitFor({ state: "hidden" })
  assert(await noOverflow(page))
  ok("Móvil: «Nueva consulta» en el encabezado, barra Inicio · Agenda · Pacientes · Consultas · Más (≥ 56 px) y Métricas dentro de «Más»")

  // 9. Consulta en móvil: barra de contexto fija con volver, paciente y «Ficha»; aviso visible sobre la barra de finalizar.
  await page.goto(`${base}/consultations/${draft}`); await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  assert.equal(await header.evaluate((n) => getComputedStyle(n).display), "none")
  assert(!(await bottom.isVisible()))
  const bar = page.locator(".consultation-bar")
  await bar.getByText("Lucía Ejemplo", { exact: true }).waitFor()
  await bar.getByText(/40 años · DNI 30\.123\.456/).waitFor()
  assert.equal(await bar.getByRole("link", { name: "Volver a Consultas" }).getAttribute("href"), "/consultations")
  await page.mouse.wheel(0, 1200); await page.waitForTimeout(300)
  assert.equal(Math.round((await bar.boundingBox()).y), 0, "La identidad queda fija arriba")
  await bar.getByRole("button", { name: "Ficha", exact: true }).click()
  // Desde L2 el diálogo toma el nombre del paciente al cargar: se espera por su rol, no por el título.
  const record = page.getByRole("dialog"); await record.getByRole("button", { name: "Editar datos" }).waitFor()
  await page.keyboard.press("Escape"); await record.waitFor({ state: "hidden" })
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(300)
  // Borde inferior del texto (sin el relleno que deja libre la barra fija).
  const textBottom = await page.locator(".app-disclaimer").evaluate((n) => n.getBoundingClientRect().bottom - parseFloat(getComputedStyle(n).paddingBottom))
  const footer = await page.locator(".voice-finalize-bar").boundingBox()
  assert(textBottom <= footer.y + 1, `El aviso queda tapado (${textBottom} > ${footer.y})`)
  assert(await noOverflow(page))
  await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200); await shot(page, "consulta")
  ok("Consulta en móvil: barra de contexto fija con volver, paciente y «Ficha», sin barra inferior; el aviso no queda bajo la barra de finalizar")

  // 10. Administración en móvil: «Ir a la app clínica» y Salir en el menú de cuenta.
  await page.goto(base + "/admin"); await page.getByRole("heading", { name: "Administración", exact: true, level: 1 }).waitFor()
  await page.getByRole("button", { name: /Mi cuenta/ }).click()
  await page.getByRole("menuitem", { name: "Ir a la app clínica" }).waitFor(); await page.getByRole("menuitem", { name: "Salir" }).waitFor()
  await page.waitForTimeout(400); await shot(page, "admin"); await page.keyboard.press("Escape")
  await desk.context.close()
  ok("Administración en móvil: «Ir a la app clínica» y Salir desde el menú de la cuenta")

  // 11. Secretaría: Agenda y Pacientes, sin «Nueva consulta»; perfil con la misma estructura.
  {
    const { context, page } = await open(1440)
    await login(page, secretary)
    await page.goto(base + "/patients")
    const nav = page.getByRole("navigation", { name: "Principal", exact: true })
    assert.deepEqual(await nav.getByRole("link").allInnerTexts(), ["Agenda", "Pacientes"])
    assert.equal(await page.getByRole("button", { name: "Nueva consulta", exact: true }).count(), 0)
    await page.goto(base + "/profile"); await page.getByRole("heading", { name: "Tus datos", exact: true }).waitFor()
    await page.getByRole("region", { name: "Cuenta" }).getByText("Secretaría", { exact: true }).waitFor()
    assert.equal(await page.getByLabel("Matrícula", { exact: true }).count(), 0)
    await shot(page, "perfil-secretaria")
    await page.setViewportSize({ width: 390, height: 844 }); await page.goto(base + "/patients")
    const bottom = page.getByRole("navigation", { name: "Principal móvil" })
    assert.deepEqual((await bottom.locator("a, button").allInnerTexts()).map((t) => t.trim()), ["Agenda", "Pacientes", "Más"])
    await bottom.getByRole("button", { name: "Más" }).click()
    const more = page.getByRole("dialog"); await more.getByRole("link", { name: "Mi perfil", exact: true }).waitFor()
    assert.equal(await more.getByRole("link", { name: "Métricas", exact: true }).count(), 0)
    await context.close()
    ok("Secretaría: solo Agenda y Pacientes, sin «Nueva consulta»; perfil con la misma estructura y sin matrícula")
  }

  // 12. Primer ingreso: pantalla propia que pide la matrícula y continúa a Inicio.
  {
    const { context, page } = await open(390)
    await login(page, first)
    await page.waitForURL(base + "/profile")
    await page.getByRole("heading", { name: "Completá tu perfil", exact: true }).waitFor()
    assert.equal(await page.getByRole("navigation").count(), 0, "Sin navegación hasta completar")
    await page.getByRole("button", { name: "Salir", exact: true }).waitFor()
    await page.getByRole("button", { name: "Guardar y continuar", exact: true }).click()
    await page.getByText(/Escribí tu matrícula para continuar/).waitFor()
    await shot(page, "primer-ingreso")
    assert.deepEqual(await axe(page, "primer-ingreso"), [])
    await page.getByLabel("Matrícula", { exact: true }).fill("MP 22222")
    await page.getByRole("button", { name: "Guardar y continuar", exact: true }).click()
    await page.waitForURL(base + "/inicio"); await page.getByRole("navigation", { name: "Principal móvil" }).waitFor()
    await context.close()
    ok("Primer ingreso: pantalla propia con Salir, error junto a la matrícula y, al guardar, continúa a Inicio")
  }

  // 13. Cuenta sin perfil profesional y administración sin personal.
  {
    const { context, page } = await open(390)
    await login(page, orphan)
    await page.getByRole("heading", { name: "Tu cuenta no tiene un perfil profesional", exact: true }).waitFor()
    await page.getByRole("button", { name: "Salir", exact: true }).waitFor()
    await page.goto(base + "/profile"); await page.getByRole("heading", { name: "Tu cuenta no tiene un perfil profesional", exact: true }).waitFor()
    await shot(page, "sin-perfil")
    await context.close()
    const second = await open(1440)
    await login(second.page, adminOnly)
    await second.page.waitForURL(base + "/admin")
    assert.equal(await second.page.getByRole("link", { name: "Ir a la app clínica" }).count(), 0)
    await second.page.getByRole("button", { name: /Mi cuenta/ }).click()
    assert.deepEqual((await second.page.getByRole("menuitem").allInnerTexts()).map((t) => t.trim()), ["Salir"])
    await second.context.close()
    ok("Cuenta sin perfil: explica qué hacer y ofrece Salir; administración sin personal no ve la app clínica")
  }

  // 14. Sin desborde horizontal.
  {
    const { context, page } = await open(1440)
    await login(page, doctor)
    for (const width of [1440, 1024, 768, 390, 320])
      for (const path of ["/inicio", "/profile", "/admin", `/consultations/${draft}`]) {
        await page.setViewportSize({ width, height: 900 }); await page.goto(base + path); await page.waitForLoadState("networkidle")
        assert(await noOverflow(page), `desborde en ${path} a ${width}`)
      }
    await context.close()
    ok("Sin desborde horizontal a 1440, 1024, 768, 390 y 320 px en Inicio, perfil, administración y consulta")
  }
  assert.deepEqual(errors, [])
  passed = true
} finally {
  if (browser) await browser.close()
  const ids = Object.values(users).map((u) => `'${u.id}'`).join(",")
  if (ids) {
    try {
      sql(`begin; select set_config('request.jwt.claim.sub','${users.medica?.id}',true); delete from doctor_invitations where invited_by in (${ids}); delete from password_reset_requests where created_by in (${ids}) or doctor_id in (${ids}); delete from consultations where doctor_id in (${ids}); delete from patient_registration_attempts where doctor_id in (${ids}); delete from patients where doctor_id in (${ids}); delete from audit_logs where actor_id in (${ids}); delete from admin_users where user_id in (${ids}); delete from doctors where id in (${ids}); delete from staff_profiles where user_id in (${ids}); commit;`)
      if (hospital) sql(`delete from hospitals where id='${hospital}';`)
    } catch (e) { console.error("Limpieza parcial:", e.message.split("\n")[0]) }
    for (const u of Object.values(users)) {
      const r = await admin.auth.admin.deleteUser(u.id).catch((e) => ({ error: e }))
      if (r?.error) console.error("No se pudo eliminar la cuenta de prueba", r.error.message)
    }
  }
  await client.auth.signOut().catch(() => {})
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, errors, audits }, null, 2))
}
console.log(`L1: ${checks.length} comprobaciones correctas.`)
