// Real local Auth/Postgres/Storage. Only deliberate network loss/delay is injected.
// Interfaz del rework (L7): el registro completo de seguimiento vive en Hábitos, dentro de «Registro completo y
// organización»; el resto del panel conserva sus controles.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes, createHash } from "node:crypto"
import { createClient } from "@supabase/supabase-js"

import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname), "Local app required")
const out = process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-03/implementation"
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
    { id: f.hospitalA, name: "Hospital CU03 Norte" },
    { id: f.hospitalB, name: "Hospital CU03 Sur" },
  ]),
)
async function account(key, role, hospital = f.hospitalA) {
  const email = `cu03-${key}-${randomUUID()}@example.invalid`,
    password = randomBytes(20).toString("hex")
  const user = ok(await svc.auth.admin.createUser({ email, password, email_confirm: true })).user
  if (role) {
    ok(
      await svc.from("staff_profiles").insert({
        user_id: user.id,
        hospital_id: hospital,
        role,
        name: `CU03 ${key}`,
        email,
      }),
    )
    if (role === "doctor")
      ok(
        await svc.from("doctors").insert({
          id: user.id,
          organization_id: hospital,
          name: `CU03 ${key}`,
          email,
          license_number: "TEST-CU03",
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
      dni: `CU03-${randomUUID()}`,
      birth_date: "1980-02-03",
    },
    {
      id: f.patientB,
      doctor_id: doctorB.id,
      hospital_id: f.hospitalB,
      full_name: "Alex Prueba",
      dni: `CU03-${randomUUID()}`,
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
    name: `Cuenta CU03 ${Object.keys(f.accounts).find((k) => f.accounts[k].id === person.id)}`,
    role,
    ...(role === "patient"
      ? { identityVerified: true }
      : {
          relationship: "Familia",
          authorizedBy: "patient",
          authorizationReference: "Autorización ficticia local de CU03",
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
fs.writeFileSync("/tmp/cu03-fixtures.json", JSON.stringify(f, null, 2), {
  mode: 0o600,
})
const api = (circle) => `${base}/api/care/circles/${circle}/instructions`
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
// Hábitos con el registro completo abierto (el desplegable se abre solo con ?schedule=).
async function openFollow(page) {
  const box = page.locator("details").filter({ has: page.locator("summary", { hasText: "Registro completo y organización" }) })
  await box.waitFor()
  if (!(await box.evaluate((d) => d.open))) await box.locator("summary").first().click()
  await page.getByRole("heading", { name: "Hábitos de seguimiento", exact: true }).waitFor()
}
async function habits(page, circle) {
  await page.goto(`${base}/cuidado/${circle}/habitos`)
  await openFollow(page)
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
const { emptyContent } = load("lib/care/instructions.ts")
const { dayInZone, shiftDay } = load("lib/care/follow-up.ts")
const today = dayInZone("America/Argentina/Tucuman"),
  yesterday = shiftDay(today, -1)
const follow = (c) => `${base}/api/care/circles/${c}/follow-up`
const blank = () => ({
  action: "activate",
  operationId: randomUUID(),
  scheduleId: randomUUID(),
  instructionId: randomUUID(),
  sourceVersion: 1,
  expectedVersion: 0,
  reviewed: true,
  config: null,
  key: null,
  outcome: null,
  precision: null,
  date: null,
  at: null,
  note: null,
})
const content = emptyContent("medication")
content.medication.name = "Medicación ficticia CU03"
content.medication.frequency = "twice_daily"
content.medication.moment = "Mañana y noche"
content.receivedText = "Texto ficticio, sin separación automática"
const iid = randomUUID(),
  ic = {
    action: "create",
    operationId: randomUUID(),
    instructionId: iid,
    expectedVersion: 0,
    reviewed: true,
    content,
    attachmentId: null,
    reason: null,
  }
assert.equal(
  ok(
    await owner.client.rpc("care_instruction_command", {
      p_circle: f.circleA,
      p_command: ic,
    }),
  ).status,
  200,
)
async function snap(page, name) {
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
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    name + " overflow",
  )
  await page.locator(".care-follow").scrollIntoViewIfNeeded()
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true })
  await page.screenshot({ path: `${out}/viewport-${name}.png` })
  fs.writeFileSync(`${out}/${name}.aria.txt`, await page.locator(".care-follow").ariaSnapshot())
}
async function rpc(person, cmd, circle = f.circleA) {
  return ok(
    await person.client.rpc("care_follow_command", {
      p_circle: circle,
      p_command: cmd,
    }),
  )
}
async function read(person, id, from = today, to = today) {
  return ok(
    await person.client.rpc("care_follow_read", {
      p_circle: f.circleA,
      p_schedule: id,
      p_from: from,
      p_to: to,
    }),
  )
}
try {
  const a = await context(owner),
    b = await context(carer)
  const page = a.page
  await habits(page, f.circleA)
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await snap(page, `empty-${width}`)
  }
  await page
    .getByRole("button", {
      name: "Organizar una indicación revisada",
      exact: true,
    })
    .click()
  await page.getByLabel("Indicación revisada").selectOption(iid)
  await page.getByLabel("Inicio del seguimiento", { exact: true }).fill(yesterday)
  await page.getByLabel("Organización declarada").selectOption("daily")
  await page.getByRole("button", { name: "2 por día", exact: true }).click()
  await page.getByLabel("Momento u orden 1", { exact: true }).fill("Mañana")
  await page.getByLabel("Momento u orden 2", { exact: true }).fill("Noche")
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await snap(page, `organize-${width}`)
  }
  const input = page.getByLabel("Momento u orden 1", { exact: true })
  await input.focus()
  await input.evaluate((e) => {
    window.__cu03Input = e
  })
  await page.waitForTimeout(16000)
  assert(
    await input.evaluate((e) => window.__cu03Input === e && document.activeElement === e),
    "Polling preserves node/focus",
  )
  assert.equal(await input.inputValue(), "Mañana")
  await page.getByRole("button", { name: "Revisar próximas ocasiones", exact: true }).click()
  await page.getByRole("heading", { name: /Revisión antes de activar/ }).waitFor()
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await snap(page, `preview-${width}`)
  }
  await page
    .getByRole("checkbox", {
      name: "Revisé paciente, pauta y organización familiar.",
      exact: true,
    })
    .check()
  await page.getByRole("button", { name: "Confirmar seguimiento", exact: true }).click()
  await page
    .getByText("Seguimiento organizado y compartido con el círculo.", {
      exact: true,
    })
    .waitFor()
  await page.getByRole("button", { name: "Registrar lo ocurrido", exact: true }).first().waitFor()
  const schedules = ok(
    await owner.client.rpc("care_follow_list", { p_circle: f.circleA }),
  ).schedules
  assert.equal(schedules.length, 1)
  const sid = schedules[0].id
  f.schedule = sid
  f.instruction = iid
  fs.writeFileSync("/tmp/cu03-fixtures.json", JSON.stringify(f, null, 2), {
    mode: 0o600,
  })
  assert.equal((await read(carer, sid)).occasions.length, 2)
  pass("UI organization + server preview + persistent shared occasions + polling preserves editor")
  // Two real sessions concurrently write incompatible results; one wins, one conflicts.
  const mark = {
    ...blank(),
    action: "record",
    scheduleId: sid,
    instructionId: iid,
    key: `${yesterday}:1`,
    outcome: "done",
    precision: "day",
    date: yesterday,
  }
  const pair = await Promise.all([
    rpc(owner, mark),
    rpc(carer, { ...mark, operationId: randomUUID(), outcome: "not_done" }),
  ])
  assert.deepEqual(pair.map((x) => x.status).sort(), [200, 409])
  const row = (await read(owner, sid, yesterday, yesterday)).occasions[0]
  assert.equal(row.history.length, 1)
  const retry =
    pair[0].status === 200
      ? await rpc(owner, mark)
      : await rpc(owner, {
          ...mark,
          operationId: randomUUID(),
          expectedVersion: 1,
        })
  assert.equal(retry.status, 200)
  pass("Two accounts concurrent: unique current result, conflict, immutable history")
  // UI declaration with lost response after real commit, reconciled by receipt.
  await page.getByRole("button", { name: "Registrar lo ocurrido", exact: true }).first().click()
  await page.getByRole("button", { name: "Realizada ahora", exact: true }).click()
  await page
    .getByLabel("Motivo o nota de esta ocasión (opcional)")
    .fill("Nota ficticia de la ocasión")
  await page.getByRole("checkbox", { name: /Confirmo esta declaración/ }).check()
  let lost = false
  await a.ctx.route("**/follow-up", async (route) => {
    if (route.request().method() === "POST" && !lost) {
      lost = true
      const response = await route.fetch()
      assert.equal(response.status(), 200)
      await route.abort("failed")
    } else await route.continue()
  })
  await page.getByRole("button", { name: "Guardar declaración", exact: true }).click()
  await page.getByRole("button", { name: "Comprobar resultado", exact: true }).waitFor()
  await page.getByRole("button", { name: "Comprobar resultado", exact: true }).click()
  await page
    .getByText("Declaración guardada y compartida con el círculo.", {
      exact: true,
    })
    .waitFor()
  await a.ctx.unroute("**/follow-up")
  assert.equal((await read(carer, sid)).occasions[0].version, 1)
  await page.reload()
  await openFollow(page)
  await page
    .getByRole("button", { name: "Consultar / corregir registro", exact: true })
    .first()
    .waitFor()
  await page
    .getByRole("button", { name: "Consultar / corregir registro", exact: true })
    .first()
    .click()
  await page.getByLabel("Resultado").selectOption("not_done")
  await page.getByLabel("Día declarado", { exact: true }).fill(yesterday)
  await page.getByRole("checkbox", { name: /Confirmo esta declaración/ }).check()
  await page.getByRole("button", { name: "Guardar declaración", exact: true }).click()
  await page
    .getByText("Declaración guardada y compartida con el círculo.", {
      exact: true,
    })
    .waitFor()
  let saved = (await read(carer, sid)).occasions[0]
  assert.equal(saved.version, 2)
  assert.equal(saved.history[0].outcome, "not_done")
  assert.equal(saved.history[0].at, null)
  await page
    .getByRole("button", { name: "Consultar / corregir registro", exact: true })
    .first()
    .click()
  await page.getByLabel("Resultado").selectOption("withdraw")
  await page.getByRole("checkbox", { name: /Confirmo esta declaración/ }).check()
  await page.getByRole("button", { name: "Guardar declaración", exact: true }).click()
  await page
    .getByText("Declaración guardada y compartida con el círculo.", {
      exact: true,
    })
    .waitFor()
  saved = (await read(owner, sid)).occasions[0]
  assert.equal(saved.version, 3)
  assert.equal(saved.history[0].outcome, null)
  assert.equal(saved.history.length, 3)
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await snap(page, `occasions-${width}`)
  }
  pass("Real commit response loss + receipt + reload + late correction + withdrawal with history")
  // Conditional instructions: no daily obligations and occurrence only after an explicit condition.
  const ci = {
    ...ic,
    instructionId: randomUUID(),
    operationId: randomUUID(),
    content: {
      ...emptyContent("general"),
      receivedText: "Acción ficticia si ocurre la condición",
    },
  }
  assert.equal(
    ok(
      await owner.client.rpc("care_instruction_command", {
        p_circle: f.circleA,
        p_command: ci,
      }),
    ).status,
    200,
  )
  const condition = {
    ...blank(),
    instructionId: ci.instructionId,
    config: {
      zone: "America/Argentina/Tucuman",
      start: yesterday,
      end: null,
      mode: "conditional",
      slots: [],
      weekdays: [],
      hours: null,
      anchor: null,
    },
  }
  assert.equal((await rpc(owner, condition)).status, 200)
  assert.equal((await read(owner, condition.scheduleId)).occasions.length, 0)
  const cc = {
    ...blank(),
    action: "condition",
    instructionId: ci.instructionId,
    scheduleId: condition.scheduleId,
    outcome: "done",
    precision: "day",
    date: today,
  }
  cc.key = cc.operationId
  assert.equal((await rpc(owner, cc)).status, 200)
  assert.equal((await rpc(owner, cc)).replayed, true)
  assert.equal((await read(carer, condition.scheduleId)).occasions.length, 1)
  pass("Conditional source creates zero obligations until condition is declared, idempotently")
  const overlappingA = await read(owner, sid, yesterday, today)
  const overlappingB = await read(carer, sid, today, shiftDay(today, 1))
  assert.deepEqual(
    overlappingA.occasions.filter((o) => o.date === today),
    overlappingB.occasions.filter((o) => o.date === today),
  )
  // Race a future occasion declaration against an existing CU-02 suspension.
  const raceInstruction = { ...ci, instructionId: randomUUID(), operationId: randomUUID() }
  assert.equal(
    ok(
      await owner.client.rpc("care_instruction_command", {
        p_circle: f.circleA,
        p_command: raceInstruction,
      }),
    ).status,
    200,
  )
  const racePlan = {
    ...blank(),
    instructionId: raceInstruction.instructionId,
    config: { ...schedules[0].config, start: today },
  }
  assert.equal((await rpc(owner, racePlan)).status, 200)
  const raceMark = {
    ...blank(),
    action: "record",
    instructionId: raceInstruction.instructionId,
    scheduleId: racePlan.scheduleId,
    key: `${shiftDay(today, 1)}:1`,
    outcome: "done",
    precision: "day",
    date: today,
  }
  const raceResults = await Promise.all([
    rpc(owner, raceMark),
    carer.client.rpc("care_instruction_command", {
      p_circle: f.circleA,
      p_command: {
        ...raceInstruction,
        operationId: randomUUID(),
        action: "suspend",
        expectedVersion: 1,
        content: null,
        reason: "Suspensión ficticia concurrente",
      },
    }),
  ])
  assert([200, 409].includes(raceResults[0].status))
  assert.equal(ok(raceResults[1]).status, 200)
  const raced = (await read(owner, racePlan.scheduleId, shiftDay(today, 1), shiftDay(today, 1)))
    .occasions[0]
  assert(raced.cancelled)
  assert.equal(raced.history.length, raceResults[0].status === 200 ? 1 : 0)
  pass(
    "Overlapping ranges keep identity; suspension/record race serializes and preserves any committed declaration",
  )
  // Existing CU-02 API: note correction preserves; pauta correction/suspend/archive close transactionally.
  let rev = await a.ctx.request.post(api(f.circleA), {
    data: {
      ...ic,
      action: "correct",
      expectedVersion: 1,
      operationId: randomUUID(),
      content: { ...content, note: "Solo nota" },
    },
  })
  assert.equal(rev.status(), 200)
  assert.equal(
    ok(await owner.client.rpc("care_follow_list", { p_circle: f.circleA })).schedules.find(
      (s) => s.id === sid,
    ).closedAt,
    null,
  )
  rev = await a.ctx.request.post(api(f.circleA), {
    data: {
      ...ic,
      action: "suspend",
      expectedVersion: 2,
      operationId: randomUUID(),
      content: null,
      reason: "Suspensión informada ficticia",
    },
  })
  assert.equal(rev.status(), 200)
  assert(
    (await read(owner, sid, shiftDay(today, 1), shiftDay(today, 1))).occasions.every(
      (o) => o.cancelled,
    ),
  )
  assert((await read(owner, sid, yesterday, yesterday)).occasions.every((o) => !o.cancelled))
  rev = await a.ctx.request.post(api(f.circleA), {
    data: {
      ...ic,
      action: "resume",
      expectedVersion: 3,
      operationId: randomUUID(),
      content: null,
      reason: "Reanudación informada ficticia",
    },
  })
  assert.equal(rev.status(), 200)
  assert(
    (await read(owner, sid, shiftDay(today, 1), shiftDay(today, 1))).occasions.every(
      (o) => o.cancelled,
    ),
    "Resume does not silently reactivate",
  )
  const restart = {
    ...blank(),
    instructionId: iid,
    sourceVersion: 4,
    expectedVersion: 1,
    config: { ...schedules[0].config, start: shiftDay(today, 1) },
  }
  assert.equal((await rpc(owner, restart)).status, 200)
  rev = await a.ctx.request.post(api(f.circleA), {
    data: {
      ...ic,
      action: "archive",
      expectedVersion: 4,
      operationId: randomUUID(),
      content: null,
      reason: "Archivo ficticio",
    },
  })
  assert.equal(rev.status(), 200)
  assert.equal(
    (
      await rpc(owner, {
        ...mark,
        operationId: randomUUID(),
        expectedVersion: (await read(owner, sid, yesterday, yesterday)).occasions[0].version,
        outcome: "done",
      })
    ).status,
    200,
    "Late record after archive",
  )
  assert.equal(
    (
      await rpc(owner, {
        ...restart,
        operationId: randomUUID(),
        scheduleId: randomUUID(),
        sourceVersion: 5,
      })
    ).status,
    409,
  )
  pass(
    "CU-02 existing API: note, suspension, resume with new start, terminal archive, past still correctable",
  )
  // Authorization, direct surfaces, no role inheritance.
  for (const person of [doctor, secretary, admin, stranger]) {
    assert.equal(ok(await person.client.rpc("care_follow_list", { p_circle: f.circleA })), null)
    assert.equal((await rpc(person, mark)).status, 404)
  }
  assert.equal((await rpc(carer, mark, f.circleB)).status, 404)
  for (const table of [
    "care_schedules",
    "care_declarations",
    "care_condition_occasions",
    "care_schedule_closures",
    "care_follow_operations",
  ])
    assert((await owner.client.from(table).select("*")).error)
  assert(
    (
      await owner.client.rpc("care_generate", {
        c: schedules[0].config,
        lo: today,
        hi: today,
      })
    ).error,
  )
  const cross = await b.ctx.request.get(follow(f.circleB))
  assert.equal(cross.status(), 404)
  const injected = await a.ctx.request.post(follow(f.circleA), {
    data: { ...mark, actor: carer.id },
  })
  assert.equal(injected.status(), 400)
  const origin = await a.ctx.request.post(follow(f.circleA), {
    data: mark,
    headers: { origin: "https://foreign.invalid" },
  })
  assert.equal(origin.status(), 400)
  ok(await svc.from("hospitals").update({ active: false }).eq("id", f.hospitalA))
  assert.equal((await rpc(owner, mark)).status, 404)
  ok(await svc.from("hospitals").update({ active: true }).eq("id", f.hospitalA))
  ok(await svc.auth.admin.updateUserById(carer.id, { ban_duration: "1h" }))
  assert.equal((await rpc(carer, mark)).status, 404)
  ok(await svc.auth.admin.updateUserById(carer.id, { ban_duration: "none" }))
  pass(
    "Staff/stranger/circle isolation, strict origin/body, direct tables/helper denied, hospital inactive and banned account",
  )
  // Delay a real occurrence response across patient navigation.
  let releaseLate, observedLate
  const lateSeen = new Promise((resolve) => {
    observedLate = resolve
  })
  const lateGate = new Promise((resolve) => {
    releaseLate = resolve
  })
  let delayed = false
  const lateMatcher = (url) =>
    url.pathname.endsWith("/follow-up") && url.searchParams.has("schedule")
  await a.ctx.route(lateMatcher, async (route) => {
    if (delayed) {
      await route.continue()
      return
    }
    delayed = true
    const response = await route.fetch()
    observedLate()
    await lateGate
    try {
      await route.fulfill({ response })
    } catch {
      /* Navigation may already have cancelled it. */
    }
  })
  await page.getByRole("button", { name: "← Día anterior", exact: true }).click()
  await lateSeen
  await page.goto(`${base}/cuidado/${f.circleB}/habitos`)
  releaseLate()
  await openFollow(page)
  assert.equal(await page.locator(".care-follow-occasion").count(), 0)
  await a.ctx.unroute(lateMatcher)
  await habits(page, f.circleA)
  pass("Delayed real occasion response cannot populate another patient context")
  // Browser context lifecycle: drafts stay in memory only, account/patient navigation drops them.
  await page.reload()
  await openFollow(page)
  await page
    .getByRole("button", {
      name: "Organizar una indicación revisada",
      exact: true,
    })
    .waitFor()
  await page
    .getByRole("button", {
      name: "Organizar una indicación revisada",
      exact: true,
    })
    .click()
  await page.getByLabel("Indicación revisada").selectOption(ci.instructionId)
  await page.getByLabel("Inicio del seguimiento", { exact: true }).fill(shiftDay(today, 2))
  await habits(page, f.circleB)
  assert.equal(await page.getByLabel("Inicio del seguimiento", { exact: true }).count(), 0)
  await page.goBack()
  await openFollow(page)
  assert.equal(await page.getByLabel("Inicio del seguimiento", { exact: true }).count(), 0)
  const cache = await page.evaluate(() => Object.values(localStorage).join(" "))
  assert(!cache.includes("Medicación ficticia CU03"))
  await habits(b.page, f.circleA)
  const revoke = ok(
    await svc.rpc("care_admin_command", {
      p_actor: admin.id,
      p_command: {
        kind: "revoke_membership",
        operationId: randomUUID(),
        membershipId: mCarer.membershipId,
      },
    }),
  )
  assert.equal(revoke.status, 200)
  assert.equal((await rpc(carer, mark)).status, 404)
  await b.page.reload()
  await b.page.waitForURL((u) => u.pathname === "/cuidado")
  assert.equal(await b.page.locator(".care-follow").count(), 0)
  pass(
    "Patient switch/back discards drafts; no health cache; same JWT revoked and browser context removed",
  )
  // Controlled browser clock, no overnight wait; DB time stays real for technical authorship.
  await page.clock.install({ time: new Date() })
  await page.clock.setSystemTime(new Date(shiftDay(today, 1) + "T03:05:00Z"))
  await page.getByRole("button", { name: "Hoy", exact: true }).click()
  await page.waitForFunction(
    (expected) => document.querySelector(".care-follow input[type=date]")?.value === expected,
    shiftDay(today, 1),
  )
  await page.clock.setSystemTime(new Date())
  pass(
    "Browser zone Asia/Tokyo differs from schedule; controlled next-day clock updates Hoy without overnight wait",
  )
  await logout(page)
  await page.waitForURL((u) => u.pathname.startsWith("/login"))
  assert.equal(await page.locator(".care-follow").count(), 0)
  const demo = {
    ...ic,
    instructionId: randomUUID(),
    operationId: randomUUID(),
    content: {
      ...content,
      medication: { ...content.medication, name: "Seguimiento de demostración CU03" },
    },
  }
  assert.equal(
    ok(await owner.client.rpc("care_instruction_command", { p_circle: f.circleA, p_command: demo }))
      .status,
    200,
  )
  const demoPlan = {
    ...blank(),
    instructionId: demo.instructionId,
    config: { ...schedules[0].config, start: today },
  }
  assert.equal((await rpc(owner, demoPlan)).status, 200)
  f.demoSchedule = demoPlan.scheduleId
  fs.writeFileSync("/tmp/cu03-fixtures.json", JSON.stringify(f, null, 2), { mode: 0o600 })
  pass("Logout discards context; active demonstration remains in local fixture")
  console.log("CU-03 local browser suite complete")
} finally {
  await browser.close()
}
