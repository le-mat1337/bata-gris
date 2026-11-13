// Real local Auth/Postgres/Storage. Only deliberate network loss/delay is injected.
// Interfaz del rework (L8): observaciones en el Diario, resumen para el médico en su pantalla de tres pasos.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"

import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = JSON.parse(
  fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"),
)
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(
  ["127.0.0.1", "localhost"].includes(new URL(base).hostname),
  "Local app required",
)
const out =
  process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-04/implementation"
fs.mkdirSync(out, { recursive: true })
const results = [],
  accessibility = [],
  visual = []
const pass = (name) => {
  results.push(name)
  console.log("PASS", name)
  fs.writeFileSync(
    `${out}/results.json`,
    JSON.stringify({ results, accessibility, visual }, null, 2) + "\n",
  )
}
const ok = (r) => {
  assert.ifError(r.error)
  return r.data
}
const svc = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const f = {
  hospitalA: randomUUID(),
  hospitalB: randomUUID(),
  patientA: randomUUID(),
  patientB: randomUUID(),
  accounts: {},
}
ok(
  await svc.from("hospitals").insert([
    { id: f.hospitalA, name: "Hospital CU04 Norte" },
    { id: f.hospitalB, name: "Hospital CU04 Sur" },
  ]),
)
async function account(key, role, hospital = f.hospitalA) {
  const email = `cu04-${key}-${randomUUID()}@example.invalid`,
    password = randomBytes(20).toString("hex")
  const user = ok(
    await svc.auth.admin.createUser({ email, password, email_confirm: true }),
  ).user
  if (role) {
    ok(
      await svc.from("staff_profiles").insert({
        user_id: user.id,
        hospital_id: hospital,
        role,
        name: `CU04 ${key}`,
        email,
      }),
    )
    if (role === "doctor")
      ok(
        await svc.from("doctors").insert({
          id: user.id,
          organization_id: hospital,
          name: `CU04 ${key}`,
          email,
          license_number: "TEST-CU04",
        }),
      )
  }
  const client = createClient(s.API_URL, s.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  ok(await client.auth.signInWithPassword({ email, password }))
  f.accounts[key] = { id: user.id, email, password }
  return { ...f.accounts[key], client }
}
const admin = await account("admin"),
  doctor = await account("doctor", "doctor"),
  otherDoctor = await account("otherDoctor", "doctor"),
  doctorB = await account("doctorB", "doctor", f.hospitalB),
  secretary = await account("secretary", "secretary"),
  stranger = await account("stranger"),
  owner = await account("owner"),
  carer = await account("carer")
ok(
  await svc
    .from("admin_users")
    .insert({ user_id: admin.id, email: admin.email }),
)
ok(
  await svc.from("patients").insert([
    {
      id: f.patientA,
      doctor_id: doctor.id,
      hospital_id: f.hospitalA,
      full_name: "Alex Prueba",
      dni: `CU04-${randomUUID()}`,
      birth_date: "1980-02-03",
    },
    {
      id: f.patientB,
      doctor_id: doctorB.id,
      hospital_id: f.hospitalB,
      full_name: "Alex Prueba",
      dni: `CU04-${randomUUID()}`,
      birth_date: "1990-03-04",
    },
  ]),
)
async function membership(person, patient, hospital, role) {
  const token = randomBytes(32).toString("hex"),
    hash = createHash("sha256").update(token).digest("hex")
  const input = {
    operationId: randomUUID(),
    patientId: patient,
    hospitalId: hospital,
    email: person.email,
    name: `Cuenta CU04 ${Object.keys(f.accounts).find((k) => f.accounts[k].id === person.id)}`,
    role,
    ...(role === "patient"
      ? { identityVerified: true }
      : {
          relationship: "Familia",
          authorizedBy: "patient",
          authorizationReference: "Autorización ficticia local de CU04",
        }),
  }
  const invited = ok(
    await svc.rpc("care_admin_command", {
      p_actor: admin.id,
      p_command: { kind: "invite", input },
      p_token_hash: hash,
    }),
  )
  assert.equal(invited.status, 200)
  const accepted = ok(
    await svc.rpc("care_accept", { p_hash: hash, p_user: person.id }),
  )
  assert.equal(accepted.status, 200)
  return accepted
}
const mOwner = await membership(owner, f.patientA, f.hospitalA, "patient"),
  mCarer = await membership(carer, f.patientA, f.hospitalA, "caregiver"),
  mOther = await membership(owner, f.patientB, f.hospitalB, "caregiver")
f.circleA = mOwner.circleId
f.circleB = mOther.circleId
f.carerMembershipId = mCarer.membershipId
fs.writeFileSync("/tmp/cu04-fixtures.json", JSON.stringify(f, null, 2), {
  mode: 0o600,
})
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const contexts = []
async function context(person) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 900 },
    timezoneId: "Asia/Tokyo",
    serviceWorkers: "block",
  })
  contexts.push(ctx)
  await ctx.route("**/*", (r) =>
    ["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname)
      ? r.continue()
      : r.abort(),
  )
  const page = await ctx.newPage()
  await page.goto(`${base}/login?care=1&modo=ingresar`, { waitUntil: "networkidle" })
  await page.getByLabel("Tu email", { exact: true }).fill(person.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(person.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  return { ctx, page }
}
const { emptyNews } = load("lib/care/news.ts")
const { emptyContent } = load("lib/care/instructions.ts")
const { dayInZone, shiftDay } = load("lib/care/follow-up.ts")
const { summaryRecordSchema } = load("lib/care/summaries.ts")
const { summaryText: summaryTextIn } = load("lib/care/summary-presentation.ts")
const { translator } = load("lib/i18n/translator.ts")
// La copia canónica en español: los mismos traductores que el servidor (careSummaries y careInstructions).
const summaryText = (r) => summaryTextIn(r, { summaries: translator("es-AR", "careSummaries"), instructions: translator("es-AR", "careInstructions") }, "es-AR")
const today = dayInZone("America/Argentina/Tucuman"),
  yesterday = shiftDay(today, -1)
const care = (part, circle = f.circleA) =>
  `${base}/api/care/circles/${circle}/${part}`
const rpc = async (person, name, args) =>
  ok(await person.client.rpc(name, args))
const news = (content = {}, id = randomUUID()) => ({
  operationId: randomUUID(),
  newsId: id,
  expectedVersion: 0,
  action: "create",
  content: { ...emptyNews(), text: "Relato ficticio CU04", ...content },
  reason: null,
})
async function body(response, status = 200) {
  assert.equal(response.status(), status, await response.text())
  return response.json()
}
async function snap(page, name, selector = "main") {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const violations = await page.evaluate(async () =>
    (
      await axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
      })
    ).violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  )
  accessibility.push({ name, violations })
  assert.equal(violations.length, 0, JSON.stringify(violations))
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    name + " overflow",
  )
  await page.locator(selector).scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true })
  await page.screenshot({ path: `${out}/viewport-${name}.png` })
  fs.writeFileSync(
    `${out}/${name}.aria.txt`,
    await page.locator(selector).ariaSnapshot(),
  )
  visual.push({ name, width: page.viewportSize().width, overflow: false })
}
const diario = (circle = f.circleA) => `${base}/cuidado/${circle}/diario`
async function newObservation(page, kind) {
  await page.getByRole("button", { name: "Nueva observación", exact: true }).first().click()
  await page.getByRole("heading", { level: 1, name: "Nueva observación" }).waitFor()
  await page.getByRole("group", { name: "Qué querés anotar" }).getByRole("button", { name: kind, exact: true }).click()
  return page.getByLabel(kind === "Pregunta" ? "¿Qué querés preguntar?" : "¿Qué observaste?", { exact: true })
}
async function logout(page) {
  const rail = page.getByRole("complementary", { name: "Menú del portal" })
  if (await rail.isVisible()) await rail.getByRole("button", { name: "Salir", exact: true }).click()
  else {
    await page.getByRole("button", { name: "Más", exact: true }).click()
    await page.getByRole("dialog").getByRole("button", { name: "Salir", exact: true }).click()
  }
  await page.getByRole("alertdialog").getByRole("button", { name: "Cerrar sesión", exact: true }).click()
}
try {
  const { ctx: ownerCtx, page } = await context(owner)
  await page.goto(diario())
  const text =
    "¿Cómo organizamos la próxima consulta? <script>window.cu04Unsafe=true</script>"
  const question = await newObservation(page, "Pregunta")
  await question.fill(text)
  const handle = await question.elementHandle()
  await page.waitForTimeout(16000)
  assert(
    await handle.evaluate((el) => el === document.activeElement),
    "Polling preserves focused node",
  )
  assert.equal(await question.inputValue(), text)
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await snap(page, `news-form-${width}`)
  }
  await page.setViewportSize({ width: 390, height: 900 })
  await page.getByRole("button", { name: "Revisar", exact: true }).click()
  await page.getByRole("button", { name: "Confirmar y guardar", exact: true }).click()
  await page.getByRole("status").filter({ hasText: "Observación guardada" }).first().waitFor()
  assert.equal(await page.evaluate(() => window.cu04Unsafe), undefined)
  const initial = await rpc(carer, "care_news_read", { p_circle: f.circleA })
  assert.equal(initial.items.length, 1)
  const nid = initial.items[0].id
  assert.equal(initial.items[0].creator.id, owner.id)
  assert.equal(initial.items[0].current.content.date, null)
  await page.reload()
  await page.getByText(text, { exact: true }).first().waitFor()
  const { ctx: carerCtx, page: otherPage } = await context(carer)
  await otherPage.goto(diario())
  await otherPage.getByText(text, { exact: true }).first().waitFor()
  await body(await carerCtx.request.get(care("news")), 200)
  await page.bringToFront()
  pass(
    "Real two-session persistence, original author, unknown date, inert text, reload and 15-second focused polling",
  )
  const correction = {
    ...news(
      {
        ...initial.items[0].current.content,
        text: "Pregunta corregida por otra cuenta",
      },
      nid,
    ),
    action: "correct",
    expectedVersion: 1,
    reason: "Aclaración ficticia",
  }
  const race = await Promise.all([
    rpc(owner, "care_news_command", {
      p_circle: f.circleA,
      p_command: correction,
    }),
    rpc(carer, "care_news_command", {
      p_circle: f.circleA,
      p_command: { ...correction, operationId: randomUUID() },
    }),
  ])
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  const hist = await rpc(owner, "care_news_read", {
    p_circle: f.circleA,
    p_id: nid,
  })
  assert.equal(hist.history.length, 2)
  const oldQ = news({
    category: "question",
    questionState: "pending",
    date: shiftDay(today, -20),
    precision: "day",
    text: "Pregunta pendiente anterior al período",
  })
  assert.equal(
    (
      await rpc(owner, "care_news_command", {
        p_circle: f.circleA,
        p_command: oldQ,
      })
    ).status,
    200,
  )
  const known = news({
    category: "symptom",
    date: yesterday,
    precision: "day",
    text: "Cambio relatado ayer; escrito después",
  })
  assert.equal(
    (
      await rpc(carer, "care_news_command", {
        p_circle: f.circleA,
        p_command: known,
      })
    ).status,
    200,
  )
  const instant = news({
    category: "positive",
    precision: "instant",
    date: yesterday,
    at: `${yesterday}T10:00:00-03:00`,
    zone: "America/Argentina/Tucuman",
    text: "Cambio positivo declarado",
  })
  assert.equal(
    (
      await rpc(carer, "care_news_command", {
        p_circle: f.circleA,
        p_command: instant,
      })
    ).status,
    200,
  )
  await page.reload()
  const lostField = await newObservation(page, "Nota")
  await lostField.fill("Respuesta perdida después de commit")
  await page.getByRole("button", { name: "Revisar", exact: true }).click()
  let lost = false, finishLoss
  const committedLoss = new Promise(resolve => { finishLoss = resolve })
  await page.route("**/news", async (route) => {
    if (route.request().method() === "POST" && !lost) {
      lost = true
      await route.fetch()
      await route.abort()
      finishLoss()
    } else await route.continue()
  })
  await page.getByRole("button", { name: "Confirmar y guardar", exact: true }).click()
  await page.getByRole("button", { name: "Comprobar", exact: true }).waitFor()
  await committedLoss
  await page.unroute("**/news")
  await page.getByRole("button", { name: "Comprobar", exact: true }).click()
  await page.getByRole("status").filter({ hasText: "Observación guardada" }).first().waitFor()
  const all = await rpc(owner, "care_news_read", { p_circle: f.circleA })
  assert.equal(
    all.items.filter(
      (n) => n.current.content.text === "Respuesta perdida después de commit",
    ).length,
    1,
  )
  pass(
    "Optimistic two-account conflict, immutable history, day/instant/late and older questions; real commit loss reconciled",
  )
  // Source instructions and schedule are real CU-02/CU-03 commands, using ordinary member JWT.
  const iid = randomUUID(),
    content = emptyContent("general")
  content.receivedText = "Organización ficticia, versión original"
  assert.equal(
    (
      await rpc(owner, "care_instruction_command", {
        p_circle: f.circleA,
        p_command: {
          operationId: randomUUID(),
          instructionId: iid,
          action: "create",
          expectedVersion: 0,
          reviewed: true,
          content,
          attachmentId: null,
          reason: null,
        },
      })
    ).status,
    200,
  )
  const sid = randomUUID(),
    follow = {
      action: "activate",
      operationId: randomUUID(),
      scheduleId: sid,
      instructionId: iid,
      sourceVersion: 1,
      expectedVersion: 0,
      reviewed: true,
      config: {
        zone: "America/Argentina/Tucuman",
        start: shiftDay(today, -6),
        end: null,
        mode: "daily",
        slots: [
          { label: "Mañana", time: null },
          { label: "Noche", time: null },
        ],
        weekdays: [],
        hours: null,
        anchor: null,
      },
      key: null,
      outcome: null,
      precision: null,
      date: null,
      at: null,
      note: null,
    }
  assert.equal(
    (
      await rpc(owner, "care_follow_command", {
        p_circle: f.circleA,
        p_command: follow,
      })
    ).status,
    200,
  )
  assert.equal(
    (
      await rpc(owner, "care_follow_command", {
        p_circle: f.circleA,
        p_command: {
          ...follow,
          operationId: randomUUID(),
          action: "record",
          config: null,
          key: `${yesterday}:1`,
          outcome: "done",
          precision: "day",
          date: today,
          note: "Realización declarada para otro día",
        },
      })
    ).status,
    200,
  )
  await page.goto(`${diario()}/resumen`)
  const summary = page.getByRole("region", {
    name: "Preparar consulta",
    exact: true,
  })
  await summary
    .getByRole("button", { name: "Preparar vista previa", exact: true })
    .click()
  await summary
    .getByText("Vista previa preparada. Revisá las fechas y el contenido.", {
      exact: true,
    })
    .waitFor()
  await summary.getByLabel(/Cambio positivo declarado/).uncheck()
  await summary
    .getByLabel(
      "Revisé este paciente, las fechas, el corte y el contenido seleccionado.",
    )
    .check()
  await summary
    .getByRole("button", { name: "Guardar esta versión", exact: true })
    .click()
  await summary
    .getByText("Versión guardada para preparar la consulta.", { exact: false })
    .waitFor()
  await summary.getByText(/^Versión 1 · del /).waitFor()
  const listing = await rpc(owner, "care_summary_list", { p_circle: f.circleA })
  const summaryId = listing.summaries[0].id
  let record = summaryRecordSchema.parse(
    await rpc(owner, "care_summary_read", {
      p_circle: f.circleA,
      p_id: summaryId,
    }),
  )
  assert.equal(record.document.counts.applicable, 14)
  assert.equal(record.document.counts.done, 1)
  assert.equal(record.document.selection.excluded, 1)
  assert(record.document.news.some((n) => n.section === "older_question"))
  assert.equal(record.document.period.from, shiftDay(today, -6))
  f.summaryId = summaryId
  f.instructionId = iid
  f.scheduleId = sid
  fs.writeFileSync("/tmp/cu04-fixtures.json", JSON.stringify(f, null, 2), {
    mode: 0o600,
  })
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await snap(page, `summary-${width}`)
  }
  await page.setViewportSize({ width: 390, height: 900 })
  const canonical = summaryText(record)
  assert.equal(
    await (
      await ownerCtx.request.get(
        `${care("summaries")}?id=${summaryId}&format=text`,
      )
    ).text(),
    canonical,
  )
  // La versión guardada se lee, copia y descarga desde «Ver la versión».
  await summary.locator("summary").filter({ hasText: "Ver la versión" }).click()
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw Error("Injected clipboard failure")
        },
      },
    }),
  )
  await summary
    .getByRole("button", { name: "Copiar resumen", exact: true })
    .click()
  await summary.getByLabel("Resumen para copiar manualmente").waitFor()
  assert.equal(
    await summary.getByLabel("Resumen para copiar manualmente").inputValue(),
    canonical,
  )
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text) => {
          window.cu04Copied = text
        },
      },
    }),
  )
  await summary
    .getByRole("button", { name: "Copiar resumen", exact: true })
    .click()
  await summary.getByText("Resumen copiado.", { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.cu04Copied), canonical)
  const downloadPromise = page.waitForEvent("download")
  await summary
    .getByRole("button", { name: "Descargar PDF", exact: true })
    .click()
  const download = await downloadPromise
  await download.saveAs(`${out}/summary.pdf`)
  assert(
    fs.readFileSync(`${out}/summary.pdf`).subarray(0, 5).toString() === "%PDF-",
  )
  const { spawnSync } = await import("node:child_process")
  assert.equal(
    spawnSync("pdftotext", [`${out}/summary.pdf`, `${out}/summary-pdf.txt`])
      .status,
    0,
  )
  const pdfText = fs.readFileSync(`${out}/summary-pdf.txt`, "utf8")
  const normalize = (t) => t.normalize("NFKC").replace(/\s+/g, " ").trim()
  for (const line of canonical.split("\n").filter(Boolean))
    assert(
      normalize(pdfText).includes(normalize(line)),
      `PDF lost canonical line: ${line.slice(0, 70)}`,
    )
  fs.writeFileSync(`${out}/summary-text.txt`, canonical)
  pass(
    "Seven real days / 14 occasions, complete sources and selected notes; same canonical screen/text/PDF; clipboard failure and actual PDF download",
  )
  // Administrative destination enabling through authenticated HTTP and visible management.
  const { ctx: adminCtx, page: adminPage } = await context(admin)
  await adminPage.bringToFront()
  await adminPage.goto(`${base}/admin/cuidado`)
  await adminPage
    .getByLabel("Hospital activo", { exact: true })
    .selectOption(f.hospitalA)
  await adminPage
    .getByLabel("Nombre o documento de la ficha", { exact: true })
    .fill("Alex")
  await adminPage
    .getByRole("button", { name: "Buscar fichas", exact: true })
    .click()
  await adminPage.locator(`[data-patient-id="${f.patientA}"]`).click()
  const adminPanel = adminPage.getByRole("region", {
    name: "Destinatarios médicos de resúmenes",
  })
  await adminPanel
    .getByLabel("Médico destinatario", { exact: true })
    .selectOption(doctor.id)
  await adminPanel
    .getByRole("button", { name: "Habilitar destinatario", exact: true })
    .click()
  await adminPanel
    .getByText(
      "Destinatario habilitado. El círculo debe publicar explícitamente una versión.",
      { exact: true },
    )
    .waitFor()
  const administrative = await body(
    await adminCtx.request.get(
      `${base}/api/admin/care/patients/${f.patientA}/recipients`,
    ),
  )
  const aid = administrative.authorizations[0].id
  assert(!JSON.stringify(administrative).includes("Relato"))
  assert(!JSON.stringify(administrative).includes(content.receivedText))
  assert.equal(
    (await rpc(doctor, "care_summary_medical_read", { p_patient: f.patientA }))
      .publications.length,
    0,
    "Authorization alone has no content",
  )
  await page.bringToFront()
  const versions = page.getByRole("region", { name: /Versiones guardadas y publicaciones/ })
  await versions.locator("summary").click()
  await versions
    .getByRole("button", {
      name: "Actualizar versiones y publicaciones",
      exact: true,
    })
    .click()
  const recipients = summary.getByRole("group", { name: "¿Con qué médico la compartís?" })
  await recipients.getByRole("button").first().click()
  assert.equal(await recipients.getByRole("button").count(), 1, "Solo el médico habilitado")
  await summary
    .getByRole("button", { name: "Compartir en Bata Gris", exact: true })
    .click()
  await page.getByRole("dialog").waitFor()
  assert.equal(
    (await rpc(doctor, "care_summary_medical_read", { p_patient: f.patientA }))
      .publications.length,
    0,
  )
  await page.keyboard.press("Escape")
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  assert.equal(
    await summary.getByRole("button", { name: "Compartir en Bata Gris", exact: true }).evaluate((e) => e === document.activeElement),
    true,
    "El foco vuelve a «Compartir»",
  )
  await summary
    .getByRole("button", { name: "Compartir en Bata Gris", exact: true })
    .click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirmar publicación", exact: true })
    .click()
  await page.getByRole("dialog").waitFor({ state: "hidden" })
  const pubs = (await rpc(owner, "care_summary_list", { p_circle: f.circleA }))
    .publications
  const pub = pubs[0].id
  f.authorizationId = aid
  f.publicationId = pub
  const { ctx: doctorCtx, page: doctorPage } = await context(doctor)
  await doctorPage.bringToFront()
  await doctorPage.goto(`${base}/patients/${f.patientA}`)
  await doctorPage
    .getByRole("link", { name: "Ver resúmenes del cuidado", exact: true })
    .click()
  await doctorPage
    .getByRole("button", { name: "Abrir versión 1", exact: true })
    .click()
  await doctorPage
    .getByText("Seguimiento del período", { exact: true })
    .waitFor()
  for (const width of [320, 390, 1440]) {
    await doctorPage.setViewportSize({ width, height: 900 })
    await snap(doctorPage, `medical-${width}`, ".medical-care-summary")
  }
  assert.deepEqual(
    (
      await body(
        await doctorCtx.request.get(
          `${base}/api/patients/${f.patientA}/care-summaries?publication=${pub}`,
        ),
      )
    ).document,
    record.document,
  )
  for (const person of [otherDoctor, doctorB, secretary, admin, stranger])
    assert.equal(
      await rpc(person, "care_summary_medical_read", {
        p_patient: f.patientA,
        p_publication: pub,
      }),
      null,
    )
  for (const person of [
    doctor,
    otherDoctor,
    doctorB,
    secretary,
    admin,
    stranger,
  ])
    assert.equal(
      await rpc(person, "care_news_read", { p_circle: f.circleA }),
      null,
    )
  for (const table of [
    "care_news",
    "care_news_revisions",
    "care_summaries",
    "care_summary_previews",
    "care_summary_publications",
    "care_summary_authorizations",
    "care_summary_operations",
  ])
    assert((await doctor.client.from(table).select("*")).error)
  assert(
    (
      await doctor.client.rpc("care_summary_compose", {
        p_circle: f.circleA,
        p_period: {},
        p_cutoff: new Date().toISOString(),
      })
    ).error,
  )
  await body(
    await doctorCtx.request.get(`${care("summaries")}?id=${summaryId}`),
    404,
  )
  await body(
    await ownerCtx.request.post(care("news"), {
      data: news(),
      headers: { Origin: "https://foreign.invalid" },
    }),
    400,
  )
  await body(
    await ownerCtx.request.post(care("news"), {
      data: { ...news(), actor: doctor.id },
    }),
    400,
  )
  await body(
    await ownerCtx.request.post(care("summaries"), {
      data: {
        action: "preview",
        id: randomUUID(),
        operationId: randomUUID(),
        period: {
          preset: "custom",
          from: "2024-01-01",
          to: "2024-04-03",
          zone: "UTC",
          olderQuestions: true,
        },
      },
    }),
    400,
  )
  pass(
    "Admin identity-only enabling, explicit reviewed publication, real medical patient entry, directed read; other roles/hospitals, direct tables/helpers, forged IDs/origin denied",
  )
  // Withdraw source after publication, preserve immutable snapshot; new version explicitly replaces it.
  assert.equal(
    (
      await rpc(carer, "care_news_command", {
        p_circle: f.circleA,
        p_command: {
          operationId: randomUUID(),
          newsId: nid,
          expectedVersion: 2,
          action: "withdraw",
          content: null,
          reason: "Retiro declarado posterior",
        },
      })
    ).status,
    200,
  )
  record = summaryRecordSchema.parse(
    await rpc(doctor, "care_summary_medical_read", {
      p_patient: f.patientA,
      p_publication: pub,
    }),
  )
  assert(record.hasChanges)
  assert.equal(summaryText(record), canonical)
  const p2 = randomUUID()
  assert.equal(
    (
      await rpc(owner, "care_summary_command", {
        p_circle: f.circleA,
        p_command: {
          action: "preview",
          operationId: randomUUID(),
          id: p2,
          period: { preset: "custom", ...record.document.period },
        },
      })
    ).status,
    200,
  )
  const d2 = await rpc(owner, "care_summary_read", {
      p_circle: f.circleA,
      p_id: p2,
      p_preview: true,
    }),
    s2 = randomUUID(),
    pub2 = randomUUID()
  assert.equal(
    (
      await rpc(owner, "care_summary_command", {
        p_circle: f.circleA,
        p_command: {
          action: "save",
          operationId: randomUUID(),
          id: s2,
          previewId: p2,
          selected: d2.document.news.map((n) => n.id),
          previousId: summaryId,
          reviewed: true,
        },
      })
    ).status,
    200,
  )
  assert.equal(
    (
      await rpc(owner, "care_summary_command", {
        p_circle: f.circleA,
        p_command: {
          action: "publish",
          operationId: randomUUID(),
          id: pub2,
          summaryId: s2,
          authorizationId: aid,
          replacesId: pub,
          reviewed: true,
        },
      })
    ).status,
    200,
  )
  assert.equal(
    (
      await rpc(doctor, "care_summary_medical_read", { p_patient: f.patientA })
    ).publications.find((p) => p.id === pub).state,
    "replaced",
  )
  assert.equal(
    (
      await rpc(doctor, "care_summary_medical_read", {
        p_patient: f.patientA,
        p_publication: pub,
      })
    ).document.news.length,
    record.document.news.length,
  )
  await rpc(owner, "care_summary_command", {
    p_circle: f.circleA,
    p_command: {
      action: "withdraw",
      operationId: randomUUID(),
      id: pub2,
      expectedVersion: 1,
      reason: "Retiro explícito de publicación",
    },
  })
  assert.equal(
    await rpc(doctor, "care_summary_medical_read", {
      p_patient: f.patientA,
      p_publication: pub2,
    }),
    null,
  )
  pass(
    "Post-publication corrections do not rewrite snapshots; related new version, explicit replacement, independent publication withdrawal",
  )
  // Same JWT; revalidation withdraws content already open.
  const tokenBefore = (await doctor.client.auth.getSession()).data.session
    .access_token
  await body(
    await adminCtx.request.post(
      `${base}/api/admin/care/patients/${f.patientA}/recipients`,
      {
        data: {
          action: "revoke",
          operationId: randomUUID(),
          id: aid,
          doctorId: doctor.id,
          expectedVersion: 1,
        },
      },
    ),
  )
  assert.equal(
    (await doctor.client.auth.getSession()).data.session.access_token,
    tokenBefore,
  )
  assert.equal(
    await rpc(doctor, "care_summary_medical_read", {
      p_patient: f.patientA,
      p_publication: pub,
    }),
    null,
  )
  await body(
    await doctorCtx.request.get(
      `${base}/api/patients/${f.patientA}/care-summaries?publication=${pub}&format=pdf`,
    ),
    404,
  )
  await doctorPage.waitForTimeout(16000)
  await doctorPage.getByText(/No hay resúmenes disponibles para tu cuenta/).waitFor()
  assert.equal(
    await doctorPage
      .getByText("Seguimiento del período", { exact: true })
      .count(),
    0,
  )
  const newAid = randomUUID()
  await body(
    await adminCtx.request.post(
      `${base}/api/admin/care/patients/${f.patientA}/recipients`,
      {
        data: {
          action: "authorize",
          operationId: randomUUID(),
          id: newAid,
          doctorId: doctor.id,
          expectedVersion: 0,
        },
      },
    ),
  )
  assert.equal(
    await rpc(doctor, "care_summary_medical_read", {
      p_patient: f.patientA,
      p_publication: pub,
    }),
    null,
  )
  assert.equal(
    (await rpc(doctor, "care_summary_medical_read", { p_patient: f.patientA }))
      .publications.length,
    0,
  )
  pass(
    "Revocation denies reads and PDF with same JWT, removes open medical view within 15s, reauthorization never resurrects publications",
  )
  // Context loss while editing; no offline/autosave persistence, delayed response cannot cross patient.
  await page.bringToFront()
  await page.goto(diario())
  const draft = await newObservation(page, "Nota")
  await draft.fill("Borrador no guardado CU04")
  await ownerCtx.setOffline(true)
  await page.waitForTimeout(300)
  assert.equal(await draft.isVisible(), false)
  await ownerCtx.setOffline(false)
  await draft.waitFor()
  assert.equal(await draft.inputValue(), "Borrador no guardado CU04")
  // Cambiar de persona desde las personas de arriba descarta el borrador; volver atrás no lo recupera.
  await page
    .getByRole("navigation", { name: "Personas" })
    .getByRole("link", { name: /Hospital CU04 Sur/ })
    .click()
  await page.waitForURL((u) => u.pathname.includes(f.circleB))
  await page.getByRole("heading", { level: 1 }).first().waitFor()
  assert.equal(
    await page.getByText("Borrador no guardado CU04", { exact: true }).count(),
    0,
  )
  await page.goBack()
  await page.getByRole("button", { name: "Nueva observación", exact: true }).first().waitFor()
  assert.equal(await page.getByLabel("¿Qué observaste?", { exact: true }).count(), 0)
  const stored = await page.evaluate(() => ({
    local: Object.values(localStorage),
    session: Object.values(sessionStorage),
  }))
  assert(!JSON.stringify(stored).includes("Borrador no guardado"))
  await logout(page)
  await page.waitForURL(/login/)
  await body(await ownerCtx.request.get(care("news")), 401)
  pass(
    "Offline hides and blocks, recovered permission preserves editor, patient/history/logout discard draft, no health browser storage",
  )
  f.authorizationId = newAid
  fs.writeFileSync("/tmp/cu04-fixtures.json", JSON.stringify(f, null, 2), {
    mode: 0o600,
  })
} catch (e) {
  // Diagnóstico privado: capturas en la evidencia y texto visible solo en /tmp (0600).
  for (const [n, c] of contexts.entries())
    for (const pg of c.pages()) {
      await pg.screenshot({ path: `${out}/failure-${n}.png` }).catch(() => {})
      fs.writeFileSync(`/tmp/cu04-browser-${n}.txt`, await pg.locator("body").innerText().catch(() => ""), { mode: 0o600 })
    }
  throw e
} finally {
  await Promise.all(contexts.map((c) => c.close()))
  await browser.close()
}
