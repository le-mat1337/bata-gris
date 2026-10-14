// Real local Auth/Postgres/Storage. Only deliberate network loss/delay is injected.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import sharp from "sharp"
import { PDFDocument } from "pdf-lib"
import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname), "Local app required")
const out = process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-02/implementation"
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
    { id: f.hospitalA, name: "Hospital CU02 Norte" },
    { id: f.hospitalB, name: "Hospital CU02 Sur" },
  ]),
)
async function account(key, role, hospital = f.hospitalA) {
  const email = `cu02-${key}-${randomUUID()}@example.invalid`,
    password = randomBytes(20).toString("hex")
  const user = ok(await svc.auth.admin.createUser({ email, password, email_confirm: true })).user
  if (role) {
    ok(
      await svc.from("staff_profiles").insert({
        user_id: user.id,
        hospital_id: hospital,
        role,
        name: `CU02 ${key}`,
        email,
      }),
    )
    if (role === "doctor")
      ok(
        await svc.from("doctors").insert({
          id: user.id,
          organization_id: hospital,
          name: `CU02 ${key}`,
          email,
          license_number: "TEST-CU02",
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
  doctorB = await account("doctorB", "doctor", f.hospitalB),
  secretary = await account("secretary", "secretary"),
  stranger = await account("stranger"),
  owner = await account("owner"),
  carer = await account("carer")
ok(await svc.from("admin_users").insert({ user_id: admin.id, email: admin.email }))
ok(
  await svc.from("patients").insert([
    {
      id: f.patientA,
      doctor_id: doctor.id,
      hospital_id: f.hospitalA,
      full_name: "Alex Prueba",
      dni: `CU02-${randomUUID()}`,
      birth_date: "1980-02-03",
    },
    {
      id: f.patientB,
      doctor_id: doctorB.id,
      hospital_id: f.hospitalB,
      full_name: "Alex Prueba",
      dni: `CU02-${randomUUID()}`,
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
    name: `Cuenta CU02 ${Object.keys(f.accounts).find((k) => f.accounts[k].id === person.id)}`,
    role,
    ...(role === "patient"
      ? { identityVerified: true }
      : {
          relationship: "Familia",
          authorizedBy: "patient",
          authorizationReference: "Autorización ficticia local de CU02",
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
  const accepted = ok(await svc.rpc("care_accept", { p_hash: hash, p_user: person.id }))
  assert.equal(accepted.status, 200)
  return accepted
}
const mOwner = await membership(owner, f.patientA, f.hospitalA, "patient"),
  mCarer = await membership(carer, f.patientA, f.hospitalA, "caregiver"),
  mOther = await membership(owner, f.patientB, f.hospitalB, "caregiver")
f.circleA = mOwner.circleId
f.circleB = mOther.circleId
fs.writeFileSync("/tmp/cu02-fixtures.json", JSON.stringify(f, null, 2), {
  mode: 0o600,
})
const api = (circle) => `${base}/api/care/circles/${circle}/instructions`,
  bucket = "care-instruction-files"
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const contexts = []
async function context(person) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 900 },
    serviceWorkers: "block",
  })
  contexts.push(ctx)
  await ctx.route("**/*", (r) =>
    ["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname)
      ? r.continue()
      : r.abort(),
  )
  const page = await ctx.newPage()
  await page.goto(`${base}/login?care=1`)
  await page.getByLabel("Tu email", { exact: true }).fill(person.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(person.password)
  await page.getByRole("button", { name: "Ingresar →", exact: true }).click()
  await page.waitForURL((u) => u.pathname !== "/login")
  return { ctx, page }
}
async function select(page, circle = f.circleA) {
  await page.goto(`${base}/cuidado/${circle}`)
  await page.getByRole("heading", { name: "Indicaciones y tratamiento", exact: true }).waitFor()
  await page.getByRole("button", { name: /Medicación 💊/ }).waitFor()
}
async function expand(page, kind = "medication") {
  const b = page.getByRole("button", {
    name: kind === "medication" ? /Medicación 💊/ : /Indicaciones generales 📋/,
  })
  if ((await b.getAttribute("aria-expanded")) === "false") await b.click()
}
async function review(page) {
  await page.getByRole("button", { name: "Revisar carga", exact: true }).click()
  await page.getByRole("heading", { name: "Revisá antes de guardar", exact: true }).waitFor()
  await page
    .getByRole("checkbox", {
      name: "Revisé el paciente, la carga, su fuente y los datos que faltan.",
    })
    .check()
}
async function save(page) {
  await review(page)
  await page.getByRole("button", { name: "Confirmar guardado", exact: true }).click()
  await page
    .getByText("Guardado confirmado. La revisión quedó registrada.", {
      exact: true,
    })
    .waitFor()
}
async function list(ctx, circle = f.circleA) {
  const r = await ctx.request.get(api(circle))
  assert.equal(r.status(), 200)
  return (await r.json()).instructions
}
async function detail(ctx, id, circle = f.circleA) {
  const r = await ctx.request.get(`${api(circle)}/${id}`)
  assert.equal(r.status(), 200)
  return r.json()
}
async function snap(page, name) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const violations = await page.evaluate(async () =>
    (
      await axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
      })
    ).violations.map((v) => ({
      id: v.id,
      nodes: v.nodes.map((n) => n.target),
    })),
  )
  accessibility.push({ name, violations })
  assert.equal(violations.length, 0, JSON.stringify(violations))
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    `No overflow ${name}`,
  )
  await page.screenshot({
    path: `${out}/${name}.png`,
    fullPage: true,
    animations: "disabled",
  })
  const anchor = page
    .locator(
      name.startsWith("cards") || name.startsWith("empty")
        ? ".care-instructions"
        : ".care-instruction-form",
    )
    .first()
  if (await anchor.count()) {
    await anchor.evaluate((e) => e.scrollIntoView({ block: "start" }))
    await page.screenshot({
      path: `${out}/viewport-${name}.png`,
      fullPage: false,
      animations: "disabled",
    })
  }
  fs.writeFileSync(`${out}/${name}.aria.txt`, await page.locator("body").ariaSnapshot())
}
const png = await sharp({
  create: { width: 12, height: 12, channels: 3, background: "#7b6fd4" },
})
  .png()
  .toBuffer()
const jpg = await sharp({
  create: { width: 12, height: 12, channels: 3, background: "#c4537e" },
})
  .jpeg()
  .toBuffer()
const pdf = await PDFDocument.create()
pdf.addPage()
const pdfBytes = Buffer.from(await pdf.save())
const { emptyContent } = load("lib/care/instructions.ts")
function command(kind = "general") {
  return {
    operationId: randomUUID(),
    instructionId: randomUUID(),
    expectedVersion: 0,
    action: "create",
    reviewed: true,
    content: {
      ...emptyContent(kind),
      receivedText: "Texto ficticio conservado",
    },
    attachmentId: null,
    reason: null,
  }
}
function sql(statement) {
  const r = spawnSync(
    "psql",
    [
      "postgresql://postgres:postgres@127.0.0.1:55322/postgres",
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
      "-c",
      statement,
    ],
    { encoding: "utf8" },
  )
  assert.equal(r.status, 0, r.stderr)
  return r.stdout.trim()
}
try {
  const a = await context(owner),
    b = await context(carer)
  await a.page.goto(`${base}/cuidado`)
  await a.page.locator(".care-patient-link").filter({ hasText: "Hospital CU02 Norte" }).click()
  await a.page.getByRole("button", { name: "+ agregar medicamento", exact: true }).waitFor()
  await expand(a.page)
  await expand(a.page, "general")
  for (const width of [320, 390, 1440]) {
    await a.page.setViewportSize({ width, height: 900 })
    await snap(a.page, `empty-${width}`)
  }
  await a.page.setViewportSize({ width: 390, height: 900 })
  await a.page.getByRole("button", { name: "+ agregar medicamento", exact: true }).click()
  assert.equal(
    await a.page.locator("#med-nombre").evaluate((e) => e === document.activeElement),
    true,
    "Initial keyboard focus",
  )
  await a.page.getByLabel("Nombre del medicamento *", { exact: true }).fill("Medicamento ficticio")
  await a.page.getByLabel("Dosis o cantidad", { exact: true }).fill("1")
  await a.page.getByLabel("Unidad", { exact: true }).fill("comprimido")
  await a.page.getByRole("button", { name: "1 vez por día", exact: true }).click()
  await a.page.getByRole("button", { name: "2 veces por día", exact: true }).click()
  assert.equal(await a.page.locator('.care-frequency-options [aria-pressed="true"]').count(), 1)
  await a.page.getByRole("button", { name: "Personalizar", exact: true }).click()
  await a.page.getByLabel("Frecuencia personalizada", { exact: true }).fill("Lunes y viernes")
  await a.page.getByRole("button", { name: "2 veces por día", exact: true }).click()
  assert.equal(await a.page.locator("#med-frec-custom").count(), 0)
  await a.page.getByLabel("Momento del día o condiciones", { exact: true }).fill("Mañana y noche")
  await a.page.getByLabel("Desde", { exact: true }).fill("2026-10-14")
  await a.page.getByLabel("Cantidad de días", { exact: true }).fill("10")
  assert.equal(await a.page.locator("#med-hasta").inputValue(), "2026-10-23")
  await a.page
    .getByLabel("Texto recibido (si lo tenés)", { exact: true })
    .fill("Texto de receta ficticia, sin inferencias.")
  await a.page
    .getByLabel("Fuente de la indicación", { exact: true })
    .fill("Receta de papel ficticia")
  await a.page.getByLabel("Profesional declarado", { exact: true }).fill("Profesional Prueba")
  await a.page
    .getByLabel("Tu nota compartida sobre este medicamento", { exact: true })
    .fill("Nota de quien carga, compartida.")
  await a.page.locator("#fi-archivo").setInputFiles({
    name: "respaldo-ficticio.png",
    mimeType: "image/png",
    buffer: png,
  })
  await a.page.locator("#med-nombre").evaluate((e) => {
    e.dataset.cu02Identity = "same-form"
  })
  await a.page.waitForTimeout(16100)
  assert.equal(await a.page.locator("#med-nombre").getAttribute("data-cu02-identity"), "same-form")
  assert.equal(await a.page.locator("#med-nombre").inputValue(), "Medicamento ficticio")
  pass(
    "Sondeo real de 15 segundos conserva nodo, texto, selección y formulario; frecuencia nueva reemplaza anterior; fin inclusivo",
  )
  for (const width of [320, 390, 1440]) {
    await a.page.setViewportSize({ width, height: 900 })
    await snap(a.page, `medication-form-${width}`)
    visual.push({
      width,
      form: await a.page.locator(".care-instruction-form").evaluate((e) => {
        const s = getComputedStyle(e)
        return {
          background: s.backgroundColor,
          padding: s.padding,
          radius: s.borderRadius,
          width: e.getBoundingClientRect().width,
        }
      }),
    })
  }
  await review(a.page)
  assert.equal(
    await a.page
      .getByRole("checkbox", {
        name: "Revisé el paciente, la carga, su fuente y los datos que faltan.",
      })
      .evaluate((e) => e === document.activeElement),
    true,
    "Keyboard-accessible explicit review",
  )
  for (const width of [320, 390, 1440]) {
    await a.page.setViewportSize({ width, height: 900 })
    await snap(a.page, `review-${width}`)
  }
  await a.page.getByRole("button", { name: "Confirmar guardado", exact: true }).evaluate((e) => {
    e.click()
    e.click()
  })
  await a.page
    .getByText("Guardado confirmado. La revisión quedó registrada.", {
      exact: true,
    })
    .waitFor()
  let rows = await list(a.ctx)
  assert.equal(rows.length, 1)
  const med = rows[0]
  f.medicationId = med.id
  assert.equal(med.current.content.indicationDate, null)
  assert.equal(med.current.content.medication.durationDays, 10)
  assert.equal(med.current.content.medication.frequency, "twice_daily")
  assert.equal(med.current.noteAuthor.id, owner.id)
  assert(med.current.attachment)
  await select(b.page)
  await expand(b.page)
  assert.equal((await list(b.ctx))[0].id, med.id)
  const download = await b.ctx.request.get(
    `${api(f.circleA)}/attachments/${med.current.attachment.id}`,
  )
  assert.equal(download.status(), 200)
  assert((await download.body()).equals(png))
  assert(download.headers()["cache-control"].includes("no-store"))
  const path = `${f.circleA}/${med.current.attachment.id}`
  assert(
    (await owner.client.storage.from(bucket).createSignedUrl(path, 60)).error,
    "No signed downloads even for member",
  )
  assert(
    !(await owner.client.storage.from(bucket).download(path)).error,
    "Authenticated Storage download",
  )
  assert(
    (
      await owner.client.storage
        .from(bucket)
        .upload(path, png, { upsert: true, contentType: "image/png" })
    ).error,
    "Immutable file",
  )
  pass(
    "Carga/revisión/doble clic persiste una versión; otra sesión/cuidador consulta y descarga PNG real; sin URLs firmadas ni overwrite",
  )
  // Two genuine sessions edit the same version; preserve local draft until explicit choice.
  await expand(a.page)
  await a.page.locator("#med-lista").getByRole("button", { name: "Corregir", exact: true }).click()
  await b.page.locator("#med-lista").getByRole("button", { name: "Corregir", exact: true }).click()
  await a.page.locator("#fi-fuente").fill("Fuente corregida por titular")
  await b.page.locator("#fi-fuente").fill("Edición local del cuidador")
  await save(a.page)
  await review(b.page)
  await b.page.getByRole("button", { name: "Confirmar guardado", exact: true }).click()
  await b.page.getByRole("heading", { name: "Hay otra versión guardada" }).waitFor()
  await snap(b.page, "conflict-390")
  await b.page.getByRole("button", { name: "Conservar mi edición y revisar" }).click()
  assert.equal(await b.page.locator("#fi-fuente").inputValue(), "Edición local del cuidador")
  await b.page.locator("#med-nota").fill("Nota registrada por la cuenta cuidadora")
  await save(b.page)
  let history = await detail(a.ctx, med.id)
  assert.equal(history.current.version, 3)
  assert.equal(history.current.noteAuthor.id, carer.id)
  assert.equal(history.revisions[2].content.source, "Receta de papel ficticia")
  assert.equal(history.revisions[2].noteAuthor.id, owner.id)
  await a.page.getByRole("button", { name: "Actualizar listado" }).click()
  await a.page.getByText("Revisó Cuenta CU02 carer · v3", { exact: true }).waitFor()
  await a.page.locator("#med-lista").getByRole("button", { name: "Registrar suspensión" }).click()
  await a.page.getByLabel("Cambio informado *").fill("Suspensión informada en llamada ficticia")
  await save(a.page)
  await b.page.getByRole("button", { name: "Actualizar listado" }).click()
  await b.page.getByRole("button", { name: "Registrar reanudación" }).waitFor()
  await b.page.getByRole("button", { name: "Registrar reanudación" }).click()
  await b.page.getByLabel("Cambio informado *").fill("Reanudación informada ficticia")
  await save(b.page)
  history = await detail(a.ctx, med.id)
  assert.equal(history.current.state, "active")
  assert.equal(history.current.version, 5)
  pass(
    "Conflicto real entre dos sesiones conserva edición local; resolución explícita; fuente y nota iniciales preservadas; suspensión/reanudación revisadas",
  )
  // Lose the response after a real Storage upload. No instruction exists until its commit.
  await expand(a.page, "general")
  await a.page.getByRole("button", { name: "+ agregar indicación", exact: true }).click()
  const literal =
    "  <script>window.cu02Executed=true</script>\nCaminar si el profesional lo indicó.  "
  await a.page.locator("#fi-texto").fill(literal)
  await a.page.locator("#fi-archivo").setInputFiles({
    name: "fuente-ficticia.pdf",
    mimeType: "application/pdf",
    buffer: pdfBytes,
  })
  for (const width of [320, 390, 1440]) {
    await a.page.setViewportSize({ width, height: 900 })
    await snap(a.page, `general-form-${width}`)
  }
  let loseUpload = true
  await a.page.route("**/instructions/attachments/*", async (r) => {
    if (r.request().method() === "POST" && loseUpload) {
      loseUpload = false
      const real = await r.fetch()
      assert.equal(real.status(), 200)
      await r.abort("failed")
    } else await r.continue()
  })
  await review(a.page)
  await a.page.getByRole("button", { name: "Confirmar guardado", exact: true }).click()
  await a.page.getByRole("heading", { name: "Comprobar guardado" }).waitFor()
  assert.equal((await list(a.ctx)).length, 1, "Upload alone never saves indication")
  await a.page.getByRole("button", { name: "Comprobar resultado" }).click()
  await a.page.getByRole("button", { name: "Reintentar el mismo guardado" }).click()
  await a.page
    .getByText("Guardado confirmado. La revisión quedó registrada.", {
      exact: true,
    })
    .waitFor()
  await a.page.unroute("**/instructions/attachments/*")
  rows = await list(a.ctx)
  const general = rows.find((r) => r.current.content.kind === "general")
  assert(general)
  f.generalId = general.id
  assert.equal(general.current.content.receivedText, literal)
  assert.equal(general.current.content.indicationDate, null)
  assert.equal(general.current.content.professional, null)
  assert.equal(await a.page.evaluate(() => window.cu02Executed), undefined)
  assert(
    (
      await (
        await b.ctx.request.get(`${api(f.circleA)}/attachments/${general.current.attachment.id}`)
      ).body()
    ).equals(pdfBytes),
  )
  // Replacement retains old historical attachment.
  await a.page
    .locator("#indicaciones-lista")
    .getByRole("button", { name: "Corregir", exact: true })
    .click()
  await a.page.locator("#fi-archivo").setInputFiles({
    name: "fuente-corregida.jpg",
    mimeType: "image/jpeg",
    buffer: jpg,
  })
  await save(a.page)
  history = await detail(a.ctx, general.id)
  assert.equal(history.revisions.length, 2)
  assert.notEqual(history.current.attachment.id, general.current.attachment.id)
  assert.equal(
    (
      await b.ctx.request.get(`${api(f.circleA)}/attachments/${general.current.attachment.id}`)
    ).status(),
    200,
  )
  await a.page
    .locator("#indicaciones-lista")
    .getByRole("button", { name: "Archivar", exact: true })
    .click()
  await a.page.getByLabel("Cambio informado *").fill("Archivo declarado, se conserva antecedente")
  await save(a.page)
  assert.equal((await detail(a.ctx, general.id)).current.state, "archived")
  await a.page.getByLabel("Ver archivados", { exact: true }).check()
  await expand(a.page, "general")
  assert.equal(await a.page.locator("#indicaciones-lista article").count(), 1)
  await a.page
    .locator("#indicaciones-lista")
    .getByRole("button", { name: "Ver detalle e historia" })
    .click()
  await a.page.getByRole("heading", { name: "Detalle e historia" }).waitFor()
  await snap(a.page, "archived-history-1440")
  await a.page.getByRole("button", { name: "Cerrar detalle" }).click()
  await a.page.getByLabel("Ver archivados", { exact: true }).uncheck()
  pass(
    "Texto literal inerte e incompleto; PDF privado real; subida parcial reconciliada; reemplazo JPEG conserva archivo histórico; archivo sin borrar historia",
  )
  // Lose a real database commit response; operation receipt reconciles without duplication.
  await a.page.getByRole("button", { name: "+ agregar indicación", exact: true }).click()
  await a.page.locator("#fi-texto").fill("Pauta condicional ficticia; no es una tarea diaria.")
  let loseCommit = true
  await a.page.route(api(f.circleA), async (r) => {
    if (r.request().method() === "POST" && loseCommit) {
      loseCommit = false
      const real = await r.fetch()
      assert.equal(real.status(), 200)
      await r.abort("failed")
    } else await r.continue()
  })
  await review(a.page)
  await a.page.getByRole("button", { name: "Confirmar guardado", exact: true }).click()
  await a.page.getByRole("heading", { name: "Comprobar guardado" }).waitFor()
  await snap(a.page, "uncertain-1440")
  await a.page.getByRole("button", { name: "Comprobar resultado" }).click()
  await a.page
    .getByText("Guardado confirmado. La revisión quedó registrada.", {
      exact: true,
    })
    .waitFor()
  await a.page.unroute(api(f.circleA))
  assert.equal((await list(a.ctx)).length, 3)
  const duplicate = command()
  const responses = await Promise.all([
    a.ctx.request.post(api(f.circleA), { data: duplicate }),
    a.ctx.request.post(api(f.circleA), { data: duplicate }),
  ])
  assert(responses.every((r) => r.status() === 200))
  assert.equal((await detail(a.ctx, duplicate.instructionId)).revisions.length, 1)
  assert.equal(
    (
      await a.ctx.request.post(api(f.circleA), {
        data: {
          ...duplicate,
          content: { ...duplicate.content, source: "otro" },
        },
      })
    ).status(),
    409,
  )
  assert.equal(
    (
      await a.ctx.request.post(api(f.circleA), {
        data: { ...command(), origin: "professional" },
      })
    ).status(),
    400,
  )
  assert.equal(
    (
      await owner.client.rpc("care_instruction_command", {
        p_circle: f.circleB,
        p_command: { ...duplicate, operationId: randomUUID() },
      })
    ).data.status,
    404,
  )
  pass(
    "Respuesta de commit perdida se reconcilia; dos POST concurrentes producen una revisión; IDs, procedencia y operación no reasignables",
  )
  for (const [name, mime, bytes, expected] of [
    ["falso.pdf", "application/pdf", Buffer.from("<script>bad</script>"), 415],
    ["truncada.png", "image/png", png.subarray(0, 20), 415],
    ["tipo.jpg", "image/jpeg", png, 415],
    ["grande.pdf", "application/pdf", Buffer.alloc(3145729), 413],
  ]) {
    const res = await a.ctx.request.post(`${api(f.circleA)}/attachments/${randomUUID()}`, {
      multipart: {
        instructionId: randomUUID(),
        file: { name, mimeType: mime, buffer: bytes },
      },
    })
    assert.equal(res.status(), expected, name)
  }
  pdf.addJavaScript("test", 'app.alert("test")')
  assert.equal(
    (
      await a.ctx.request.post(`${api(f.circleA)}/attachments/${randomUUID()}`, {
        multipart: {
          instructionId: randomUUID(),
          file: {
            name: "activo.pdf",
            mimeType: "application/pdf",
            buffer: Buffer.from(await pdf.save()),
          },
        },
      })
    ).status(),
    415,
  )
  // Expired orphan cleanup uses real Storage and ordinary member session.
  const orphan = randomUUID()
  assert.equal(
    (
      await a.ctx.request.post(`${api(f.circleA)}/attachments/${orphan}`, {
        multipart: {
          instructionId: randomUUID(),
          file: { name: "pendiente.png", mimeType: "image/png", buffer: png },
        },
      })
    ).status(),
    200,
  )
  sql(
    `update public.care_instruction_attachments set expires_at=now()-interval '1 second' where id='${orphan}'`,
  )
  assert(
    (await owner.client.storage.from(bucket).download(`${f.circleA}/${orphan}`)).error,
    "Expired staged object unreadable",
  )
  await list(a.ctx)
  assert.equal(
    sql(
      `select count(*) from storage.objects where bucket_id='care-instruction-files' and name='${f.circleA}/${orphan}'`,
    ),
    "0",
    "Physical orphan removed",
  )
  assert.equal(
    sql(`select cleaned from public.care_instruction_attachments where id='${orphan}'`),
    "t",
  )
  pass(
    "Archivos falsos, truncados, MIME incoherente, PDF activo y >3 MB rechazados; huérfano vencido inaccesible y eliminado físicamente con sesión ordinaria",
  )
  for (const person of [stranger, doctor, secretary, admin]) {
    const t = await context(person)
    for (const path of [
      api(f.circleA),
      `${api(f.circleA)}/${med.id}`,
      `${api(f.circleA)}/attachments/${med.current.attachment.id}`,
    ])
      assert.equal((await t.ctx.request.get(path)).status(), 404)
    assert.equal((await t.ctx.request.post(api(f.circleA), { data: command() })).status(), 404)
    assert.equal(
      (
        await person.client.rpc("care_instruction_read", {
          p_circle: f.circleA,
        })
      ).data,
      null,
    )
    assert.equal(
      ok(
        await person.client
          .from("care_instruction_revisions")
          .select("version")
          .eq("instruction_id", med.id),
      ).length,
      0,
    )
    assert((await person.client.storage.from(bucket).download(path)).error)
  }
  assert.equal((await b.ctx.request.get(api(f.circleB))).status(), 404)
  const secondary = command()
  secondary.attachmentId = randomUUID()
  assert.equal(
    (
      await a.ctx.request.post(`${api(f.circleB)}/attachments/${secondary.attachmentId}`, {
        multipart: {
          instructionId: secondary.instructionId,
          file: { name: "otro-circulo.png", mimeType: "image/png", buffer: png },
        },
      })
    ).status(),
    200,
  )
  assert.equal((await a.ctx.request.post(api(f.circleB), { data: secondary })).status(), 200)
  assert.equal(
    (await b.ctx.request.get(`${api(f.circleB)}/attachments/${secondary.attachmentId}`)).status(),
    404,
  )
  assert(
    (await carer.client.storage.from(bucket).download(`${f.circleB}/${secondary.attachmentId}`))
      .error,
  )
  assert.notEqual(
    (await a.ctx.request.get(`${s.API_URL}/storage/v1/object/public/${bucket}/${path}`)).status(),
    200,
  )
  assert.equal(
    (
      await a.ctx.request.post(api(f.circleA), {
        data: { ...command(), attachmentId: secondary.attachmentId },
      })
    ).status(),
    409,
  )
  assert.equal(
    (await b.ctx.request.get(`${api(f.circleB)}/${secondary.instructionId}`)).status(),
    404,
  )
  await membership(doctor, f.patientA, f.hospitalA, "caregiver")
  const dcmd = command()
  assert.equal(
    ok(
      await doctor.client.rpc("care_instruction_command", {
        p_circle: f.circleA,
        p_command: dcmd,
      }),
    ).status,
    200,
  )
  assert.equal(
    ok(
      await doctor.client.rpc("care_instruction_read", {
        p_circle: f.circleA,
        p_id: dcmd.instructionId,
      }),
    ).origin,
    "manual_family",
  )
  pass(
    "Homónimos/dos hospitales/múltiples vínculos aislados; ajeno, médico, secretaría y admin sin membresía denegados; médico con membresía personal conserva origen manual",
  )
  // Network failure hides sensitive content without clearing the editor in this context.
  await select(a.page)
  await a.page.getByRole("button", { name: "+ agregar medicamento", exact: true }).click()
  await a.page.locator("#med-nombre").fill("Borrador solo de Norte")
  await a.ctx.setOffline(true)
  await a.page
    .getByText("No pudimos comprobar tu acceso. Reintentá cuando tengas conexión.", { exact: true })
    .waitFor()
  assert(!(await a.page.locator("#med-nombre").isVisible()))
  await a.ctx.setOffline(false)
  await a.page.locator("#med-nombre").waitFor({ state: "visible" })
  assert.equal(await a.page.locator("#med-nombre").inputValue(), "Borrador solo de Norte")
  await a.page.locator(".care-selector a").filter({ hasText: "Cuido a…" }).click()
  await a.page.waitForURL(`${base}/cuidado/${f.circleB}`)
  assert.equal(await a.page.locator("#med-nombre").count(), 0)
  await a.page.goBack()
  await a.page.getByRole("heading", { name: "Indicaciones y tratamiento" }).waitFor()
  assert.equal(await a.page.locator("#med-nombre").count(), 0)
  await a.page.goForward()
  await a.page.getByRole("heading", { name: "Indicaciones y tratamiento" }).waitFor()
  assert.equal(await a.page.locator("#med-nombre").count(), 0)
  await select(a.page)
  for (const width of [320, 390, 1440]) {
    await a.page.setViewportSize({ width, height: 900 })
    await expand(a.page)
    await expand(a.page, "general")
    await snap(a.page, `cards-${width}`)
  }
  assert(
    await a.page.evaluate(
      () =>
        !Object.keys(localStorage).some((k) => /cu02|care|instruction/.test(k)) &&
        sessionStorage.length === 0,
    ),
  )
  pass(
    "Red offline oculta y bloquea; recuperar permiso conserva borrador solo en memoria; cambiar homónimo y atrás/adelante no arrastran edición; UI/axe 320/390/1440",
  )
  // Late list response from the old patient cannot repopulate the new route.
  await a.page.route(api(f.circleA), async (r) => {
    const real = await r.fetch()
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await r.fulfill({ response: real })
  })
  await a.page.getByRole("button", { name: "Actualizar listado" }).click()
  await a.page.locator(".care-selector a").filter({ hasText: "Cuido a…" }).click()
  await a.page.waitForURL(`${base}/cuidado/${f.circleB}`)
  await a.page.waitForTimeout(2500)
  assert.equal(await a.page.getByText("Medicamento ficticio", { exact: true }).count(), 0)
  await a.page.unroute(api(f.circleA))
  await select(b.page)
  await b.page.getByRole("button", { name: "+ agregar medicamento", exact: true }).click()
  await b.page.locator("#med-nombre").fill("Borrador a revocar")
  const jwt = ok(await carer.client.auth.getSession()).session.access_token
  assert.equal(
    ok(
      await svc.rpc("care_admin_command", {
        p_actor: admin.id,
        p_command: {
          kind: "revoke_membership",
          operationId: randomUUID(),
          membershipId: mCarer.membershipId,
        },
      }),
    ).status,
    200,
  )
  assert.equal(ok(await carer.client.auth.getSession()).session.access_token, jwt)
  assert.equal(
    (
      await b.ctx.request.get(`${api(f.circleA)}/attachments/${med.current.attachment.id}`)
    ).status(),
    404,
  )
  assert.equal(
    ok(
      await carer.client.rpc("care_instruction_command", {
        p_circle: f.circleA,
        p_command: command(),
      }),
    ).status,
    404,
  )
  assert((await carer.client.storage.from(bucket).download(path)).error)
  await b.page.waitForURL(`${base}/cuidado`, { timeout: 23000 })
  assert.equal(await b.page.locator("#med-nombre").count(), 0)
  ok(await svc.from("hospitals").update({ active: false }).eq("id", f.hospitalA))
  assert.equal((await a.ctx.request.get(api(f.circleA))).status(), 404)
  assert.equal((await a.ctx.request.post(api(f.circleA), { data: command() })).status(), 404)
  assert.equal(
    (
      await a.ctx.request.get(`${api(f.circleA)}/attachments/${med.current.attachment.id}`)
    ).status(),
    404,
  )
  assert.equal((await a.ctx.request.get(api(f.circleB))).status(), 200)
  ok(await svc.from("hospitals").update({ active: true }).eq("id", f.hospitalA))
  await membership(carer, f.patientA, f.hospitalA, "caregiver")
  ok(await svc.auth.admin.updateUserById(owner.id, { ban_duration: "1h" }))
  assert.equal(
    ok(
      await owner.client.rpc("care_instruction_command", {
        p_circle: f.circleA,
        p_command: command(),
      }),
    ).status,
    404,
  )
  assert((await owner.client.storage.from(bucket).download(path)).error)
  ok(await svc.auth.admin.updateUserById(owner.id, { ban_duration: "none" }))
  pass(
    "Respuesta tardía aislada; revocación con JWT idéntico retira formulario y descargas; hospital inactivo y ban global deniegan lectura/escritura sin afectar otros vínculos",
  )
  const final = await context(owner)
  await select(final.page)
  await final.page.getByRole("button", { name: "Salir", exact: true }).click()
  await final.page.getByRole("button", { name: "Cerrar sesión", exact: true }).click()
  await final.page.waitForURL((u) => u.pathname === "/login")
  await final.page.goBack()
  await final.page.waitForURL((u) => u.pathname === "/login")
  assert.equal(await final.page.getByText("Medicamento ficticio", { exact: true }).count(), 0)
  fs.writeFileSync("/tmp/cu02-fixtures.json", JSON.stringify(f, null, 2), {
    mode: 0o600,
  })
  pass(
    "Logout/atrás no recupera datos; fixtures locales conservadas para repetir recorrido; ninguna API externa ni mensaje",
  )
} catch (error) {
  const page = contexts[0]?.pages()[0]
  if (page) {
    await page.screenshot({ path: "/tmp/cu02-failure.png", fullPage: true })
    fs.writeFileSync("/tmp/cu02-failure.aria.txt", await page.locator("body").ariaSnapshot())
    console.log("Visible care alerts:", await page.locator(".care-alert:visible").allTextContents())
  }
  throw error
} finally {
  fs.writeFileSync(
    `${out}/results.json`,
    JSON.stringify({ results, accessibility, visual }, null, 2) + "\n",
  )
  await browser.close()
}
