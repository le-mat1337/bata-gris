// Barrido en inglés de toda la plataforma en el navegador (ADR-042), contra el build de producción local:
// médico y administración en 127.0.0.1:3121 (scripts/visual-test-server.mjs) y cuidado en 127.0.0.1:3125
// (scripts/serve-care-local.mjs start). Cuentas ficticias de fidelidad-ui (Camila cuida a Alex y a Sol).
// Por cada pantalla, a 390, 320 y 1440 px:
// - <html lang="en-US"> y ningún aviso [i18n] en la consola;
// - ninguna clave cruda («careShell.nav.home») ni frase conocida del español (fragmentos de messages/es-AR
//   cuyo inglés es distinto); las sospechas heurísticas (tildes, palabras frecuentes) van al informe para revisar;
// - sin desborde horizontal a 320 px (C-14);
// - captura de pantalla.
// Al final devuelve las cuentas al español. Uso: node scripts/check-i18n-browser.mjs [--out=<dir>] [--only=<prefijo>] [--part=k/n]
import fs from "node:fs"
import path from "node:path"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const MEDICO = process.env.MEDICO_BASE || "http://127.0.0.1:3121"
const CUIDADO = process.env.CARE_BASE || "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "/tmp/i18n-capturas"
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7) || ""
// --part=k/n: solo una de n partes de las rutas (para correr el barrido en tramos cortos).
const [partK, partN] = (process.argv.find((a) => a.startsWith("--part="))?.slice(7) || "1/1").split("/").map(Number)
let routeIndex = 0
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))

// Fragmentos del español conocidos: los literales (sin marcadores ICU) de cada mensaje cuyo inglés es distinto.
function flatten(value, prefix, outMap) {
  if (typeof value === "string") outMap.set(prefix, value)
  else for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, outMap)
  return outMap
}
const load = (locale) => {
  const map = new Map()
  for (const file of fs.readdirSync(`messages/${locale}`).filter((x) => x.endsWith(".json")))
    flatten(JSON.parse(fs.readFileSync(`messages/${locale}/${file}`, "utf8")), file.slice(0, -5), map)
  return map
}
const es = load("es-AR"), en = load("en-US")
const NAMESPACES = [...new Set([...es.keys()].map((k) => k.split(".")[0]))]
const fragments = new Set()
// Un fragmento que también aparece en algún mensaje en inglés («, inclusive.») no distingue al español.
const englishCorpus = [...en.values()].join("\n")
for (const [key, text] of es) {
  if (en.get(key) === text) continue
  for (const piece of text.split(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/)) {
    const clean = piece.replace(/<\/?\w+>/g, " ").replace(/\s+/g, " ").trim()
    if (clean.length >= 12 && /\p{L}{3,}/u.test(clean) && !englishCorpus.includes(clean)) fragments.add(clean)
  }
}
const RAW_KEY = new RegExp(`\\b(?:${NAMESPACES.join("|")})\\.[a-z][A-Za-z0-9]*(?:\\.[A-Za-z0-9_]+)*\\b`)
// Datos ficticios en español cargados por las pruebas: no son texto de la interfaz.
const FIXTURE_TEXT = [/Camila Prueba/, /Alex Prueba/, /Sol Prueba/, /Hospital Ficticio/, /Dra\. Ficticia/, /Admin Ficticia/, /Familia/, /Autorización ficticia local/, /Centro [Ff]icticio/, /Prueba/]
const SUSPECT = /[áéíóúñ¿¡]|\b(?:el|los|las|del|que|para|con|una|por|pero|está|tenés|podés|revisá|guardá|ingresá|cargá|hoy|mañana|ayer|todavía|ningún|ninguna)\b/i
const BRAND = /\b(?:La Bata Gris|Bata Gris|BataGris)\b/g
const LANGUAGE_NAMES = /\bEspañol\b/g

const results = { at: new Date().toISOString(), pages: [], failures: [], suspects: [] }
const fail = (where, message) => {
  results.failures.push({ where, message })
  console.error(`✗ ${where}: ${message}`)
}
let browser

async function open(base, width, storageState) {
  const context = await browser.newContext({
    viewport: { width, height: width >= 1024 ? 900 : 844 },
    locale: "en-US",
    timezoneId: "America/Argentina/Buenos_Aires",
    serviceWorkers: "block",
    ...(storageState ? { storageState } : {}),
  })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  // Sin sesión, el idioma lo fija la cookie (la negociación del navegador sigue apagada hasta el lanzamiento).
  await context.addCookies([{ name: "bg-locale", value: "en-US", url: base }])
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  const consoleIssues = []
  page.on("console", (m) => {
    if (/\[i18n\]|MISSING_MESSAGE|IntlError/.test(m.text())) consoleIssues.push(m.text().slice(0, 200))
  })
  page.on("pageerror", (e) => consoleIssues.push(`pageerror: ${e.message.slice(0, 200)}`))
  page.on("dialog", (d) => d.dismiss())
  return { context, page, consoleIssues }
}

const settle = (page) =>
  page
    .waitForFunction(() => !/Cargando|Comprobando|Loading your|Checking your access/.test(document.body.innerText), null, { timeout: 30000 })
    .catch(() => {})

async function login(base, account, care) {
  const { context, page } = await open(base, 390)
  await context.clearCookies()
  await page.goto(`${base}/login${care ? "?care=1&modo=ingresar" : ""}`, { waitUntil: "networkidle" })
  await page.getByLabel(care ? "Tu email" : "Email", { exact: true }).fill(account.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(account.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  const r = await page.request.put(`${base}/api/account/locale`, { data: { locale: "en-US" } })
  assert.equal(r.status(), 200, `no se pudo pasar ${account.email} a inglés (${r.status()})`)
  const state = await context.storageState()
  await context.close()
  return state
}
async function backToSpanish(base, state) {
  const { context, page } = await open(base, 390, state)
  const r = await page.request.put(`${base}/api/account/locale`, { data: { locale: "es-AR" } })
  if (r.status() !== 200) fail(base, `no se pudo volver la cuenta al español (${r.status()})`)
  await context.close()
}

async function sweep(label, base, route, state) {
  if (only && !label.startsWith(only)) return
  if (routeIndex++ % partN !== partK - 1) return
  const where = `${label} ${route}`
  for (const width of [390, 320, 1440]) {
    const { context, page, consoleIssues } = await open(base, width, state)
    try {
      // Algunas pantallas dejan un pedido largo abierto (también en español): «load» y después red quieta con tope.
      const response = await page.goto(`${base}${route}`, { waitUntil: "load" })
      await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {})
      await settle(page)
      await page.waitForTimeout(400)
      const status = response?.status() ?? 0
      if (status >= 400) fail(`${where} @${width}`, `HTTP ${status}`)
      const lang = await page.evaluate(() => document.documentElement.lang)
      if (lang !== "en-US") fail(`${where} @${width}`, `lang=${lang}`)
      const { text, attrs, overflow } = await page.evaluate(() => {
        const attrs = []
        for (const el of document.querySelectorAll("[aria-label],[title],[placeholder],img[alt]"))
          for (const a of ["aria-label", "title", "placeholder", "alt"]) {
            const v = el.getAttribute(a)
            if (v && v.trim()) attrs.push(v.trim())
          }
        return {
          text: document.body.innerText,
          attrs,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }
      })
      const lines = [...text.split("\n"), ...attrs].map((l) => l.trim()).filter(Boolean)
      for (const line of lines) {
        const raw = line.match(RAW_KEY)
        if (raw) fail(`${where} @${width}`, `clave sin traducir: ${raw[0]}`)
        for (const fragment of fragments) if (line.includes(fragment)) fail(`${where} @${width}`, `español: «${fragment.slice(0, 80)}»`)
        const bare = line.replace(BRAND, "").replace(LANGUAGE_NAMES, "")
        if (width === 390 && SUSPECT.test(bare) && !FIXTURE_TEXT.some((re) => re.test(line))) results.suspects.push({ where, line: line.slice(0, 160) })
      }
      if (width === 320 && overflow > 1) fail(`${where} @320`, `desborde horizontal de ${overflow}px`)
      for (const issue of consoleIssues) fail(`${where} @${width}`, `consola: ${issue}`)
      const name = `${label}${route.replace(/[^a-z0-9]+/gi, "-")}`.replace(/-+$/, "")
      await page.screenshot({ path: path.join(out, `${name}-${width}.png`), fullPage: width !== 1440 })
      results.pages.push({ label, route, width, status, lang })
    } catch (e) {
      fail(`${where} @${width}`, `error: ${e.message.split("\n")[0].slice(0, 200)}`)
    } finally {
      await context.close()
    }
  }
  console.log(`· ${where}`)
}

let states = {}
try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })

  // Público, sin sesión (cookie en-US).
  for (const route of ["/", "/privacidad", "/login", "/login?care=1", "/login?care=1&modo=ingresar", "/login/recuperar", "/login/cuidado/conoce", "/login/cuidado/planes", "/login/cuidado/prueba-vencida", "/invite/no-existe", "/reset-password/no-existe", `/invite/care/${f.pendingInviteToken}`])
    await sweep("publico", MEDICO, route)

  states.doctor = await login(MEDICO, f.accounts.doctor, false)
  for (const route of ["/inicio", "/schedule", "/patients", "/patients/new", `/patients/${f.alex}`, `/patients/${f.alex}/care-summaries`, "/consultations", "/consultations/new", "/metrics", "/metrics/population", "/metrics/records", "/profile"])
    await sweep("medico", MEDICO, route, states.doctor)

  states.admin = await login(MEDICO, f.accounts.admin, false)
  for (const route of ["/admin", "/admin/cuidado", "/admin/hospitals", "/admin/uso", "/admin/web"]) await sweep("admin", MEDICO, route, states.admin)

  states.camila = await login(CUIDADO, f.accounts.camila, true)
  const circle = f.circleSol
  for (const route of [
    "/cuidado", "/cuidado/hoy", "/cuidado/diario", "/cuidado/gastos", "/cuidado/turnos", "/cuidado/bienestar", "/cuidado/bienestar/perfil",
    "/cuidado/bienestar/semana", "/cuidado/bienestar/sobrecarga", "/cuidado/bienestar/sobrecarga/historial", "/cuidado/para-vos", "/cuidado/red",
    "/cuidado/perfil", "/cuidado/agregar", "/cuidado/bienvenida",
    `/cuidado/${circle}`, `/cuidado/${circle}/avisos`, `/cuidado/${circle}/diario`, `/cuidado/${circle}/diario/resumen`, `/cuidado/${circle}/gastos`,
    `/cuidado/${circle}/habitos`, `/cuidado/${circle}/indicaciones`, `/cuidado/${circle}/integrantes`, `/cuidado/${circle}/medicacion`,
    `/cuidado/${circle}/tramites`, `/cuidado/${circle}/turnos`,
  ])
    await sweep("cuidado", CUIDADO, route, states.camila)
} finally {
  for (const [who, state] of Object.entries(states)) await backToSpanish(who === "camila" ? CUIDADO : MEDICO, state).catch((e) => fail(who, e.message))
  await browser?.close()
  fs.writeFileSync(path.join(out, "resultados.json"), JSON.stringify(results, null, 2) + "\n")
}
const uniqueSuspects = [...new Map(results.suspects.map((s) => [s.line, s])).values()]
console.log(`\n${results.pages.length} vistas, ${results.failures.length} falla(s), ${uniqueSuspects.length} sospecha(s) para revisar (en ${out}/resultados.json).`)
if (uniqueSuspects.length) console.log(uniqueSuspects.slice(0, 60).map((s) => `  ? ${s.where}: ${s.line}`).join("\n"))
process.exit(results.failures.length ? 1 : 0)
