// CU-10 en navegador (build local 127.0.0.1:3125, Supabase local): un integrante invita a un familiar
// desde el círculo sin pasar por el hospital; la persona invitada crea su cuenta con el enlace; se
// revoca otra invitación; la invitada pone un alias, corrige su nombre y deja de acompañar;
// administración ve el origen. Fixtures ficticias nuevas (scripts/lib/care-feedback-local.mjs).
// Uso: node scripts/check-care-member-invites-browser.mjs [--out=docs/cuidador/evidence/cu-10/invitaciones]
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { createFixtures, service } from "./lib/care-feedback-local.mjs"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(/^http:\/\/127\.0\.0\.1:312[56]$/.test(base), "Solo el servidor local de cuidado")
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-10/invitaciones"
fs.mkdirSync(out, { recursive: true })
const f = await createFixtures()
const svc = service()
const C = f.circle
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
let browser
async function open(width = 390, state) {
  const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Buenos_Aires", serviceWorkers: "block", ...(state ? { storageState: state } : {}) })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  await context.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copiado = t; return Promise.resolve() } } }) })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  return { context, page }
}
async function login(account, care = true) {
  const { context, page } = await open(390)
  await page.goto(`${base}/login${care ? "?care=1&modo=ingresar" : ""}`, { waitUntil: "networkidle" })
  await page.getByLabel(care ? "Tu email" : "Email", { exact: true }).fill(f.accounts[account].email)
  await page.getByLabel("Contraseña", { exact: true }).fill(f.accounts[account].password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  return { context, page }
}
async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    return res.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }))
  })
  audits.push({ page: label, width: page.viewportSize().width, violations: r })
  assert.deepEqual(r, [], `${label}: ${JSON.stringify(r)}`)
}
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
async function shots(page, name, { mask = [], dialog = false } = {}) {
  const start = page.viewportSize()
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 })
    await page.waitForTimeout(350)
    assert(await noOverflow(page), `${name} desborda a ${width}`)
    // La página completa se toma desde arriba: desplazada, el encabezado fijo quedaría en el medio.
    if (!dialog) { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(150) }
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: !dialog, mask })
    if (width !== 320) await axe(page, name)
  }
  await page.setViewportSize(start)
  await page.waitForTimeout(250)
}
const ready = (page) => page.getByRole("navigation", { name: "Personas" }).waitFor()
const card = (page) => page.getByRole("region", { name: "Familiares que comparten el cuidado" })

try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true })
  // A. Camila: «Sumar a otra persona» distingue los tres caminos y lleva a invitar desde el círculo.
  const cam = await login("camila")
  const cp = cam.page
  await cp.goto(`${base}/cuidado/agregar`)
  for (const h of ["Un familiar que comparte el cuidado con vos", "Otra persona que cuidás", "Tu médico o médica"]) await cp.getByRole("heading", { name: h }).waitFor()
  assert.equal(await cp.getByText("Pedí acceso al hospital").count(), 1, "El camino del hospital queda solo para otra persona cuidada")
  await shots(cp, "sumar-otra-persona")
  await cp.getByRole("link", { name: /Invitar a compartir: Alex Prueba/ }).click()
  await cp.waitForURL((u) => u.pathname === `/cuidado/${C}/integrantes` && u.searchParams.get("invitar") === "1")
  await card(cp).getByRole("form", { name: "Invitar a un familiar" }).waitFor()
  await cp.waitForFunction(() => document.activeElement?.id === "if-name")
  ok("«Sumar a otra persona» separa familiar, otra persona cuidada y médico; el familiar abre el formulario del círculo con foco en el nombre")

  // B. Validación, revisión explícita, enlace una sola vez, copiar y mail enmascarado en la lista.
  const tia = { email: `cu10-tia-${f.tag}@example.invalid`, password: randomBytes(18).toString("hex") }
  await card(cp).getByRole("button", { name: "Revisar invitación" }).click()
  await card(cp).getByRole("alert").filter({ hasText: "Escribí el nombre" }).waitFor()
  await card(cp).getByLabel("Nombre", { exact: true }).fill("Tía Prueba")
  await card(cp).getByLabel("Mail", { exact: true }).fill("sin-arroba")
  await card(cp).getByLabel("Qué es de Alex").fill("Tía")
  await card(cp).getByRole("button", { name: "Revisar invitación" }).click()
  await card(cp).getByRole("alert").filter({ hasText: "Revisá el mail" }).waitFor()
  await card(cp).getByLabel("Mail", { exact: true }).fill(`  ${tia.email.toUpperCase()} `)
  await card(cp).getByRole("button", { name: "Revisar invitación" }).click()
  const review = card(cp).getByRole("group", { name: "Revisá antes de crear la invitación" })
  await review.getByText(tia.email, { exact: true }).waitFor()
  await review.getByText("No ve tu espacio personal de Bienestar.").waitFor()
  await review.getByText(/Bata Gris no lo envía/).waitFor()
  await shots(cp, "invitar-revision")
  await review.getByRole("button", { name: "Crear invitación" }).click()
  const linkBox = card(cp).getByRole("textbox", { name: "Enlace de invitación" })
  await linkBox.waitFor()
  const link = await linkBox.inputValue()
  assert.match(link, /^http:\/\/127\.0\.0\.1:312[56]\/invite\/care\/[A-Za-z0-9_-]{43}$/)
  await card(cp).getByRole("button", { name: "Copiar enlace" }).click()
  assert.equal(await cp.evaluate(() => window.__copiado), link)
  const wa = await card(cp).getByRole("link", { name: "Enviar por WhatsApp" }).getAttribute("href")
  assert(wa.startsWith("https://wa.me/?text=") && decodeURIComponent(wa).includes(link), "WhatsApp con el texto listo; Bata Gris no envía")
  await shots(cp, "invitar-enlace", { mask: [linkBox] })
  await card(cp).getByRole("button", { name: "Listo" }).click()
  const list = await (await cp.request.get(`${base}/api/care/circles/${C}/invitations`)).json()
  assert.equal(list.items.length, 1)
  assert(!JSON.stringify(list).includes(tia.email) && list.items[0].maskedEmail.includes("•••"), "La lista nunca trae el mail completo")
  const row = await svc.from("care_invitations").select("role,authorized_by,invited_by_membership,created_by").eq("email", tia.email).single()
  assert.equal(row.data.role, "caregiver"); assert.equal(row.data.authorized_by, "representative"); assert(row.data.invited_by_membership); assert.equal(row.data.created_by, f.accounts.camila.id)
  ok("Validación en pantalla, revisión explícita, enlace mostrado una vez y copiado, WhatsApp sin envío propio; rol y autorización los fija el servidor")

  // C. Mismo mail pendiente: conflicto entendible, sin otra invitación.
  await card(cp).getByRole("button", { name: "Invitar a un familiar" }).click()
  await card(cp).getByLabel("Nombre", { exact: true }).fill("Tía Prueba")
  await card(cp).getByLabel("Mail", { exact: true }).fill(tia.email)
  await card(cp).getByLabel("Qué es de Alex").fill("Tía")
  await card(cp).getByRole("button", { name: "Revisar invitación" }).click()
  await card(cp).getByRole("button", { name: "Crear invitación" }).click()
  await card(cp).getByRole("alert").filter({ hasText: "Ya hay una invitación pendiente para ese correo" }).waitFor()
  await card(cp).getByRole("button", { name: "Corregir" }).click()
  await card(cp).getByRole("button", { name: "Cancelar" }).click()
  ok("Una segunda invitación al mismo mail muestra el conflicto y no se crea")

  // D. La tía abre el enlace, crea su cuenta y entra al cuidado de Alex.
  const t = await open(390)
  const tp = t.page
  const first = await tp.goto(link)
  assert(!(await first.text()).includes("Alex Prueba"), "Antes de autenticar no se ve el paciente")
  await tp.getByLabel("Contraseña", { exact: true }).fill(tia.password)
  await tp.getByLabel("Confirmá la contraseña").fill(tia.password)
  await tp.getByRole("button", { name: "Crear cuenta" }).click()
  await tp.waitForURL((u) => u.pathname === "/cuidado/perfil")
  await tp.goto(`${base}/cuidado`)
  await ready(tp)
  await tp.getByRole("navigation", { name: "Personas" }).getByRole("link", { name: /Alex Prueba/ }).waitFor()
  ok("La persona invitada crea su cuenta con el enlace y ve a Alex sin intervención del hospital")

  // E. Camila ve la invitación aceptada y a la tía entre quienes cuidan (sin ?invitar=1, que abre el formulario).
  await cp.goto(`${base}/cuidado/${C}/integrantes`)
  await card(cp).getByRole("list", { name: "Invitaciones de familiares" }).getByText("Aceptada").waitFor()
  await cp.getByRole("region", { name: "Integrantes y propuestas" }).getByText("Tía Prueba", { exact: true }).waitFor()
  ok("Quien invitó ve «Aceptada» y a la persona en «Quiénes cuidan»")

  // F. Otra invitación se revoca con confirmación.
  await card(cp).getByRole("button", { name: "Invitar a un familiar" }).click()
  await card(cp).getByLabel("Nombre", { exact: true }).fill("Prima Prueba")
  await card(cp).getByLabel("Mail", { exact: true }).fill(`cu10-prima-${f.tag}@example.invalid`)
  await card(cp).getByLabel("Qué es de Alex").fill("Prima")
  await card(cp).getByRole("button", { name: "Revisar invitación" }).click()
  await card(cp).getByRole("button", { name: "Crear invitación" }).click()
  await card(cp).getByRole("textbox", { name: "Enlace de invitación" }).waitFor()
  await card(cp).getByRole("button", { name: "Listo" }).click()
  await card(cp).getByRole("button", { name: "Revocar la invitación de Prima Prueba" }).click()
  await card(cp).getByRole("group", { name: "Revocar la invitación de Prima Prueba" }).getByRole("button", { name: "Sí, revocar" }).click()
  await card(cp).getByRole("list", { name: "Invitaciones de familiares" }).getByText("Revocada").waitFor()
  await shots(cp, "integrantes-invitaciones")
  ok("Revocar pide confirmación y deja la invitación «Revocada»")

  // G. La tía le pone un alias a Alex: solo lo ve ella.
  await tp.goto(`${base}/cuidado/${C}`)
  await ready(tp)
  await tp.getByRole("button", { name: "Editar a Alex" }).click()
  const edit = tp.getByRole("dialog", { name: "Editar a Alex" })
  await edit.getByText(/vienen de su ficha/).waitFor()
  await edit.getByLabel("Cómo la llamás (opcional)").fill("Mamá")
  await edit.getByLabel("Qué es tuyo (opcional)").fill("mi hermana")
  await shots(tp, "editar-persona", { dialog: true })
  await edit.getByRole("button", { name: "Guardar" }).click()
  await tp.getByRole("heading", { name: "Mamá · Alex Prueba" }).waitFor()
  await tp.getByRole("navigation", { name: "Personas" }).getByRole("link", { name: /^Mamá, Alex Prueba/ }).waitFor()
  await cp.goto(`${base}/cuidado/${C}`)
  await cp.getByRole("heading", { name: "Alex Prueba", exact: true }).waitFor()
  ok("El alias se ve en el título y en los botones de persona de quien lo puso; los demás siguen viendo el nombre de la ficha")

  // H. La tía corrige su nombre visible: Camila lo ve en Integrantes.
  await tp.goto(`${base}/cuidado/perfil`)
  const nombre = tp.getByLabel("¿Cómo te llamás?")
  await tp.waitForFunction(() => document.querySelector("#r-nombre")?.value === "Tía Prueba")
  await nombre.fill("T")
  await tp.getByRole("button", { name: "Continuar" }).click()
  await tp.getByText("Escribí tu nombre (de 2 a 120 letras).").waitFor()
  await nombre.fill("Tía Renombrada")
  await tp.getByRole("button", { name: "Continuar" }).click()
  await tp.getByRole("button", { name: "Guardar", exact: true }).click()
  await tp.waitForURL((u) => u.pathname === "/cuidado")
  await cp.goto(`${base}/cuidado/${C}/integrantes`)
  await cp.getByRole("region", { name: "Integrantes y propuestas" }).getByText("Tía Renombrada", { exact: true }).waitFor()
  ok("El nombre propio se corrige en «Mi perfil» y lo ven los demás integrantes")

  // I. La tía deja de acompañar: confirmación, sale del círculo y pierde acceso con la misma sesión.
  await tp.goto(`${base}/cuidado/${C}`)
  await ready(tp)
  await tp.getByRole("button", { name: "Dejar de acompañar a Alex" }).click()
  const leave = tp.getByRole("alertdialog", { name: "¿Dejar de acompañar a Alex?" })
  await leave.getByText(/Lo que cargaste se conserva/).waitFor()
  await shots(tp, "dejar-de-acompanar", { dialog: true })
  await leave.getByRole("button", { name: "Sí, dejar de acompañar" }).click()
  await tp.waitForURL((u) => u.pathname === "/cuidado")
  await ready(tp)
  assert.equal(await tp.getByRole("navigation", { name: "Personas" }).getByRole("link", { name: /Alex Prueba/ }).count(), 0)
  assert.equal((await tp.request.get(`${base}/api/care/circles/${C}`)).status(), 404, "Mismo JWT sin acceso")
  assert.equal(await cam.page.evaluate(() => JSON.stringify(localStorage)).then((s) => s.includes("example.invalid")), false, "Nada de esto queda en el navegador")
  ok("«Dejar de acompañar» explica el alcance, revoca solo el propio vínculo y el acceso se pierde con la misma sesión")

  // J. La titular también puede invitar a compartir su propio cuidado.
  const alex = await login("alex")
  await alex.page.goto(`${base}/cuidado/agregar`)
  await alex.page.getByRole("link", { name: /Invitar a compartir: Tu propio cuidado/ }).waitFor()
  await alex.page.goto(`${base}/cuidado/${C}`)
  assert.equal(await alex.page.getByRole("button", { name: /Dejar de acompañar/ }).count(), 0, "La titular no se da de baja de su propio círculo")
  await alex.context.close()
  ok("La persona titular puede invitar a compartir su propio cuidado y no tiene «Dejar de acompañar»")

  // K. Administración ve el origen de cada invitación y la baja propia.
  const adm = await login("admin", false)
  const ap = adm.page
  await ap.goto(`${base}/admin/cuidado`)
  await ap.getByLabel("Hospital activo").selectOption(f.hospital)
  await ap.getByLabel("Nombre o documento de la ficha").fill("Alex")
  await ap.getByRole("button", { name: "Buscar fichas", exact: true }).click()
  await ap.locator(`[data-patient-id="${f.alex}"]`).click()
  await ap.getByText(/desde el círculo, por Camila Prueba/).first().waitFor()
  await ap.getByText(/dejó de acompañar/).waitFor()
  await ap.screenshot({ path: `${out}/admin-origen-1440.png`, fullPage: true })
  await adm.context.close()
  ok("Administración ve «desde el círculo, por …» y «dejó de acompañar»; conserva la revocación")

  assert.deepEqual(errors, [], `Errores de página: ${errors.join(" | ")}`)
  await t.context.close(); await cam.context.close()
  pngToWebp(out)
  fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ fecha: new Date().toISOString(), base, checks, audits }, null, 2) + "\n")
  console.log(`check-care-member-invites-browser: ${checks.length} comprobaciones aprobadas`)
} finally {
  await browser?.close()
}
