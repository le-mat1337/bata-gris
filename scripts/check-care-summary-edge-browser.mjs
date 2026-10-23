// Complements the main suite using its fictitious local fixtures. No remote services.
// Interfaz del rework (L8): corregir y retirar desde el detalle de la observación en el Diario.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const config = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json"))
assert.equal(config.API_URL, "http://127.0.0.1:55321")
const base = "http://127.0.0.1:3125",
  f = JSON.parse(fs.readFileSync("/tmp/cu04-fixtures.json"))
const { emptyNews } = load("lib/care/news.ts")
const results = []
const out = process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-04/edges"
fs.mkdirSync(out, { recursive: true })
const pass = (name) => {
  results.push(name)
  console.log("PASS", name)
  fs.writeFileSync(
    out + "/results.json",
    JSON.stringify(
      {
        results,
        services: "Real local Auth/Postgres/Next/PDF",
        injected: [
          "Delayed delivery of a genuine GET response after navigation",
        ],
      },
      null,
      2,
    ) + "\n",
  )
}
const ok = (r) => {
  assert.ifError(r.error)
  return r.data
}
const svc = createClient(config.API_URL, config.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
async function client(key) {
  const c = createClient(config.API_URL, config.ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  ok(await c.auth.signInWithPassword(f.accounts[key]))
  return c
}
const owner = await client("owner"),
  doctor = await client("doctor")
const rpc = async (c, name, args) => ok(await c.rpc(name, args))
const cmd = async (command) => {
  const r = await rpc(owner, "care_summary_command", {
    p_circle: f.circleA,
    p_command: command,
  })
  assert.equal(r.status, 200, JSON.stringify(r))
  return r
}
const admin = async (action, id) => {
  const r = await rpc(svc, "care_summary_admin_command", {
    p_actor: f.accounts.admin.id,
    p_patient: f.patientA,
    p_command: {
      action,
      id,
      doctorId: f.accounts.doctor.id,
      operationId: randomUUID(),
      expectedVersion: action === "authorize" ? 0 : 1,
    },
  })
  assert.equal(r.status, 200, JSON.stringify(r))
  return r
}
const news = (text) => ({
  action: "create",
  operationId: randomUUID(),
  newsId: randomUUID(),
  expectedVersion: 0,
  reason: null,
  content: { ...emptyNews(), text },
})
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
async function context(key) {
  const c = await browser.newContext({
    viewport: { width: 390, height: 900 },
    serviceWorkers: "block",
  })
  await c.route("**/*", (r) =>
    ["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname)
      ? r.continue()
      : r.abort(),
  )
  const p = await c.newPage()
  await p.goto(base + "/login?care=1&modo=ingresar", { waitUntil: "networkidle" })
  await p.getByLabel("Tu email", { exact: true }).fill(f.accounts[key].email)
  await p
    .getByLabel("Contraseña", { exact: true })
    .fill(f.accounts[key].password)
  await p.getByRole("button", { name: "Ingresar", exact: true }).click()
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
  return { c, p }
}
try {
  const { c, p } = await context("owner")
  const text = "Novedad para corregir y retirar desde interfaz " + randomUUID()
  const n = news(text)
  assert.equal(
    (
      await rpc(owner, "care_news_command", {
        p_circle: f.circleA,
        p_command: n,
      })
    ).status,
    200,
  )
  const diario = (circle) => base + "/cuidado/" + circle + "/diario"
  const status = (t) => p.getByRole("status").filter({ hasText: t }).first().waitFor()
  await p.goto(diario(f.circleA) + "?ver=" + n.newsId)
  await p.getByText(text, { exact: true }).first().waitFor()
  await p.getByRole("button", { name: "Corregir", exact: true }).click()
  await p.getByLabel("¿Qué observaste?", { exact: true }).fill(text + " corregida")
  await p.getByLabel("Motivo de la corrección", { exact: true }).fill("Corrección de prueba navegada")
  await p.getByRole("button", { name: "Revisar", exact: true }).click()
  await p.getByText("Motivo: Corrección de prueba navegada.", { exact: false }).waitFor()
  await p.getByRole("button", { name: "Confirmar y guardar", exact: true }).click()
  await status("Observación corregida")
  const history = p.getByRole("region", { name: "Historia" })
  await history.getByText("Versión 2 ·", { exact: false }).waitFor()
  await p.getByRole("button", { name: "Retirar", exact: true }).click()
  assert(
    await p
      .getByLabel("Motivo del retiro", { exact: true })
      .evaluate((el) => el === document.activeElement),
    "Withdrawal focuses its reason",
  )
  assert(await p.getByRole("button", { name: "Confirmar retiro", exact: true }).isDisabled(), "Sin motivo no se retira")
  await p.getByLabel("Motivo del retiro", { exact: true }).fill("Retiro de prueba navegada")
  await p.getByRole("button", { name: "Confirmar retiro", exact: true }).click()
  await status("Observación retirada")
  const revisions = await rpc(owner, "care_news_read", { p_circle: f.circleA, p_id: n.newsId })
  assert.equal(revisions.history.length, 3)
  assert(revisions.history.some((r) => r.withdrawn && r.reason === "Retiro de prueba navegada"))
  await p.goto(diario(f.circleA))
  await p.getByRole("button", { name: "Nueva observación", exact: true }).first().waitFor()
  assert.equal(await p.getByText(text + " corregida", { exact: true }).count(), 0, "La retirada deja de verse en el Diario")
  await p.screenshot({ path: out + "/news-history-390.png", fullPage: true })
  pass(
    "Correction with review, withdrawal that requires and focuses its reason, three immutable revisions; withdrawn item leaves the Diario",
  )
  // Genuine response, intentionally delivered after switching to the other authorized patient.
  let ready, release
  const waiting = new Promise((r) => (ready = r)),
    gate = new Promise((r) => (release = r))
  const target = base + "/api/care/circles/" + f.circleA + "/news*"
  await p.route(target, async (route) => {
    const response = await route.fetch()
    ready()
    await gate
    await route.fulfill({ response }).catch(() => {})
  })
  await p.reload({ waitUntil: "domcontentloaded" })
  await waiting
  await p
    .getByRole("navigation", { name: "Personas" })
    .getByRole("link", { name: /Hospital CU04 Sur/ })
    .click()
  await p.waitForURL("**/cuidado/" + f.circleB + "/diario")
  release()
  await p
    .getByText(/^Todavía no hay observaciones\./)
    .waitFor()
  assert.equal(await p.getByText(text, { exact: true }).count(), 0)
  await p.unroute(target)
  pass(
    "Late genuine diary response cannot populate a different patient after navigation",
  )
  // Two real transactions, both sharing the circle lock.
  const publication = randomUUID(),
    publish = {
      action: "publish",
      id: publication,
      operationId: randomUUID(),
      summaryId: f.summaryId,
      authorizationId: f.authorizationId,
      replacesId: null,
      reviewed: true,
    }
  const [published] = await Promise.all([
    rpc(owner, "care_summary_command", {
      p_circle: f.circleA,
      p_command: publish,
    }),
    admin("revoke", f.authorizationId),
  ])
  assert([200, 404].includes(published.status))
  assert.equal(
    await rpc(doctor, "care_summary_medical_read", {
      p_patient: f.patientA,
      p_publication: publication,
    }),
    null,
  )
  const aid = randomUUID()
  await admin("authorize", aid)
  f.authorizationId = aid
  assert.equal(
    await rpc(doctor, "care_summary_medical_read", {
      p_patient: f.patientA,
      p_publication: publication,
    }),
    null,
  )
  pass(
    "Concurrent publication/revocation never leaves readable content; a new authorization does not resurrect it",
  )
  // Enough real content to keep PDF rendering underway during an actual authorization revocation.
  for (let j = 0; j < 40; j++)
    assert.equal(
      (
        await rpc(owner, "care_news_command", {
          p_circle: f.circleA,
          p_command: news(
            ("Ficción para prueba de exportación " + j + ". ").repeat(80),
          ),
        })
      ).status,
      200,
    )
  const preview = randomUUID(),
    saved = randomUUID()
  await cmd({
    action: "preview",
    operationId: randomUUID(),
    id: preview,
    period: {
      preset: "seven",
      from: null,
      to: null,
      zone: "UTC",
      olderQuestions: true,
    },
  })
  const doc = await rpc(owner, "care_summary_read", {
    p_circle: f.circleA,
    p_id: preview,
    p_preview: true,
  })
  await cmd({
    action: "save",
    operationId: randomUUID(),
    id: saved,
    previewId: preview,
    selected: doc.document.news.map((n) => n.id),
    previousId: null,
    reviewed: true,
  })
  const pdfPub = randomUUID()
  await cmd({
    action: "publish",
    operationId: randomUUID(),
    id: pdfPub,
    summaryId: saved,
    authorizationId: aid,
    replacesId: null,
    reviewed: true,
  })
  const { c: dc } = await context("doctor")
  assert.equal(
    (
      await dc.request.get(
        base +
          "/api/patients/" +
          f.patientA +
          "/care-summaries?publication=" +
          pdfPub,
      )
    ).status(),
    200,
  )
  let finished = false
  const download = dc.request
    .get(
      base +
        "/api/patients/" +
        f.patientA +
        "/care-summaries?publication=" +
        pdfPub +
        "&format=pdf",
      { timeout: 120000 },
    )
    .then((r) => {
      finished = true
      return r
    })
  await new Promise((r) => setTimeout(r, 300))
  assert(!finished, "PDF request remains in flight at revocation")
  await admin("revoke", aid)
  const response = await download
  assert.equal(response.status(), 404)
  assert.match(response.headers()["cache-control"], /no-store/)
  assert(!response.headers()["content-type"].includes("pdf"))
  pass(
    "Revocation while a real large PDF request is in flight prevents delivery; same session receives 404/no-store",
  )
  // Restore a deliberate small publication for local review, under a fresh authorization.
  const finalAid = randomUUID()
  await admin("authorize", finalAid)
  const finalPub = randomUUID()
  await cmd({
    action: "publish",
    operationId: randomUUID(),
    id: finalPub,
    summaryId: f.summaryId,
    authorizationId: finalAid,
    replacesId: null,
    reviewed: true,
  })
  f.authorizationId = finalAid
  f.publicationId = finalPub
  f.largeSummaryId = saved
  fs.writeFileSync("/tmp/cu04-fixtures.json", JSON.stringify(f, null, 2), {
    mode: 0o600,
  })
  const unauth = await browser.newContext()
  for (const path of [
    "/api/care/circles/" + f.circleA + "/news",
    "/api/care/circles/" + f.circleA + "/summaries",
    "/api/patients/" + f.patientA + "/care-summaries",
  ]) {
    const r = await unauth.request.get(base + path)
    assert([401, 404].includes(r.status()))
    assert.match(r.headers()["cache-control"], /no-store/)
  }
  const huge = await c.request.post(
    base + "/api/care/circles/" + f.circleA + "/news",
    {
      data: "x".repeat(70000),
      headers: { "Content-Type": "application/json" },
    },
  )
  assert.equal(huge.status(), 413)
  pass(
    "Anonymous endpoints deny privately, oversized payload is rejected, and only an explicit fresh publication becomes readable",
  )
} finally {
  await browser.close()
}
