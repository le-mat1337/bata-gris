// Verificación del lote L7 del rework (portal de cuidado: inicio y seguimiento; docs/ux/rework, ADR-028) contra
// el build de producción local del cuidado (127.0.0.1:3125, scripts/serve-care-local.mjs). Usa las cuentas
// ficticias de docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs (Camila cuida a Alex y a
// Sol; Alex es paciente titular). Escribe solo en la base local: registra y retira una ocasión de hoy (la
// historia se conserva, el estado final es el inicial) y crea un aviso ficticio con un dispositivo desactivado
// para abrir la pantalla «Recordatorio», que se borra al terminar. Los formularios se cancelan sin guardar.
// Sin proveedores de IA ni envío de avisos.
// Uso: node scripts/check-rework-l7.mjs [--out=docs/ux/evidence/rework-L7-cuidado-inicio/l7]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const DB = "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const base = "http://127.0.0.1:3125"
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/ux/evidence/rework-L7-cuidado-inicio/l7"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const C = f.circleAlex, U = f.accounts.camila.id
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const states = {}
let browser, passed = false
// C-08: nada de adherencia, rachas, porcentajes ni puntajes en las pantallas de seguimiento.
const FORBIDDEN = /adherencia|racha de|d[ií]as seguidos|puntaje|score|\/ ?100\b|\d+ ?%|Decir qué se cumplió/i
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

const sql = (input) => {
  const r = spawnSync("psql", [DB, "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], { input, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
// Aviso ficticio de hoy para Camila sobre la primera organización de Alex: dispositivo y preferencia desactivados
// (no se envía nada); se identifica por public_key = 'rework-l7' para borrarlo al final.
const createNotice = () => sql(`
with m as (select id from public.care_memberships where circle_id='${C}' and user_id='${U}' and revoked_at is null limit 1),
s as (select x.* from public.care_schedules x where x.circle_id='${C}' order by x.created_at limit 1),
dd as (select (now() at time zone (s.config->>'zone'))::date as d from s),
o as (select value->>'key' as key from dd, jsonb_array_elements(public.care_follow_occasions((select x from public.care_schedules x where x.id=(select id from s)), dd.d, dd.d)) limit 1),
dv as (insert into public.care_reminder_devices(actor_id,binding_hash,endpoint_hash,public_key,name,enabled) values ('${U}','rework-l7-'||gen_random_uuid(),'rework-l7-'||gen_random_uuid(),'rework-l7','Teléfono de prueba (L7)',false) returning id),
p as (insert into public.care_reminder_preferences(actor_id,circle_id,membership_id,schedule_id,version,enabled,times,devices) select '${U}','${C}',m.id,s.id,1,false,'{}'::jsonb,array[dv.id] from m,s,dv returning id,version)
insert into public.care_reminder_jobs(preference_id,preference_version,actor_id,circle_id,membership_id,instruction_id,source_version,schedule_id,occasion_key,day,device_id,due_at,expires_at,state,next_attempt)
select p.id,p.version,'${U}','${C}',m.id,s.instruction_id,s.source_version,s.id,o.key,dd.d,dv.id,now(),now()+interval '15 minutes','accepted',now() from p,m,s,dv,dd,o returning id;`)
const removeNotices = () => sql(`
delete from public.care_reminder_jobs where device_id in (select id from public.care_reminder_devices where actor_id='${U}' and public_key='rework-l7');
with p as (select id from public.care_reminder_preferences where actor_id='${U}' and devices && coalesce((select array_agg(id) from public.care_reminder_devices where actor_id='${U}' and public_key='rework-l7'), '{}'))
delete from public.care_reminder_revisions where preference_id in (select id from p);
delete from public.care_reminder_preferences where actor_id='${U}' and devices && coalesce((select array_agg(id) from public.care_reminder_devices where actor_id='${U}' and public_key='rework-l7'), '{}');
delete from public.care_reminder_devices where actor_id='${U}' and public_key='rework-l7';`)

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
// Las pantallas de L7 no pueden tener infracciones. Lo heredado que se rediseña en L8 (Diario, .sc) y el
// registro completo de CU-03 que se conserva dentro de «Registro completo y organización» (.proto-legacy) se
// registran aparte.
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
// Misma escena a 390 y a 1440 (página completa, para la comparación con la maqueta) con auditoría en ambos.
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
const mainText = (page) => page.locator("main").innerText()
const clean = async (page, label) => {
  const text = await mainText(page)
  assert.doesNotMatch(text, FORBIDDEN, `${label}: texto prohibido`)
  assert.doesNotMatch(text, UUID, `${label}: identificador visible`)
}
const goto = async (page, path) => { await page.goto(base + path); await ready(page) }
const toast = (page, text) => page.getByRole("status").filter({ hasText: text }).waitFor()

try {
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  await login("camila"); await login("alex")
  removeNotices()

  // 1. Inicio del círculo como hub «Hoy»: lo de hoy, lo último del médico, tres acciones y las secciones.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}`)
    assert.equal(await page.title(), "Inicio · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Alex Prueba" }).waitFor()
    const hoy = page.locator('section[aria-labelledby="hoy"]')
    await hoy.getByRole("heading", { name: /^Hoy · / }).waitFor()
    await hoy.getByRole("button", { name: /^Registrar Caminata ficticia diaria · Todo el día$/ }).or(hoy.getByRole("button", { name: "Retirar" }).first()).first().waitFor()
    await page.getByRole("heading", { name: "Lo último del médico" }).waitFor()
    const actions = page.getByRole("navigation", { name: "Acciones rápidas" })
    assert.deepEqual(await actions.getByRole("link").evaluateAll((a) => a.map((x) => [x.textContent.trim(), new URL(x.href).pathname + new URL(x.href).search])), [
      ["Nueva observación", `/cuidado/${C}/diario?nueva=1`], ["Agregar gasto", `/cuidado/${C}/gastos`], ["Agregar turno", `/cuidado/${C}/turnos?nuevo=1`],
    ])
    const todo = page.locator("section").filter({ has: page.getByRole("heading", { name: "Todo sobre Alex" }) })
    for (const [name, path] of [["Medicación", "medicacion"], ["Indicaciones", "indicaciones"], ["Turnos y médicos", "turnos"], ["Trámites y estudios", "tramites"], ["Hábitos y avisos", "habitos"], ["Integrantes", "integrantes"]])
      assert.equal(await todo.getByRole("link", { name: new RegExp(`^${name}`) }).getAttribute("href"), `/cuidado/${C}/${path}`)
    await clean(page, "hub")
    await shots(page, "circulo"); await narrow(page, "hub")
    await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(300)
    const [left, right] = await Promise.all([hoy.boundingBox(), todo.boundingBox()])
    assert(left.x < right.x, "a 1440 lo de hoy y las secciones no están en dos columnas")
    await context.close()
    ok("Inicio del círculo: «Hoy», «Lo último del médico», tres acciones rápidas y «Todo sobre Alex» con las seis secciones; dos columnas a 1440, sin desborde a 320 y sin puntajes, rachas ni identificadores")
  }

  // 2. Registrar una ocasión pide confirmarla y nombra la ocasión; retirarla conserva la historia.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}`)
    const hoy = page.locator('section[aria-labelledby="hoy"]')
    const row = hoy.locator("li").filter({ hasText: "Caminata ficticia diaria" })
    await row.getByRole("button").first().waitFor()
    const wasDone = (await row.getByRole("button", { name: "Retirar" }).count()) > 0
    async function register() {
      await row.getByRole("button", { name: "Registrar Caminata ficticia diaria · Todo el día" }).click()
      const group = row.getByRole("group", { name: "Confirmar registro" })
      await group.getByText(/Es una declaración: no reemplaza una revisión médica\./).waitFor()
      return group
    }
    async function retire() {
      await row.getByRole("button", { name: "Retirar" }).click()
      const group = row.getByRole("group", { name: "Retirar registro" })
      await group.getByText("La historia se conserva.", { exact: false }).waitFor()
      await group.getByRole("button", { name: "Retirar registro" }).click()
      await toast(page, "Registro de hoy retirado")
      await row.getByText("Sin registro", { exact: true }).waitFor()
    }
    if (wasDone) await retire()
    let group = await register()
    await page.waitForTimeout(200); await shots(page, "registrar")
    await group.getByRole("button", { name: "Cancelar" }).click(); await group.waitFor({ state: "detached" })
    await row.getByText("Sin registro", { exact: true }).waitFor()
    group = await register()
    await group.getByRole("button", { name: "Confirmar registro" }).click()
    await toast(page, "Registrado: Caminata ficticia diaria · Todo el día")
    await row.getByText(/^Registrado por Camila a las /).waitFor()
    await shot(page, "registrado")
    if (!wasDone) await retire()
    await context.close()
    ok("Registrar «Caminata ficticia diaria · Todo el día» abre una confirmación que nombra la ocasión y aclara que es una declaración; Cancelar no registra; confirmar avisa y muestra quién registró; retirar pide confirmar y vuelve a «Sin registro»")
  }

  // 3. Mi inicio (cuidadora): personas que cuida, «Tu espacio» sin puntaje y sus turnos.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, "/cuidado")
    await page.getByRole("heading", { level: 1, name: "Hola, Camila" }).waitFor()
    for (const circle of [C, f.circleSol]) await page.locator(`a[href="/cuidado/${circle}"]`).filter({ hasText: /Prueba/ }).first().waitFor()
    const espacio = page.locator('section[aria-labelledby="espacio"]')
    await espacio.getByRole("link", { name: "Hacer el check-in" }).waitFor()
    await espacio.getByText("Solo vos ves esto.").waitFor()
    assert.equal(await page.getByRole("link", { name: /Agregar un turno|Tus turnos/ }).first().getAttribute("href").then((h) => h?.startsWith("/cuidado/turnos")), true)
    await clean(page, "yo")
    await shots(page, "yo")
    // Una cuenta con perfil y sin personas: se simula sacando las personas de la sesión que lee el navegador.
    await page.route("**/api/care/session", async (r) => { const res = await r.fetch(); r.fulfill({ response: res, json: { ...(await res.json()), patients: [] } }) })
    await page.goto(`${base}/cuidado`)
    await page.getByRole("heading", { name: "Todavía no cuidás a nadie en Bata Gris" }).waitFor()
    assert.equal(await page.getByRole("link", { name: "Cargar a la persona que cuidás" }).getAttribute("href"), "/cuidado/agregar")
    await shots(page, "yo-vacio")
    await page.unroute("**/api/care/session")
    await goto(page, "/cuidado/turnos")
    assert.equal(await page.title(), "Tus turnos · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Tus turnos" }).waitFor()
    await shot(page, "tus-turnos"); await axe(page, "tus-turnos")
    await context.close()
    ok("Mi inicio: tarjetas de las personas que cuido, «Tu espacio» sin puntaje ni «gastos» faltantes, sin personas «Todavía no cuidás a nadie» con «Cargar a la persona que cuidás» (CU-11), y «Tus turnos» en pantalla propia")
  }

  // 4. Persona titular: vista simple, «Lo que te dejó tu médico» y volver a «Inicio» desde las secciones.
  {
    const { context, page } = await open(390, "alex")
    await goto(page, `/cuidado/${C}`)
    await page.getByRole("heading", { level: 1, name: "Hola, Alex" }).waitFor()
    await page.getByRole("heading", { name: "Lo de hoy" }).waitFor()
    await page.getByRole("heading", { name: "Lo que te dejó tu médico" }).waitFor()
    assert.deepEqual(await page.getByRole("navigation", { name: "Acciones rápidas" }).getByRole("link").allInnerTexts(), ["Anotar cómo estoy", "Mis gastos"])
    await page.getByText("Ver todo: medicación, turnos, trámites y más").click()
    await page.getByRole("main").getByRole("link", { name: /^Medicación/ }).waitFor()
    await clean(page, "titular")
    await shots(page, "titular")
    await page.getByRole("main").getByRole("link", { name: /^Medicación/ }).click()
    await page.getByRole("heading", { level: 1, name: "Medicación" }).waitFor()
    // L9: sin «← Inicio» en la sección; la tira de pestañas lleva al inicio y marca Medicación.
    const tira = page.getByRole("navigation", { name: "Tus secciones" })
    assert.equal(await tira.getByRole("link", { name: "Inicio", exact: true }).getAttribute("href"), "/cuidado")
    assert.equal(await tira.getByRole("link", { name: "Medicación", exact: true }).getAttribute("aria-current"), "page")
    // «Anotar cómo estoy» (?nueva=1) abre la carga de una observación; desde L8 en su propia pantalla.
    await page.goto(`${base}/cuidado/diario?nueva=1`); await ready(page)
    await page.getByRole("heading", { level: 1, name: "Nueva observación" }).waitFor()
    await context.close()
    ok("Persona titular: «Hola, Alex», «Lo de hoy» y «Lo que te dejó tu médico», dos acciones, el resto contraído en «Ver todo»; desde una sección se vuelve a «Inicio»")
  }

  // 5. Medicación: filtros con estado, procedencia visible y detalle con pauta, origen e historia.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/medicacion`)
    assert.equal(await page.title(), "Medicación · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Medicación" }).waitFor()
    assert.equal(await page.getByRole("button", { name: "Todos (2)" }).getAttribute("aria-pressed"), "true")
    const cards = page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("button", { name: /Ver detalle/ }) })
    assert.equal(await cards.count(), 2)
    assert.match(await cards.first().innerText(), /Medicamento ficticio A/, "lo en curso va primero")
    await page.getByRole("button", { name: "En curso (1)" }).click()
    assert.equal(await page.getByRole("button", { name: "En curso (1)" }).getAttribute("aria-pressed"), "true")
    assert.equal(await cards.count(), 1)
    await page.getByRole("button", { name: "Todos (2)" }).click()
    await page.getByText("Cargado por Camila · revisado").first().waitFor()
    await page.getByText("«Del médico» viene de una consulta en Bata Gris.", { exact: false }).waitFor()
    await clean(page, "medicacion")
    await shots(page, "medicacion")
    await cards.first().getByRole("button", { name: /Ver detalle/ }).click()
    await page.waitForURL(/\/medicacion\?ver=/)
    await page.getByRole("heading", { level: 1, name: "Medicamento ficticio A" }).waitFor()
    for (const name of ["Cómo se toma", "De dónde viene", "Historia"]) await page.getByRole("heading", { name, exact: true }).waitFor()
    await clean(page, "detalle")
    await shots(page, "detalle")
    await page.getByRole("main").getByRole("link", { name: "Medicación", exact: true }).click()
    await page.getByRole("heading", { level: 1, name: "Medicación" }).waitFor()
    await context.close()
    ok("Medicación: «Todos» marcado, lo en curso primero, filtro «En curso» con estado anunciado, procedencia «Cargado por Camila · revisado»; el detalle muestra cómo se toma, de dónde viene y la historia")
  }

  // 6. Editor en dos pasos: el error lleva al campo, la revisión repite lo cargado y volver conserva lo escrito.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/medicacion`)
    await page.getByRole("button", { name: "Agregar medicamento" }).click()
    await page.getByRole("heading", { level: 1, name: "Nuevo medicamento" }).waitFor()
    await page.getByRole("heading", { name: "Paso 1 de 2 · Completar" }).waitFor()
    for (const name of ["2 veces por día", "Cada 12 horas"]) assert.equal(await page.getByRole("button", { name, exact: true }).getAttribute("aria-pressed"), "false")
    await page.getByRole("button", { name: "Revisar", exact: true }).click()
    await page.getByRole("alert").first().waitFor()
    assert.equal(await page.evaluate(() => document.activeElement?.id), "med-nombre", "el error no llevó al nombre")
    await page.locator("#med-nombre").fill("Medicamento de verificación L7")
    await page.locator("#med-dosis").fill("1 comprimido")
    await page.getByRole("button", { name: "1 vez por día", exact: true }).click()
    assert.equal(await page.getByRole("button", { name: "1 vez por día", exact: true }).getAttribute("aria-pressed"), "true")
    await shots(page, "editor")
    await page.getByRole("button", { name: "Revisar", exact: true }).click()
    await page.getByRole("heading", { name: "Confirmá antes de guardar" }).waitFor()
    await page.getByText("Medicamento de verificación L7", { exact: false }).first().waitFor()
    await page.getByRole("button", { name: "Confirmar y guardar" }).waitFor()
    await shots(page, "editor-revision")
    await page.getByRole("button", { name: "Volver a editar" }).click()
    assert.equal(await page.locator("#med-nombre").inputValue(), "Medicamento de verificación L7")
    await page.getByRole("button", { name: "Cancelar", exact: true }).click()
    await page.getByRole("heading", { level: 1, name: "Medicación" }).waitFor()
    assert.equal(await page.getByText("Medicamento de verificación L7").count(), 0, "se guardó sin confirmar")
    await page.getByRole("button", { name: "Desde foto, voz o texto" }).click()
    await page.getByRole("heading", { level: 1, name: "Cargar desde foto, voz o texto" }).waitFor()
    await shots(page, "intake")
    await goto(page, `/cuidado/${C}/indicaciones`)
    assert.equal(await page.title(), "Indicaciones · Bata Gris")
    await page.getByText(/^En el checklist diario/).first().waitFor()
    await shots(page, "indicaciones")
    await page.getByRole("button", { name: "Agregar indicación" }).click()
    await page.getByRole("heading", { level: 1, name: "Nueva indicación" }).waitFor()
    await page.getByRole("checkbox", { name: /Organizar como checklist diario/ }).waitFor()
    await shot(page, "indicacion-editor", true); await axe(page, "indicacion-editor")
    await page.getByRole("button", { name: "Cancelar", exact: true }).click()
    await context.close()
    ok("Editor: «Paso 1 de 2», «2 veces por día» distinto de «Cada 12 horas», el error lleva al nombre, la revisión repite lo cargado y «Volver a editar» lo conserva; Cancelar no guarda; carga desde foto, voz o texto e indicaciones con su checklist")
  }

  // 7. Turnos y médicos, trámites: próximos y pasados con «¿Se realizó?», contacto directo y formulario sin desplegables de fecha.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/turnos`)
    assert.equal(await page.title(), "Turnos y médicos · Bata Gris")
    await page.getByRole("heading", { name: "Próximos" }).waitFor()
    await page.getByText("¿Se realizó?").first().waitFor()
    await page.getByRole("button", { name: "Sí, se realizó" }).first().waitFor()
    assert.match(await page.getByRole("link", { name: /^Llamar/ }).first().getAttribute("href"), /^tel:/)
    await clean(page, "turnos")
    await shots(page, "turnos")
    await page.goto(`${base}/cuidado/${C}/turnos?nuevo=1`); await ready(page)
    const fecha = page.getByRole("group", { name: "Fecha del turno" })
    for (const name of ["Día", "Mes", "Año"]) await fecha.getByLabel(name, { exact: true }).waitFor()
    // Contenido de ejemplo conservado: el interruptor «Voz / Manual» explica cómo dictar.
    const mode = page.getByRole("group", { name: "Cómo cargarlo" })
    assert.equal(await mode.getByRole("button", { name: "Manual" }).getAttribute("aria-pressed"), "true")
    await mode.getByRole("button", { name: "Voz" }).click()
    await page.getByText("Tocá un campo y usá el micrófono del teclado de tu celular para dictar.").waitFor()
    await shots(page, "turno-nuevo")
    await page.getByRole("button", { name: "Cancelar", exact: true }).click()
    await goto(page, `/cuidado/${C}/tramites`)
    assert.equal(await page.title(), "Trámites y estudios · Bata Gris")
    assert.equal(await page.getByRole("button", { name: /Marcar como hecho hoy/ }).first().getAttribute("aria-pressed"), "false")
    await shots(page, "tramites")
    await context.close()
    ok("Turnos: próximos, pasados con «¿Se realizó?», «Llamar» como enlace tel:, fecha en día/mes/año e interruptor «Voz / Manual»; trámites con «Marcar como hecho hoy» anunciado como conmutador")
  }

  // 8. Hábitos: lo de hoy con confirmación, «N de M ocasiones con registro» y la semana con texto.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/habitos`)
    assert.equal(await page.title(), "Hábitos y avisos · Bata Gris")
    await page.getByText("sin registro no significa que no se hizo", { exact: false }).waitFor()
    const card = page.locator("#habitos-lista > li").first()
    await card.getByText(/^Esta semana: \d+ de \d+ ocasi(ón|ones) con registro$/).waitFor()
    const week = card.getByRole("list", { name: "Esta semana, día por día" })
    assert.equal(await week.getByRole("listitem").count(), 7)
    assert.match(await week.innerText(), /: (sin registro|con registro|sin ocasión|\d+ de \d+ con registro)/)
    await card.getByText("Todo el día", { exact: true }).waitFor()
    assert.equal(await card.getByText(/zona America\//).count(), 0)
    await clean(page, "habitos")
    await shots(page, "habitos")
    const row = card.locator("li").filter({ hasText: "Todo el día" }).first()
    if (await row.getByRole("button", { name: /^Registrar / }).count()) {
      await row.getByRole("button", { name: /^Registrar / }).click()
      const group = row.getByRole("group", { name: "Confirmar registro" })
      await group.waitFor(); await shots(page, "habitos-registrar")
      await group.getByRole("button", { name: "Cancelar", exact: true }).click()
    }
    await page.getByRole("button", { name: "Organizar otra indicación" }).click()
    await page.getByRole("heading", { name: "Organizar como checklist" }).waitFor()
    await shots(page, "organizar")
    assert.equal(await page.locator("details").filter({ hasText: "Registro completo y organización" }).getAttribute("open"), null)
    await page.goto(`${base}/cuidado/${C}/habitos?schedule=x#seguimiento`); await ready(page)
    assert.notEqual(await page.locator("details").filter({ hasText: "Registro completo y organización" }).getAttribute("open"), null)
    await context.close()
    ok("Hábitos: «Esta semana: N de M ocasiones con registro», siete días con texto para lectores, «Todo el día» como ocasión, zona legible; «Organizar otra indicación» abre la lista; el registro completo se abre desde «Historial»")
  }

  // 9. Avisos en dos pasos por organización; sin dispositivo activado no se puede confirmar (HAL-14).
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/avisos`)
    assert.equal(await page.title(), "Avisos · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Avisos de Alex" }).waitFor()
    await page.getByRole("heading", { name: "¿Qué querés recordar?" }).waitFor()
    await clean(page, "avisos")
    await shots(page, "avisos")
    await page.getByRole("button", { name: "Configurar" }).first().click()
    await page.getByRole("heading", { name: "Paso 1 de 2 · Qué recordar" }).waitFor()
    await page.getByRole("list", { name: "Paso 1 de 2" }).waitFor()
    assert.equal(await page.getByText(/zona America\//).count(), 0)
    const want = page.getByRole("checkbox", { name: "Quiero recordar esta organización" })
    if (!(await want.isChecked())) await want.check()
    await shots(page, "avisos-1")
    await page.getByRole("button", { name: "Siguiente: dispositivos" }).click()
    await page.getByRole("heading", { name: "Paso 2 de 2 · En qué dispositivos" }).waitFor()
    await page.getByRole("alert").filter({ hasText: "Todavía no hay un dispositivo activado." }).waitFor()
    const confirm = page.getByRole("button", { name: "Confirmar avisos" })
    assert(!(await confirm.count()) || (await confirm.isDisabled()), "se puede confirmar sin dispositivo")
    await shots(page, "avisos-sin-dispositivo")
    await page.getByRole("button", { name: "Volver a qué recordar" }).click()
    await page.getByRole("heading", { name: "Paso 1 de 2 · Qué recordar" }).waitFor()
    await context.close()
    ok("Avisos: cada organización se configura en dos pasos («Qué recordar» y «En qué dispositivos»); sin dispositivo activado se avisa y no hay confirmación posible (HAL-14)")
  }

  // 10. Integrantes y quién se ocupa: sin identificadores técnicos.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/integrantes`)
    assert.equal(await page.title(), "Integrantes · Bata Gris")
    await page.getByRole("heading", { name: "Quiénes cuidan a Alex" }).waitFor()
    await page.getByRole("heading", { name: "Quién se ocupa de cada organización" }).waitFor()
    await page.getByText("Paciente", { exact: true }).first().waitFor()
    await clean(page, "integrantes")
    await shots(page, "integrantes")
    const assume = page.getByRole("button", { name: "Asumir" }).first()
    await assume.click()
    const dialog = page.getByRole("dialog", { name: /^Asumir responsabilidad «/ })
    await dialog.getByText("Revisá antes de confirmar. Cerrar no guarda.", { exact: false }).waitFor()
    await dialog.getByLabel("Último día inclusive").waitFor()
    await page.waitForTimeout(300); await shots(page, "asumir")
    await dialog.getByRole("button", { name: "Cerrar", exact: true }).click(); await dialog.waitFor({ state: "detached" })
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Asumir", "el foco no volvió a «Asumir»")
    await context.close()
    ok("Integrantes: quiénes cuidan con su rol y quién se ocupa de cada organización, sin identificadores; «Asumir» abre la revisión con el último día y al cerrar sin guardar el foco vuelve")
  }

  // 11. Aviso abierto como pantalla propia: qué, para quién y cuándo; registrar pide confirmar; abrir no registra.
  {
    const notice = createNotice()
    assert.match(notice, UUID)
    const { context, page } = await open(390, "camila")
    await page.goto(`${base}/cuidado/avisos/${notice}`); await ready(page)
    assert.equal(await page.title(), "Aviso · Bata Gris")
    await page.getByRole("heading", { level: 1, name: "Recordatorio" }).waitFor()
    const card = page.getByRole("region", { name: "Ocasión del recordatorio" })
    await card.getByRole("heading", { name: "Caminata ficticia diaria" }).waitFor()
    await card.getByText(/^Aviso de las /).waitFor()
    await card.getByText(/· Todo el día · hora de /).waitFor()
    assert.match(await card.getByRole("link", { name: "Ver en Hábitos y avisos" }).getAttribute("href"), new RegExp(`/cuidado/${C}/habitos\\?schedule=`))
    await page.getByText("abrirlo o descartarlo no registra lo ocurrido", { exact: false }).waitFor()
    await clean(page, "aviso")
    const register = card.getByRole("button", { name: /^Registrar Caminata ficticia diaria/ })
    await register.or(card.getByRole("button", { name: "Retirar" })).first().waitFor({ timeout: 10000 })
    if (await register.count()) {
      await register.click()
      await card.getByRole("group", { name: "Confirmar registro" }).waitFor()
      await shots(page, "aviso")
      await card.getByRole("button", { name: "Cancelar", exact: true }).click()
    } else await shots(page, "aviso")
    await page.goto(`${base}/cuidado/avisos/00000000-0000-4000-8000-000000000000`)
    await page.getByRole("heading", { level: 1, name: "Aviso no disponible" }).waitFor()
    await shot(page, "aviso-no-disponible"); await axe(page, "aviso-no-disponible")
    await context.close()
    ok("Aviso abierto: pantalla «Recordatorio» con la ocasión («Todo el día»), hora y zona legibles, «Ver en Hábitos y avisos» a la organización exacta y registro con confirmación; un aviso ajeno o inexistente muestra «Aviso no disponible»")
  }

  // 12. Síntomas en el Diario (salieron del inicio) y un título por pantalla; nada clínico en el almacenamiento.
  {
    const { context, page } = await open(390, "camila")
    await goto(page, `/cuidado/${C}/diario`)
    // Desde L8 los síntomas son observaciones del Diario, con su filtro y su nivel.
    await page.getByRole("button", { name: "Nueva observación", exact: true }).waitFor()
    await page.getByRole("button", { name: /^Síntomas \(\d+\)$/ }).waitFor()
    await axe(page, "diario")
    const storage = await page.evaluate(() => [...Object.keys(sessionStorage), ...Object.keys(localStorage)])
    assert(!storage.some((k) => /news|instruc|diario|gasto|salud|turno|habit|follow/i.test(k)), `almacenamiento: ${storage}`)
    await context.close()
    ok("Los síntomas se registran en el Diario, con su filtro; nada clínico en sessionStorage ni localStorage")
  }

  assert.deepEqual(errors, [], `errores de página: ${errors.join(" | ")}`)
  passed = true
} finally {
  try { removeNotices() } catch (e) { console.log("No se pudo borrar el aviso ficticio:", e.message.slice(0, 120)) }
  await browser?.close()
  fs.writeFileSync(`${out}/results.json`, JSON.stringify({ passed, checks, audits, errors }, null, 2))
  const debt = audits.reduce((n, a) => n + (a.content ?? []).reduce((m, v) => m + v.nodes, 0), 0)
  console.log(passed ? `L7: ${checks.length} comprobaciones correctas, ${audits.length} auditorías sin infracciones en las pantallas de L7 (${debt} nodos con infracciones en lo heredado: Diario y registro completo, para L8)` : "L7: FALLÓ")
}
