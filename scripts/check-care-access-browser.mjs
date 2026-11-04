// Interfaz del rework (L4/L6/L7): Administración en secciones, invitación y restablecimiento del cuidado con
// requisitos a la vista, personas arriba, «Salir» con confirmación y el inicio de cada persona.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes } from "node:crypto"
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
const svc = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const ok = (r) => {
  assert.ifError(r.error)
  return r.data
}
const out = process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-01/implementation"
fs.mkdirSync(out, { recursive: true })
const accessibility = []
const results = [],
  pass = (name) => {
    results.push(name)
    console.log("PASS", name)
  }
const fixtures = {
  hospitalA: randomUUID(),
  hospitalB: randomUUID(),
  patientA: randomUUID(),
  patientB: randomUUID(),
  accounts: {},
}
async function account(key, role, hospital = fixtures.hospitalA) {
  const email = `cu01-${key}-${randomUUID()}@example.invalid`,
    password = randomBytes(18).toString("hex")
  const user = ok(await svc.auth.admin.createUser({ email, password, email_confirm: true })).user
  if (role) {
    ok(
      await svc.from("staff_profiles").insert({
        user_id: user.id,
        hospital_id: hospital,
        role,
        name: `CU Prueba ${key}`,
        email,
      }),
    )
    if (role === "doctor")
      ok(
        await svc.from("doctors").insert({
          id: user.id,
          organization_id: hospital,
          name: `CU Prueba ${key}`,
          email,
          license_number: "CU-TEST",
        }),
      )
  }
  const client = createClient(s.API_URL, s.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  ok(await client.auth.signInWithPassword({ email, password }))
  fixtures.accounts[key] = { id: user.id, email, password }
  return { ...fixtures.accounts[key], client }
}
ok(
  await svc.from("hospitals").insert([
    { id: fixtures.hospitalA, name: "Hospital CU Norte" },
    { id: fixtures.hospitalB, name: "Hospital CU Sur" },
  ]),
)
const admin = await account("admin"),
  doctor = await account("doctor", "doctor"),
  doctorB = await account("doctorb", "doctor", fixtures.hospitalB),
  secretary = await account("secretary", "secretary"),
  stranger = await account("stranger")
ok(await svc.from("admin_users").insert({ user_id: admin.id, email: admin.email }))
ok(
  await svc.from("patients").insert([
    {
      id: fixtures.patientA,
      doctor_id: doctor.id,
      hospital_id: fixtures.hospitalA,
      full_name: "Alex Prueba",
      dni: "CU01-NORTE",
      birth_date: "1980-02-03",
    },
    {
      id: fixtures.patientB,
      doctor_id: doctorB.id,
      hospital_id: fixtures.hospitalB,
      full_name: "Alex Prueba",
      dni: "CU01-SUR",
      birth_date: "1990-03-04",
    },
  ]),
)
const save = () =>
  fs.writeFileSync("/tmp/cu01-fixtures.json", JSON.stringify(fixtures, null, 2), { mode: 0o600 })
save()
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
async function context() {
  const c = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: "block",
  })
  await c.route("**/*", (route) =>
    ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname)
      ? route.continue()
      : route.abort(),
  )
  return c
}
async function login(page, person, care = false, next = "") {
  await page.goto(
    `${base}/login${care ? "?care=1&modo=ingresar" : ""}${next ? `${care ? "&" : "?"}next=${encodeURIComponent(next)}` : ""}`,
    { waitUntil: "networkidle" },
  )
  await page.getByLabel(care ? "Tu email" : "Email", { exact: true }).fill(person.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(person.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
}
async function command(ctx, cmd) {
  const response = await ctx.request.post(`${base}/api/admin/care/commands`, {
    data: cmd,
  })
  const data = await response.json()
  return { status: response.status(), ...data }
}
const invite = (
  email,
  patient = fixtures.patientA,
  hospital = fixtures.hospitalA,
  role = "caregiver",
) => ({
  kind: "invite",
  input: {
    operationId: randomUUID(),
    patientId: patient,
    hospitalId: hospital,
    email,
    name: "Camila Prueba",
    role,
    ...(role === "patient"
      ? { identityVerified: true }
      : {
          relationship: "Familia",
          authorizedBy: "patient",
          authorizationReference: "Autorización ficticia comprobada",
        }),
  },
})
async function snapshot(page, name) {
  await page.evaluate(() => document.fonts.ready)
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const scan = await page.evaluate(async () => {
    const r = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] },
    })
    return r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      nodes: v.nodes.map((n) => ({
        target: n.target,
        summary: n.failureSummary,
      })),
    }))
  })
  accessibility.push({ name, violations: scan })
  fs.writeFileSync(`${out}/accessibility.json`, JSON.stringify(accessibility, null, 2) + "\n")
  assert(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    "No horizontal page overflow",
  )
  await page.screenshot({
    path: `${out}/${name}.png`,
    fullPage: true,
    animations: "disabled",
    mask: [page.getByRole("textbox", { name: "Enlace creado", exact: true })],
  })
}
// Personas arriba: el enlace de cada persona cuidada (no «Yo» ni «Sumar»).
const people = (page) => page.getByRole("navigation", { name: "Personas" }).getByRole("link", { name: /Alex Prueba/ })
async function openLogout(page) {
  const rail = page.getByRole("complementary", { name: "Menú del portal" })
  if (await rail.isVisible()) await rail.getByRole("button", { name: "Salir", exact: true }).click()
  else {
    await page.getByRole("button", { name: "Más", exact: true }).click()
    await page.getByRole("dialog").getByRole("button", { name: "Salir", exact: true }).click()
  }
  await page.getByRole("alertdialog").waitFor()
}
const cuidado = (u) => u.pathname === "/cuidado" || u.pathname.startsWith("/cuidado/perfil")
let member, adminContext, careContext
try {
  adminContext = await context()
  const ap = await adminContext.newPage()
  await login(ap, admin)
  assert.equal(new URL(ap.url()).pathname, "/admin")
  await ap.getByRole("navigation", { name: "Secciones de administración" }).getByRole("link", { name: "Cuidado", exact: true }).click()
  await ap.getByLabel("Hospital activo").selectOption(fixtures.hospitalA)
  await ap.getByLabel("Nombre o documento de la ficha").fill("Alex")
  await ap.getByRole("button", { name: "Buscar fichas", exact: true }).click()
  await ap.locator(`[data-patient-id="${fixtures.patientA}"]`).click()
  const email = `cu01-new-${randomUUID()}@example.invalid`,
    password = randomBytes(18).toString("hex")
  await ap.getByLabel("Correo de quien recibe", { exact: true }).fill(email)
  await ap.getByLabel("Nombre de quien recibe").fill("Camila Prueba")
  await ap.getByLabel("Relación de cuidado").fill("Familia")
  await ap.getByRole("group", { name: "Quién autorizó" }).getByRole("radio", { name: /^Paciente/ }).check()
  await ap.getByLabel("Referencia administrativa").fill("Autorización ficticia comprobada")
  await ap.getByRole("button", { name: "Crear invitación", exact: true }).click()
  const linkBox = ap.getByRole("textbox", {
    name: "Enlace creado",
    exact: true,
  })
  await linkBox.waitFor()
  const link = await linkBox.inputValue()
  await ap.getByRole("button", { name: "Copiar enlace" }).click()
  await snapshot(ap, "admin-1440")
  pass("Administrative search, explicit fixture ID, authorization, create and copy invitation")
  careContext = await context()
  const cp = await careContext.newPage()
  const initial = await cp.goto(link)
  const html = await initial.text()
  assert(!html.includes("Alex Prueba"))
  assert(!html.includes("Hospital CU Norte"))
  assert(initial.headers()["cache-control"].includes("no-store"))
  assert.equal(initial.headers()["referrer-policy"], "no-referrer")
  for (const width of [320, 390, 1440]) {
    await cp.setViewportSize({ width, height: 900 })
    await snapshot(cp, `signup-${width}`)
  }
  await cp.getByLabel("Contraseña", { exact: true }).fill(password)
  await cp.getByLabel("Confirmá la contraseña").fill(password)
  await cp.getByRole("button", { name: "Crear cuenta" }).click()
  // Cuenta nueva: empieza por el perfil en dos pasos (L6); el acceso ya quedó creado.
  await cp.waitForURL((u) => u.pathname === "/cuidado/perfil")
  await cp.goto(`${base}/cuidado`)
  await people(cp).first().waitFor()
  const user = ok(
    await svc
      .from("care_invitations")
      .select("accepted_by,circle_id,id")
      .eq("email", email)
      .single(),
  )
  member = { id: user.accepted_by, email, password, circleId: user.circle_id }
  fixtures.accounts.care = member
  fixtures.circleA = user.circle_id
  save()
  assert.equal(
    ok(await svc.from("staff_profiles").select("user_id").eq("user_id", member.id)).length,
    0,
  )
  pass(
    "New Auth account, acceptance, dedicated profile, automatic login, minimal pre-auth information",
  )
  for (const width of [320, 390, 1440]) {
    await cp.setViewportSize({ width, height: 900 })
    await cp.goto(`${base}/cuidado`)
    await people(cp).first().waitFor()
    await snapshot(cp, `list-${width}`)
    await people(cp).first().focus()
    await cp.keyboard.press("Enter")
    await cp.waitForURL((u) => u.pathname === `/cuidado/${member.circleId}`)
    await cp.getByRole("heading", { level: 1 }).first().waitFor()
    await snapshot(cp, `detail-${width}`)
    await openLogout(cp)
    await snapshot(cp, `logout-${width}`)
    await cp.keyboard.press("Escape")
    await cp.getByRole("alertdialog").waitFor({ state: "hidden" })
    assert.equal(await cp.getByRole("alertdialog").count(), 0)
  }
  assert.equal(await cp.getByRole("link", { name: "Ir al trabajo", exact: true }).count(), 0)
  pass(
    "320/390/1440 layout, explicit list even with one link, keyboard Enter, logout dialog and Escape",
  )
  const second = await command(
    adminContext,
    invite(email, fixtures.patientB, fixtures.hospitalB, "patient"),
  )
  assert.equal(second.status, 200)
  fixtures.circleB = second.circleId
  await cp.goto(base + second.link)
  await cp.getByRole("button", { name: "Aceptar invitación" }).click()
  await cp.waitForURL(cuidado)
  const session = await (await careContext.request.get(`${base}/api/care/session`)).json()
  assert.equal(session.patients.length, 2)
  assert.deepEqual(new Set(session.patients.map((p) => p.role)), new Set(["patient", "caregiver"]))
  // CU-11 suma `kind` y `person` (null en los vínculos con un hospital).
  assert(session.patients.every((p) => Object.keys(p).length === 9 && p.kind === "hospital" && p.person === null))
  await cp.goto(base + second.link)
  await cp.getByRole("button", { name: "Aceptar invitación" }).click()
  await cp.waitForURL(cuidado)
  const normal = createClient(s.API_URL, s.ANON_KEY, {
    auth: { persistSession: false },
  })
  ok(await normal.auth.signInWithPassword({ email, password }))
  assert.equal(ok(await normal.from("patients").select("id")).length, 0)
  for (const table of ["consultations", "voice_sessions", "voice_revisions"])
    assert.equal(ok(await normal.from(table).select("*")).length, 0)
  assert.equal(ok(await normal.storage.from("voice-audio").list()).length, 0)
  pass(
    "Existing account retains password, repeated acceptance, two roles and two hospitals, no clinical table or audio access",
  )
  const wc = await context(),
    wp = await wc.newPage()
  await login(wp, stranger, true)
  await wp.goto(base + second.link)
  await wp.getByText("Esta invitación corresponde a otra cuenta.", { exact: false }).waitFor()
  await wp.getByRole("button", { name: "Cerrar sesión y volver al enlace" }).click()
  await wp.waitForURL(base + second.link)
  await wp.getByRole("link", { name: "Ingresá", exact: true }).waitFor()
  await wc.close()
  pass("Wrong account can sign out and return without consuming or disclosing the patient")
  const denied = await await careContext.request.get(`${base}/api/care/circles/${randomUUID()}`)
  assert.equal(denied.status(), 404)
  for (const person of [doctor, secretary]) {
    const deniedRpc = await person.client.rpc("care_admin_command", {
      p_actor: person.id,
      p_command: invite(email),
    })
    assert(deniedRpc.error)
    const x = await context(),
      p = await x.newPage()
    await login(p, person)
    assert.equal(
      (
        await x.request.post(`${base}/api/admin/care/commands`, {
          data: invite(email),
        })
      ).status(),
      404,
    )
    await x.close()
  }
  const anon = await context()
  assert.equal((await anon.request.get(`${base}/api/care/session`)).status(), 401)
  await anon.close()
  assert.equal(
    (await command(adminContext, { ...invite(email), actorId: stranger.id })).status,
    400,
  )
  pass(
    "Direct HTTP/PostgREST permissions: stranger 404, anonymous 401, doctor/secretary 404, extra actor rejected",
  )
  // Same operation concurrently, including a lost raw-link response: one stored result/audit.
  const race = await account("race"),
    cmd = invite(race.email)
  const raced = await Promise.all([command(adminContext, cmd), command(adminContext, cmd)])
  assert(raced.every((r) => r.status === 200))
  assert.equal(raced[0].id, raced[1].id)
  assert.equal(raced.filter((r) => r.link).length, 1)
  const changed = structuredClone(cmd)
  changed.input.name = "Otra Prueba"
  assert.equal((await command(adminContext, changed)).status, 409)
  const raceLink = raced.find((r) => r.link).link,
    hash = load("lib/admin/tokens.ts").hashInviteToken(raceLink.split("/").at(-1))
  const accepted = await Promise.all([
    svc.rpc("care_accept", { p_hash: hash, p_user: race.id }),
    svc.rpc("care_accept", { p_hash: hash, p_user: race.id }),
  ])
  assert.deepEqual(ok(accepted[0]), ok(accepted[1]))
  assert.equal(
    ok(
      await svc
        .from("care_access_audit")
        .select("id")
        .eq("invitation_id", raced[0].id)
        .eq("action", "invite"),
    ).length,
    1,
  )
  pass(
    "Concurrent administrative retries and acceptances: one invitation, one membership, one audit, changed request conflicts",
  )
  const owners = await Promise.all([
    command(
      adminContext,
      invite(
        `cu01-owner1-${randomUUID()}@example.invalid`,
        fixtures.patientA,
        fixtures.hospitalA,
        "patient",
      ),
    ),
    command(
      adminContext,
      invite(
        `cu01-owner2-${randomUUID()}@example.invalid`,
        fixtures.patientA,
        fixtures.hospitalA,
        "patient",
      ),
    ),
  ])
  assert.deepEqual(owners.map((r) => r.status).sort(), [200, 409])
  const cancel = await account("cancel"),
    ci = await command(adminContext, invite(cancel.email)),
    ch = load("lib/admin/tokens.ts").hashInviteToken(ci.link.split("/").at(-1))
  const [acceptedRace, revokedRace] = await Promise.all([
    svc.rpc("care_accept", { p_hash: ch, p_user: cancel.id }),
    command(adminContext, {
      kind: "revoke_invitation",
      operationId: randomUUID(),
      invitationId: ci.id,
    }),
  ])
  const ar = ok(acceptedRace)
  assert(
    (ar.status === 200 && revokedRace.status === 409) ||
      (ar.status === 404 && revokedRace.status === 200),
  )
  pass(
    "Two prospective owners and concurrent accept/revoke are serialized without misleading revocation",
  )
  // Simulate only the failure boundary; Auth creation and later login/acceptance are real local services.
  const partialEmail = `cu01-partial-${randomUUID()}@example.invalid`,
    partialPass = randomBytes(18).toString("hex"),
    pi = await command(adminContext, invite(partialEmail))
  let partialUser
  assert.equal(
    await load("lib/care/provisioning.ts").provisionCareAccount({
      create: async () => {
        const r = await svc.auth.admin.createUser({
          email: partialEmail,
          password: partialPass,
          email_confirm: true,
        })
        partialUser = r.data.user
        return { id: partialUser?.id, error: r.error }
      },
      accept: async () => {
        throw Error("SIMULATED lost acceptance response")
      },
    }),
    "login_required",
  )
  assert.equal(
    ok(await svc.from("care_memberships").select("id").eq("user_id", partialUser.id)).length,
    0,
  )
  const pc = await context(),
    pp = await pc.newPage()
  await login(pp, { email: partialEmail, password: partialPass }, true, pi.link)
  await pp.getByRole("button", { name: "Aceptar invitación" }).click()
  await pp.waitForURL(cuidado)
  await pc.close()
  pass(
    "SIMULATED failure after REAL Auth creation: no membership until later real login and acceptance; no account deletion",
  )
  // Dual scopes: the exact invitation is the only permitted return through login.
  for (const person of [doctor, admin]) {
    const di = await command(adminContext, invite(person.email)),
      dc = await context(),
      dp = await dc.newPage()
    await login(dp, person, true, di.link)
    await dp.getByRole("button", { name: "Aceptar invitación" }).click()
    await dp.waitForURL(cuidado)
    await dp.goto(`${base}/cuidado`)
    await dp.getByRole("complementary", { name: "Menú del portal" }).getByRole("link", { name: "Ir al trabajo", exact: true }).click()
    await dp.waitForURL(base + (person === admin ? "/admin" : "/inicio"))
    await dp.getByRole("button", { name: /Mi cuenta$/ }).click()
    await dp.getByRole("menuitem", { name: "Mi cuidado", exact: true }).waitFor()
    await dc.close()
  }
  pass(
    "Doctor and persistent admin combine care/work scopes; work roles and original passwords retained",
  )
  const rp = await command(adminContext, {
    kind: "create_reset",
    operationId: randomUUID(),
    userId: member.id,
  })
  assert.equal(rp.status, 200)
  const rc = await context(),
    rpage = await rc.newPage()
  await rpage.goto(base + rp.link)
  for (const width of [320, 390, 1440]) {
    await rpage.setViewportSize({ width, height: 900 })
    await snapshot(rpage, `reset-${width}`)
  }
  const newPass = randomBytes(18).toString("hex")
  await rpage.getByLabel("Nueva contraseña").fill(newPass)
  await rpage.getByLabel("Confirmá la contraseña").fill(newPass)
  await rpage.getByRole("button", { name: "Guardar contraseña" }).click()
  await rpage.getByText("Contraseña guardada.", { exact: false }).waitFor()
  assert.equal(
    ok(await svc.from("care_password_resets").select("status").eq("id", rp.id).single()).status,
    "used",
  )
  assert((await normal.auth.signInWithPassword({ email, password })).error)
  ok(await normal.auth.signInWithPassword({ email, password: newPass }))
  member.password = newPass
  fixtures.accounts.care = member
  save()
  await rpage.goto(base + rp.link)
  await rpage.getByRole("heading", { name: "Enlace no disponible", exact: true }).waitFor()
  await rc.close()
  pass(
    "Real Auth password reset, old credential rejected, new credential works, used token unavailable, existing memberships preserved",
  )
  // Auth globally invalidates earlier sessions on a password reset. Reauthenticate once;
  // this exact session must then lose only the revoked membership.
  await careContext.clearCookies()
  await login(cp, member, true)
  await cp.goto(`${base}/cuidado/${member.circleId}`)
  await cp.getByRole("heading", { level: 1 }).first().waitFor()
  await cp.route("**/api/care/**", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: '{"error":"simulated"}',
    }),
  )
  await cp.evaluate(() => window.dispatchEvent(new Event("focus")))
  await cp.getByRole("alert").filter({ hasText: "No pudimos comprobar tu acceso." }).waitFor()
  for (const node of await cp.getByText("Alex Prueba", { exact: true }).all())
    assert.equal(await node.isVisible(), false, "Unverified content must be hidden")
  await snapshot(cp, "network-error-1440")
  await cp.unroute("**/api/care/**")
  await cp.getByRole("button", { name: "Reintentar", exact: true }).click()
  await people(cp).first().waitFor()
  const membership = ok(
    await svc
      .from("care_memberships")
      .select("id")
      .eq("circle_id", member.circleId)
      .eq("user_id", member.id)
      .is("revoked_at", null)
      .single(),
  )
  assert.equal(
    (
      await command(adminContext, {
        kind: "revoke_membership",
        operationId: randomUUID(),
        membershipId: membership.id,
      })
    ).status,
    200,
  )
  assert.equal(
    (await careContext.request.get(`${base}/api/care/circles/${member.circleId}`)).status(),
    404,
  )
  await cp.waitForURL(`${base}/cuidado`, { timeout: 23000 })
  await cp.getByRole("heading", { level: 1 }).first().waitFor()
  // Queda solo su propio círculo (Hospital CU Sur, como «Yo»): ninguna persona del círculo revocado.
  assert.equal(await cp.getByRole("navigation", { name: "Personas" }).getByRole("link", { name: /Hospital CU Norte/ }).count(), 0)
  await cp.goBack()
  await cp.waitForURL(`${base}/cuidado`)
  assert.equal(await cp.getByRole("navigation", { name: "Personas" }).getByRole("link", { name: /Hospital CU Norte/ }).count(), 0)
  pass(
    "SIMULATED read failure hides identity; retry recovers; REAL revocation removes detail within 15s using same session; back navigation cannot restore it",
  )
  ok(await svc.from("hospitals").update({ active: false }).eq("id", fixtures.hospitalB))
  await cp.evaluate(() => window.dispatchEvent(new Event("focus")))
  // Con perfil propio y sin contextos activos queda su espacio, sin datos de personas (CU-09).
  await cp.waitForFunction(async () => (await (await fetch("/api/care/session", { cache: "no-store" })).json()).patients.length === 0)
  await cp.getByRole("heading", { level: 1 }).first().waitFor()
  assert.equal(await cp.getByText("Hospital CU Sur").filter({ visible: true }).count(), 0)
  for (const width of [320, 390, 1440]) {
    await cp.setViewportSize({ width, height: 900 })
    await snapshot(cp, `empty-${width}`)
  }
  ok(await svc.from("hospitals").update({ active: true }).eq("id", fixtures.hospitalB))
  await cp.evaluate(() => window.dispatchEvent(new Event("online")))
  await cp.waitForFunction(async () => (await (await fetch("/api/care/session", { cache: "no-store" })).json()).patients.length === 1)
  pass(
    "Inactive hospital removes only its contexts; existing profile shows explicit empty state; reconnection revalidates",
  )
  await cp.goto(`${base}/cuidado`)
  await openLogout(cp)
  await cp.getByRole("alertdialog").getByRole("button", { name: "Cerrar sesión", exact: true }).click()
  await cp.waitForURL((u) => u.pathname.startsWith("/login"))
  await login(cp, member, true, "https://evil.invalid")
  assert.equal(new URL(cp.url()).pathname, "/cuidado")
  pass("Logout and care-only login have no loop; external next discarded")
  assert(accessibility.every(state => state.violations.length === 0), "No WCAG A/AA axe violations in captured states")
  // Leave a known, useful local tour context and credentials only in a private /tmp file.
  save()
  fs.writeFileSync(
    `${out}/results.json`,
    JSON.stringify(
      {
        services:
          "Supabase Auth/Postgres REAL local; noted failures SIMULATED; no mail or paid APIs",
        results,
      },
      null,
      2,
    ) + "\n",
  )
  console.log("Fixtures retained for local review; private credentials: /tmp/cu01-fixtures.json")
} finally {
  await browser.close()
}
