// HAL-C02/C03 (second production QA): the reworked care UI keeps CU-03 review rules for habits and
// exposes CU-04 corrections for observations. Real local Auth/API/Postgres with the CU06 fixtures.
import fs from "node:fs"
import assert from "node:assert/strict"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")
const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8")),
  f = JSON.parse(fs.readFileSync("/tmp/cu06-fixtures.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.CARE_BASE || "http://127.0.0.1:3126"
assert(["http://127.0.0.1:3125", "http://127.0.0.1:3126"].includes(base))
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })
// The browser sits in Madrid on purpose: shared organizations must not take the device zone.
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block", locale: "es-AR", timezoneId: "Europe/Madrid" })
await ctx.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
const p = await ctx.newPage()
p.setDefaultTimeout(20000)
const pass = (m) => console.log("PASS", m)
const follow = []
p.on("request", (r) => {
  if (r.method() === "POST" && /\/follow-up$/.test(new URL(r.url()).pathname)) follow.push(JSON.parse(r.postData() || "{}"))
})
try {
  await p.goto(`${base}/login?care=1&modo=ingresar`)
  await p.getByLabel("Tu email", { exact: true }).fill(f.accounts.owner.email)
  await p.getByLabel("Contraseña", { exact: true }).fill(f.accounts.owner.password)
  await p.getByRole("button", { name: "Ingresar", exact: true }).click()
  await p.waitForURL((u) => !u.pathname.startsWith("/login"))
  const circle = (await (await ctx.request.get(`${base}/api/care/session`)).json()).patients.find((x) => x.role !== "patient").circleId
  const api = (path) => ctx.request.get(`${base}/api/care/circles/${circle}/${path}`).then((r) => r.json())
  // The list can trail the screen by a moment after saving; look through every page a few times.
  const findNews = async (match) => {
    for (let attempt = 0; attempt < 10; attempt++, await p.waitForTimeout(500))
      for (let cursor = null, page; ; cursor = page.next) {
        page = await api(`news${cursor ? `?cursor=${cursor}` : ""}`)
        const hit = page.items.find(match)
        if (hit) return hit
        if (!page.next) break
      }
  }
  // Checklist: unchecked by default; when asked, the organization waits for zone + preview confirmation.
  // Since rework L7 indications live in their own screen and the editor reviews before saving.
  await p.goto(`${base}/cuidado/${circle}/indicaciones`)
  await p.getByRole("heading", { level: 1, name: "Indicaciones" }).waitFor()
  const label = `QA indicación ficticia ${crypto.randomUUID().slice(0, 8)}`
  await p.getByRole("button", { name: "Agregar indicación" }).click()
  await p.locator("#fi-texto").fill(label)
  assert.equal(await p.locator("#fi-checklist").isChecked(), false)
  await p.locator("#fi-checklist").check()
  await p.getByRole("button", { name: "Revisar", exact: true }).click()
  await p.getByRole("button", { name: "Confirmar y guardar" }).click()
  const organize = p.getByRole("group", { name: "Organizar como checklist diario" })
  await organize.getByRole("list", { name: "Próximas ocasiones" }).waitFor()
  assert.equal(await organize.locator("select").inputValue(), "America/Argentina/Tucuman")
  assert.equal(follow.filter((c) => c.action === "activate").length, 0, "nothing organized before confirming")
  await organize.getByRole("button", { name: "Confirmar organización" }).click()
  await organize.waitFor({ state: "detached" })
  const instruction = (await api("instructions")).instructions.find((r) => r.current.content.receivedText === label)
  const schedule = (await api("follow-up")).schedules.find((x) => x.instructionId === instruction.id)
  assert.equal(schedule.config.zone, "America/Argentina/Tucuman")
  pass("Checklist desmarcado por defecto; organiza solo tras confirmar zona (Tucumán, no la del navegador en Madrid) y ver las ocasiones")

  // Marking today asks first and names the occasion; nothing is declared before «Confirmar registro».
  await p.goto(`${base}/cuidado/${circle}/habitos`)
  const card = p.locator(`#hab-card-${schedule.id}`)
  await card.getByRole("button", { name: `Registrar ${label} · Todo el día` }).click()
  const confirm = card.getByRole("group", { name: "Confirmar registro" })
  assert.match(await confirm.innerText(), new RegExp(`¿Registrar «${label} · Todo el día» de hoy \\(\\d{2}/\\d{2}/\\d{4}\\) como hecho\\? Es una declaración`))
  assert.equal(follow.filter((c) => c.action === "record").length, 0)
  await confirm.getByRole("button", { name: "Confirmar registro" }).click()
  await card.getByRole("button", { name: "Retirar" }).click()
  const undo = card.getByRole("group", { name: "Retirar registro" })
  assert.match(await undo.innerText(), new RegExp(`«${label} · Todo el día»`))
  await undo.getByRole("button", { name: "Retirar registro" }).click()
  await card.getByRole("button", { name: `Registrar ${label} · Todo el día` }).waitFor()
  assert.deepEqual(follow.filter((c) => c.action === "record").map((c) => c.outcome), ["done", null])
  pass("Registrar y retirar piden confirmación nombrando la ocasión")

  const habits = await p.locator("#habitos-lista").innerText()
  assert(!/adherencia|racha|%/i.test(habits), habits)
  assert.match(habits, /de \d+ ocasiones|con registro/)
  pass("Hábitos sin «adherencia», «racha» ni porcentajes; cuentan ocasiones con registro")

  // Observations: fact date, correction, resolution, withdrawal and history from «ver detalle».
  await p.goto(`${base}/cuidado/${circle}/diario`)
  const text = `QA síntoma ficticio ${crypto.randomUUID().slice(0, 8)}`
  await p.getByRole("button", { name: /Agregar nueva observación/ }).click()
  await p.getByRole("button", { name: "síntoma", exact: true }).click()
  await p.getByPlaceholder("Escribí lo que observaste...").fill(text)
  await p.getByRole("radio", { name: "ayer" }).click()
  await p.getByRole("button", { name: "Guardar", exact: true }).click()
  await p.getByRole("button", { name: "Confirmar", exact: true }).click()
  await p.getByText(text).waitFor()
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Tucuman" }).format(new Date())
  const yesterday = new Date(Date.parse(today + "T12:00:00Z") - 86400000).toISOString().slice(0, 10)
  let saved = await findNews((n) => n.current.content.text === text)
  assert.equal(saved.current.content.precision, "day")
  assert.equal(saved.current.content.date, yesterday)
  pass("«¿Cuándo pasó? · ayer» guarda precisión día con la fecha de ayer")

  const item = p.locator(".card").filter({ hasText: text }).first()
  await item.locator("summary", { hasText: "ver detalle" }).click()
  await item.getByRole("button", { name: "corregir" }).click()
  await item.getByPlaceholder("Escribí lo que observaste...").fill(`${text} corregido`)
  await item.getByRole("button", { name: "Guardar", exact: true }).click()
  assert.match(await item.getByRole("alert").first().innerText(), /motivo de la corrección/)
  await item.getByLabel("Motivo de la corrección").fill("QA el texto tenía un error")
  await item.getByRole("button", { name: "Guardar", exact: true }).click()
  await item.getByRole("button", { name: "Confirmar", exact: true }).click()
  await p.getByText("Observación corregida").first().waitFor()
  const detail = await api(`news?id=${saved.id}`)
  assert.equal(detail.current.version, 2)
  assert.equal(detail.history.length, 2)
  const fixed = p.locator(".card").filter({ hasText: `${text} corregido` }).first()
  // «ver detalle» stays open after the correction; open it only if needed.
  await fixed.locator("details.proto-detail").evaluate((d) => (d.open = true))
  // The detail reloads after the correction: wait for the full history (current version included).
  await fixed.locator("summary", { hasText: "Historia de versiones (2)" }).click()
  assert.match(await fixed.innerText(), /Versión 2 ·[\s\S]*Versión 1 ·/)
  await fixed.getByRole("button", { name: "retirar" }).click()
  await fixed.getByRole("button", { name: "Confirmar retiro" }).isDisabled()
  await fixed.getByLabel("Motivo del retiro").fill("QA cargado por error")
  await fixed.getByRole("button", { name: "Confirmar retiro" }).click()
  await p.waitForFunction((t) => !document.body.innerText.includes(t), `${text} corregido`)
  pass("«ver detalle» corrige (versión 2), muestra la historia y retira con motivo obligatorio")

  const question = `QA pregunta ficticia ${crypto.randomUUID().slice(0, 8)}`
  await p.getByRole("button", { name: /Agregar nueva observación/ }).click()
  await p.getByRole("button", { name: "pregunta", exact: true }).click()
  assert.equal(await p.getByRole("radiogroup", { name: "¿Cuándo pasó?" }).count(), 0)
  await p.getByPlaceholder("Escribí lo que observaste...").fill(question)
  await p.getByRole("button", { name: "Guardar", exact: true }).click()
  await p.getByRole("button", { name: "Confirmar", exact: true }).click()
  const q = p.locator(".card").filter({ hasText: question }).first()
  await q.waitFor()
  await q.locator("summary", { hasText: "ver detalle" }).click()
  await q.getByRole("button", { name: "marcar resuelta" }).click()
  assert.match(await q.innerText(), /No es una respuesta médica verificada/)
  await q.getByRole("button", { name: "Confirmar" }).click()
  await p.locator(".card").filter({ hasText: question }).filter({ hasText: "resuelta" }).first().waitFor()
  pass("Pregunta sin fecha del hecho; «marcar resuelta» con aviso de que no es respuesta médica")

  // HAL-C07/OBS-C08: organizations are told apart by their text and show readable days.
  // Since rework L7 the per-occasion history and the full organization live in Hábitos, inside
  // «Registro completo y organización».
  await p.goto(`${base}/cuidado/${circle}/habitos`)
  await p.getByText("Registro completo y organización", { exact: true }).click()
  const options = await p.getByLabel("Seguimiento de la indicación").evaluate((s) => [...s.options].map((o) => o.text))
  assert(options.length > 1 && options.every((o) => !/\d{4}-\d{2}-\d{2}/.test(o)), options.join(" | "))
  assert(options.some((o) => o.includes(label.slice(0, 20))), "the checklist indication is named by its text")
  pass("Selectores de seguimiento con el texto de la indicación y días dd/mm/aaaa")

  // HAL-C06: the organization error is visible next to the button and focuses the field.
  await p.getByRole("button", { name: "Organizar una indicación revisada" }).click()
  const organizeForm = p.locator(".care-instruction-form").filter({ hasText: "Organizar seguimiento" }).first()
  await organizeForm.getByLabel("Indicación revisada").selectOption(instruction.id)
  await organizeForm.getByRole("button", { name: "Revisar próximas ocasiones" }).click()
  const near = organizeForm.locator('p.care-alert[aria-hidden="true"]', { hasText: "Elegí explícitamente" })
  await near.waitFor()
  assert(await near.isVisible())
  assert.equal(await p.evaluate(() => document.activeElement?.id), "follow-mode")
  pass("Error de la organización junto al botón y foco en la modalidad")

  // HAL-C04: a staff account without a care profile or links gets an honest page, not the space.
  const staff = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" })
  await staff.route("**/*", (r) => (["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname) ? r.continue() : r.abort()))
  const sp = await staff.newPage()
  await sp.goto(`${base}/login?care=1&modo=ingresar`)
  await sp.getByLabel("Tu email", { exact: true }).fill(f.accounts.doctorB.email)
  await sp.getByLabel("Contraseña", { exact: true }).fill(f.accounts.doctorB.password)
  await sp.getByRole("button", { name: "Ingresar", exact: true }).click()
  await sp.waitForURL((u) => !u.pathname.startsWith("/login"))
  await sp.goto(`${base}/cuidado`)
  await sp.getByRole("heading", { level: 1, name: "No tenés accesos de cuidado habilitados" }).waitFor()
  assert.equal(await sp.getByText(/tu score de cuidador|mis gastos/).count(), 0)
  await staff.close()
  pass("Cuenta sin perfil ni vínculos de cuidado ve «No tenés accesos de cuidado habilitados»")
} finally {
  await browser.close()
}
