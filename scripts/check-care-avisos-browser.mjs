// C2b (minuta UX del 29/10, ADR-041): «Avisos para vos» en «Mi perfil», contra el build de producción local del cuidado
// con el doble de push de CU-06 (scripts/serve-care-local.mjs start --push-fixture --port=3125): el transporte desvía los
// envíos al sumidero cifrado local (scripts/fixtures/care-push-sink.mjs, que esta prueba levanta) y nada sale a la red.
// Como Camila (fixtures-locales.mjs): activar este dispositivo con permiso y suscripción simulados, guardar los dos
// avisos, un ciclo del worker que llega al sumidero con «n» igual a lo pendiente en «Tu día de hoy», la pausa explícita
// y los enlaces desde «Hoy» y el check-in. Habilita el canal local con la clave de la fixture y el cron apagado, y al
// terminar deja configuración, cuenta y cron como estaban, y borra sus avisos, dispositivos y el turno «C2b».
// Uso: npm run test:care:avisos:browser [-- --out=<dir>]
import fs from "node:fs"
import assert from "node:assert/strict"
import { execFileSync, spawn, spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { pngToWebp } from "./lib/evidence-webp.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const status = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(status.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname), "Solo el servidor local")
const out = process.argv.find((a) => a.startsWith("--out="))?.slice(6) || "docs/cuidador/evidence/cu-18/capturas"
fs.mkdirSync(out, { recursive: true })
const FIXTURES = "/tmp/fidelidad-fixtures.json"
if (!fs.existsSync(FIXTURES)) execFileSync("node", ["docs/cuidador/evidence/fidelidad-ui/herramientas/fixtures-locales.mjs"], { stdio: "inherit" })
const f = JSON.parse(fs.readFileSync(FIXTURES, "utf8"))
const push = JSON.parse(fs.readFileSync("/tmp/cu06-push-config.json", "utf8"))
const camila = f.accounts.camila
const zona = "America/Argentina/Buenos_Aires"
const hoy = new Date().toLocaleDateString("en-CA", { timeZone: zona })
const db = "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
const q = (v) => "'" + String(v).replaceAll("'", "''") + "'"
function sql(text) {
  const r = spawnSync("psql", [db, "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], { input: text, encoding: "utf8" })
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
const checks = [], errors = [], audits = []
const ok = (s) => { checks.push(s); console.log("OK:", s) }
const latido = () => sql("update public.care_reminder_config set last_tick=now(),last_worker=now()")

async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    return res.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }))
  })
  audits.push({ page: label, width: page.viewportSize().width, violations: r })
  assert.deepEqual(r, [], `${label}: ${JSON.stringify(r)}`)
}
async function shot(page, name) {
  await page.waitForTimeout(200)
  const png = `${out}/${name}-${page.viewportSize().width}.png`
  await page.locator("#avisos").evaluate((e) => e.closest("section").scrollIntoView())
  await page.locator("section[aria-labelledby=avisos]").screenshot({ path: png })
}

// Estado previo, para dejarlo igual.
const antes = JSON.parse(sql(`select jsonb_build_object('config',(select to_jsonb(c) from public.care_reminder_config c),
 'cron',(select active from cron.job where jobname='care-reminders'),
 'account',(select to_jsonb(a) from public.care_reminder_accounts a where actor_id=${q(camila.id)}),
 'devices',(select coalesce(jsonb_agg(id),'[]') from public.care_reminder_devices where actor_id=${q(camila.id)}))`))
let sink, browser, turnoId = null
try {
  fs.writeFileSync("/tmp/cu06-push-scenario.json", "{}")
  sink = spawn(process.execPath, ["scripts/fixtures/care-push-sink.mjs"], { stdio: ["ignore", "pipe", "inherit"] })
  await new Promise((res, rej) => { sink.stdout.once("data", res); sink.once("exit", () => rej(Error("El sumidero no arrancó"))) })
  sql(`select cron.alter_job(jobid,active:=false) from cron.job where jobname='care-reminders';
   delete from public.care_notice_jobs where actor_id=${q(camila.id)}; delete from public.care_notice_preferences where actor_id=${q(camila.id)};
   update public.care_reminder_config set enabled=true,url=null,secret=${q(push.workerSecret)},public_key=${q(push.publicKey)},last_tick=now(),last_worker=now()`)

  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: zona })
  await context.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  // Permiso y suscripción simulados, como check-care-reminders-browser.mjs: la suscripción usa las claves de la fixture,
  // así el sumidero descifra lo que manda el worker.
  const subscription = { ...push.subscription, endpoint: `${push.subscription.endpoint}_${randomUUID()}` }
  await context.addInitScript((subscription) => {
    window.c2b = { permissions: 0, subscribed: 0, mensajes: [] }
    // Lo que la página le dice al service worker: un dispositivo nulo apaga los avisos y cierra las notificaciones.
    const enviar = ServiceWorker.prototype.postMessage
    ServiceWorker.prototype.postMessage = function (data, ...rest) { window.c2b.mensajes.push(data); return enviar.call(this, data, ...rest) }
    Object.defineProperty(Notification, "permission", { get: () => localStorage.getItem("c2b-permission") || "default" })
    Notification.requestPermission = async () => { window.c2b.permissions++; localStorage.setItem("c2b-permission", "granted"); return "granted" }
    const sub = () => ({ ...subscription, options: { applicationServerKey: null }, toJSON: () => subscription, unsubscribe: async () => { localStorage.removeItem("c2b-subscription"); return true } })
    PushManager.prototype.getSubscription = async () => (localStorage.getItem("c2b-subscription") ? sub() : null)
    PushManager.prototype.subscribe = async () => { window.c2b.subscribed++; localStorage.setItem("c2b-subscription", "yes"); return sub() }
  }, subscription)
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)))
  page.on("dialog", (d) => { errors.push(`diálogo nativo: ${d.message()}`); d.dismiss() })
  for (let intento = 0; ; intento++) {
    await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
    if (!new URL(page.url()).pathname.startsWith("/login")) break
    await page.getByLabel("Tu email", { exact: true }).fill(camila.email)
    await page.getByLabel("Contraseña", { exact: true }).fill(camila.password)
    await page.getByRole("button", { name: "Ingresar", exact: true }).click()
    if (await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 }).then(() => true, () => false)) break
    assert(intento < 1, "El ingreso de Camila no salió de /login")
  }
  const tarjeta = page.getByRole("region", { name: "Avisos para vos", exact: true })
  // Espera un texto de la tarjeta; si no aparece, el error dice qué mensajes había.
  const esperar = async (texto) => {
    try { await tarjeta.getByText(texto, { exact: true }).waitFor() }
    catch { throw Error(`No apareció «${texto}». Mensajes: ${JSON.stringify(await tarjeta.getByRole("status").allInnerTexts())}`) }
  }
  const perfil = async () => { latido(); await page.goto(`${base}/cuidado/perfil`); await tarjeta.getByRole("heading", { name: "Este dispositivo", exact: true }).waitFor() }

  // 1. La tarjeta, sin desborde y accesible.
  await perfil()
  assert(await tarjeta.getByRole("checkbox", { name: /Cada mañana, cuántas cosas tenés para hoy/ }).isEnabled(), "canal listo")
  for (const width of [390, 320, 1440]) {
    await page.setViewportSize({ width, height: 844 }); await page.waitForTimeout(300)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `desborda a ${width}`)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await shot(page, "avisos-sin-activar"); await axe(page, "avisos-sin-activar")
  ok("«Avisos para vos» en Mi perfil, sin desborde a 390, 320 y 1440, axe sin infracciones")

  // 2. Activar este dispositivo: un permiso y una suscripción, con el vínculo comprobado en el servidor.
  await tarjeta.getByLabel("Nombre de este dispositivo").fill("Teléfono C2b")
  await tarjeta.getByRole("button", { name: "Activar avisos en este dispositivo" }).click()
  await esperar("Dispositivo vinculado y comprobado. Elegí tus avisos y guardalos.")
  assert.deepEqual(await page.evaluate(() => [window.c2b.permissions, window.c2b.subscribed]), [1, 1])
  const device = sql(`select id from public.care_reminder_devices where actor_id=${q(camila.id)} and enabled and name='Teléfono C2b'`)
  assert(device, "dispositivo registrado")
  assert(await tarjeta.getByRole("checkbox", { name: /Teléfono C2b/ }).isChecked(), "este dispositivo marcado")
  ok("Activar este dispositivo: un permiso, una suscripción y el vínculo comprobado")

  // 2b. Volver a «Mi perfil» con el dispositivo vinculado no lo apaga mientras se prepara (la lectura llega antes): apagarlo
  // cerraría las notificaciones que el teléfono está mostrando.
  await page.route("**/api/care/devices", async (r) => { await new Promise((res) => setTimeout(res, 2500)); await r.continue() })
  await perfil()
  await page.waitForTimeout(4000)
  await page.unroute("**/api/care/devices")
  const alSW = await page.evaluate(() => window.c2b.mensajes)
  assert(!alSW.some((m) => m?.type === "care-device" && m.id === null), JSON.stringify(alSW))
  assert(alSW.some((m) => m?.type === "care-device" && m.id === device), JSON.stringify(alSW))
  ok("Volver a «Mi perfil» no apaga este dispositivo mientras se prepara")

  // 3. Guardar los dos avisos con sus horas por defecto y ver los próximos.
  await tarjeta.getByRole("checkbox", { name: /Cada mañana, cuántas cosas tenés para hoy/ }).check()
  await tarjeta.getByRole("checkbox", { name: /Recordatorio del check-in semanal/ }).check()
  assert.equal(await tarjeta.getByLabel("Hora del aviso de la mañana").inputValue(), "08:00")
  assert.equal(await tarjeta.getByLabel("Día", { exact: true }).inputValue(), "0")
  assert.equal(await tarjeta.getByLabel("Hora del recordatorio").inputValue(), "20:00")
  await tarjeta.getByRole("button", { name: "Guardar avisos" }).click()
  // Chromium informa la zona canónica «America/Buenos_Aires».
  await esperar("Listo. Te avisamos a la hora de Buenos Aires.")
  const guardado = JSON.parse(sql(`select to_jsonb(p) from public.care_notice_preferences p where actor_id=${q(camila.id)}`))
  assert.deepEqual([guardado.dia, guardado.dia_hora, guardado.semana, guardado.semana_dia, guardado.semana_hora, guardado.devices], [true, "08:00", true, 0, "20:00", [device]])
  assert.match(guardado.zona, /^America\/(Argentina\/)?Buenos_Aires$/)
  sql("select public.care_notice_materialize(clock_timestamp())")
  await perfil()
  const proximos = tarjeta.getByRole("list").last()
  await proximos.getByText(/Tu día · Teléfono C2b · Programado/).first().waitFor()
  await proximos.getByText(/Check-in · Teléfono C2b · Programado/).first().waitFor()
  await shot(page, "avisos-guardados"); await axe(page, "avisos-guardados")
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(300)
  await shot(page, "avisos-guardados"); await axe(page, "avisos-guardados")
  await page.setViewportSize({ width: 390, height: 844 })
  ok("Guardar el aviso de la mañana (8:00) y el del check-in (domingo 20:00): «Próximos avisos» muestra los dos")

  // 4. Un ciclo del worker: el aviso de hoy llega cifrado al sumidero con lo pendiente en «Tu día de hoy».
  const creado = await page.request.post(`${base}/api/care/circles/${f.circleAlex}/items`, { data: { id: randomUUID(), kind: "turno", expectedVersion: 0, delete: false, data: { medico: "Dra. Prueba", especialidad: "Control C2b", fecha: hoy, hora: "23:50" } } })
  assert(creado.ok(), await creado.text())
  turnoId = (await creado.json()).id
  await page.goto(`${base}/cuidado/hoy`)
  const conteo = await page.getByText(/\d+ cosas? para hoy · \d+ hechas?/).first().innerText()
  const [, total, hechas] = conteo.match(/(\d+) cosas? para hoy · (\d+) hechas?/)
  const esperado = Number(total) - Number(hechas)
  assert(esperado >= 1, conteo)
  const job = sql(`update public.care_notice_jobs set day=${q(hoy)},due_at=now()-interval '1 minute',expires_at=now()+interval '14 minutes',next_attempt=now()-interval '1 minute'
   where id=(select id from public.care_notice_jobs where actor_id=${q(camila.id)} and kind='dia' order by due_at limit 1) returning id;
   update public.care_notice_preferences set since=now()-interval '1 hour' where actor_id=${q(camila.id)};
   update public.care_reminder_accounts set since=now()-interval '1 hour' where actor_id=${q(camila.id)};
   update public.care_reminder_devices set since=now()-interval '1 hour' where id=${q(device)}`).split("\n")[0]
  const worker = await fetch(`${base}/api/care/reminder-worker`, { method: "POST", headers: { "Content-Type": "application/json", "x-care-worker-secret": push.workerSecret }, body: "{}" })
  assert.equal(worker.status, 200, await worker.text())
  const mensajes = await (await fetch("http://127.0.0.1:3136/messages")).json()
  const llegado = mensajes.find((m) => m.payload.id === job)
  assert(llegado, JSON.stringify(mensajes.map((m) => m.payload)))
  assert.deepEqual(Object.keys(llegado.payload).sort(), ["device", "expires", "id", "kind", "locale", "n", "v"])
  assert.deepEqual([llegado.payload.v, llegado.payload.kind, llegado.payload.n, llegado.payload.device], [2, "dia", esperado, device])
  assert.equal(sql(`select state from public.care_notice_jobs where id=${q(job)}`), "accepted")
  ok(`Worker: el aviso de la mañana llega cifrado al sumidero con n=${esperado}, lo pendiente en «Tu día de hoy» (${conteo})`)

  // 5. Pausa explícita: la tarjeta lo dice y reanudar vuelve a habilitar la cuenta.
  sql(`update public.care_reminder_accounts set enabled=false,version=version+1,since=now() where actor_id=${q(camila.id)}`)
  await perfil()
  await esperar("Pausaste todos tus avisos.")
  // Guardar con la cuenta en pausa no dice «Te avisamos».
  await tarjeta.getByRole("button", { name: "Guardar avisos" }).click()
  await esperar("Guardamos tus avisos, pero están en pausa. Reanudalos para recibirlos.")
  await tarjeta.getByRole("button", { name: "Reanudar todos mis avisos" }).click()
  await esperar("Listo. Tus avisos vuelven a partir de ahora.")
  assert.equal(sql(`select enabled from public.care_reminder_accounts where actor_id=${q(camila.id)}`), "t")
  ok("Pausa explícita: «Pausaste todos tus avisos», guardar avisa que siguen en pausa y «Reanudar todos mis avisos» la levanta")

  // 6. Enlaces desde «Tu día de hoy» y el check-in semanal.
  for (const [ruta, texto] of [["/cuidado/hoy", "Avisarme cada mañana"], ["/cuidado/bienestar/semana", "Recordármelo cada semana"]]) {
    latido()
    await page.goto(base + ruta)
    const enlace = page.getByRole("link", { name: texto })
    assert.equal(await enlace.getAttribute("href"), "/cuidado/perfil#avisos")
    await enlace.click()
    await page.waitForURL((u) => u.pathname === "/cuidado/perfil" && u.hash === "#avisos")
    await tarjeta.waitFor()
  }
  ok("«Avisarme cada mañana» y «Recordármelo cada semana» llevan a la tarjeta")
  assert.deepEqual(errors, [], errors.join("\n"))
  await context.close()
} finally {
  await browser?.close()
  sink?.kill()
  // La sesión de Camila ya no existe: el turno se borra por la base.
  if (turnoId) sql(`delete from public.care_circle_items where id=${q(turnoId)}`)
  const previos = `array[${antes.devices.map(q).join(",")}]::uuid[]`
  sql(`delete from public.care_notice_jobs where actor_id=${q(camila.id)}; delete from public.care_notice_preferences where actor_id=${q(camila.id)};
   delete from public.care_reminder_devices d where actor_id=${q(camila.id)} and id<>all(${previos}) and not exists(select 1 from public.care_reminder_jobs where device_id=d.id);
   ${antes.account ? `update public.care_reminder_accounts set enabled=${antes.account.enabled},version=${antes.account.version},since=${q(antes.account.since)} where actor_id=${q(camila.id)}` : `delete from public.care_reminder_accounts where actor_id=${q(camila.id)}`};
   update public.care_reminder_config set enabled=${antes.config.enabled},url=${antes.config.url === null ? "null" : q(antes.config.url)},secret=${antes.config.secret === null ? "null" : q(antes.config.secret)},
    public_key=${antes.config.public_key === null ? "null" : q(antes.config.public_key)};
   select cron.alter_job(jobid,active:=${antes.cron}) from cron.job where jobname='care-reminders'`)
}
pngToWebp(out)
fs.writeFileSync(`${out}/resultados.json`, JSON.stringify({ base, checks, audits }, null, 2) + "\n")
console.log(`check-care-avisos-browser: ${checks.length} comprobaciones aprobadas, ${audits.length} auditorías axe sin infracciones`)
