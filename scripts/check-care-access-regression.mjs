// Extended CU-01 boundary checks and medical regression, using the most recent fictitious fixtures.
// Interfaz del rework: restablecimiento con requisitos en vivo (L6), Nueva consulta con confirmación (L3) e historial (L2).
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json", "utf8")),
  f = JSON.parse(fs.readFileSync("/tmp/cu01-fixtures.json", "utf8"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
assert(Object.values(f.accounts).every((a) => a.email.endsWith("@example.invalid")))
const base = process.env.CARE_BASE || "http://127.0.0.1:3125"
assert(["127.0.0.1", "localhost"].includes(new URL(base).hostname))
const svc = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } }),
  ok = (r) => {
    assert.ifError(r.error)
    return r.data
  },
  report = []
const out = process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-01/implementation"
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
async function ctx() {
  const c = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    serviceWorkers: "block",
  })
  await c.route("**/*", (r) =>
    ["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname)
      ? r.continue()
      : r.abort(),
  )
  return c
}
async function login(p, a) {
  await p.goto(base + "/login", { waitUntil: "networkidle" })
  await p.getByLabel("Email", { exact: true }).fill(a.email)
  await p.getByLabel("Contraseña", { exact: true }).fill(a.password)
  await p.getByRole("button", { name: "Ingresar", exact: true }).click()
  await p.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 })
}
const pass = (name) => {
  report.push(name)
  console.log("PASS", name)
}
try {
  const ac = await ctx(),
    ap = await ac.newPage()
  await login(ap, f.accounts.admin)
  const cmd = async (data) => {
    const r = await ac.request.post(base + "/api/admin/care/commands", { data })
    return { status: r.status(), ...(await r.json()) }
  }
  // Ambiguous administrative response is recovered by the SAME form operation, without another raw token.
  await ap.goto(base + "/admin/cuidado")
  await ap.getByLabel("Hospital activo").selectOption(f.hospitalA)
  await ap.getByLabel("Nombre o documento de la ficha").fill("Alex")
  await ap.getByRole("button", { name: "Buscar fichas" }).click()
  await ap.locator(`[data-patient-id="${f.patientA}"]`).click()
  const email = `cu01-lost-${randomUUID()}@example.invalid`
  await ap.getByLabel("Correo de quien recibe", { exact: true }).fill(email)
  await ap.getByLabel("Nombre de quien recibe").fill("Respuesta Prueba")
  await ap.getByLabel("Relación de cuidado").fill("Familia")
  await ap.getByRole("group", { name: "Quién autorizó" }).getByRole("radio", { name: /^Representante/ }).check()
  await ap.getByLabel("Referencia administrativa").fill("Referencia ficticia revisada")
  let dropped = false
  await ap.route("**/api/admin/care/commands", async (route) => {
    if (!dropped) {
      dropped = true
      await route.fetch()
      await route.abort()
    } else await route.continue()
  })
  await ap.getByRole("button", { name: "Crear invitación", exact: true }).click()
  await ap.getByRole("button", { name: "Comprobar resultado del mismo pedido" }).click()
  await ap.getByText("Operación comprobada", { exact: false }).waitFor()
  assert.equal(await ap.getByRole("textbox", { name: "Enlace creado", exact: true }).count(), 0)
  const lost = ok(await svc.from("care_invitations").select("id").eq("email", email))
  assert.equal(lost.length, 1)
  const invArticle = ap.locator("li").filter({ hasText: email })
  await invArticle.getByRole("button", { name: /^Revocar invitación/ }).click()
  await ap.getByRole("alertdialog").getByRole("button", { name: "Revocar invitación", exact: true }).click()
  await ap.getByRole("alertdialog").waitFor({ state: "hidden" })
  assert.equal(
    ok(await svc.from("care_invitations").select("status").eq("id", lost[0].id).single()).status,
    "revoked",
  )
  pass(
    "SIMULATED lost HTTP response after REAL commit: UI reconciles same operation, no duplicate/raw token, explicit administrative revoke",
  )
  const doctor = f.accounts.doctor
  const reset = await cmd({ kind: "create_reset", operationId: randomUUID(), userId: doctor.id })
  assert.equal(reset.status, 200)
  const rc = await ctx(),
    rp = await rc.newPage()
  await rp.goto(base + reset.link)
  await rp.getByText("Cambia la contraseña de toda tu cuenta", { exact: false }).waitFor()
  // HAL-03: a password Auth cannot hash (>72 bytes) must be refused before claiming the link.
  const tooLong = "Aa9-".repeat(25)
  await rp.locator("input[type=password]").evaluateAll((es) => es.forEach((e) => e.removeAttribute("maxlength")))
  await rp.getByLabel("Nueva contraseña").fill(tooLong)
  await rp.getByLabel("Confirmá la contraseña").fill(tooLong)
  // El requisito se ve antes de enviar y el envío queda bloqueado: el enlace no se reclama.
  await rp.getByRole("list", { name: "Requisitos de la contraseña" }).getByText("De 12 a 72 caracteres: pendiente", { exact: false }).waitFor()
  await rp.getByText("Los acentos, la ñ y los emojis ocupan más espacio.", { exact: true }).waitFor()
  assert(await rp.getByRole("button", { name: "Guardar contraseña" }).isDisabled())
  assert.equal(
    ok(await svc.from("care_password_resets").select("status").eq("id", reset.id).single()).status,
    "pending",
    "Over-long password keeps the recovery link usable",
  )
  const password = randomBytes(18).toString("hex")
  await rp.getByLabel("Nueva contraseña").fill(password)
  await rp.getByLabel("Confirmá la contraseña").fill(password)
  await rp.getByRole("button", { name: "Guardar contraseña" }).click()
  await rp.getByText("Contraseña guardada.", { exact: false }).waitFor()
  const normal = createClient(s.API_URL, s.ANON_KEY, { auth: { persistSession: false } })
  assert(
    (await normal.auth.signInWithPassword({ email: doctor.email, password: doctor.password }))
      .error,
  )
  ok(await normal.auth.signInWithPassword({ email: doctor.email, password }))
  doctor.password = password
  fs.writeFileSync("/tmp/cu01-fixtures.json", JSON.stringify(f, null, 2), { mode: 0o600 })
  assert(
    ok(await normal.from("staff_profiles").select("role").eq("user_id", doctor.id).single())
      .role === "doctor",
  )
  assert(ok(await normal.rpc("care_session_read")).patients.length > 0)
  pass(
    "REAL password recovery for dual care/doctor account changes global credential while preserving staff and care membership",
  )
  for (const state of ["expired", "revoked", "processing"]) {
    const r = await cmd({ kind: "create_reset", operationId: randomUUID(), userId: doctor.id })
    assert.equal(r.status, 200)
    if (state === "expired")
      ok(
        await svc
          .from("care_password_resets")
          .update({ expires_at: "2020-01-01T00:00:00Z" })
          .eq("id", r.id),
      )
    if (state === "revoked")
      assert.equal(
        (await cmd({ kind: "revoke_reset", operationId: randomUUID(), resetId: r.id })).status,
        200,
      )
    if (state === "processing")
      assert(
        ok(
          await svc.rpc("care_claim_reset", {
            p_hash: load("lib/admin/tokens.ts").hashInviteToken(r.link.split("/").at(-1)),
          }),
        ),
      )
    await rp.goto(base + r.link)
    await rp.getByRole("heading", { name: "Enlace no disponible", exact: true }).waitFor()
    if (state === "processing") {
      assert.equal(
        (await cmd({ kind: "create_reset", operationId: randomUUID(), userId: doctor.id })).status,
        409,
      )
      assert.equal(
        (await cmd({ kind: "revoke_reset", operationId: randomUUID(), resetId: r.id })).status,
        200,
      )
      assert.equal(ok(await svc.rpc("care_finish_reset", { p_id: r.id, p_outcome: "used" })), false)
    }
  }
  await rc.close()
  pass(
    "Expired, revoked and processing reset pages are unavailable; late Auth completion cannot restore revoked reset",
  )
  // Ordinary browser workflow: new consultation -> manual edit -> finalize -> history -> actual PDF.
  const dc = await ctx(),
    dp = await dc.newPage()
  await login(dp, doctor)
  await dp.goto(base + "/consultations")
  await dp.getByRole("banner").getByRole("button", { name: "Nueva consulta" }).click()
  const picker = dp.getByRole("dialog", { name: "Nueva consulta" })
  await picker.getByLabel("Buscar por nombre, apellido o documento").fill("CU01-NORTE")
  await picker.getByRole("button", { name: /Alex Prueba/ }).first().click()
  await picker.getByRole("button", { name: /^Iniciar consulta con Alex/ }).click()
  await dp.waitForURL(/\/consultations\/[0-9a-f-]{36}$/)
  const consultationId = new URL(dp.url()).pathname.split("/").at(-1)
  await dp.getByRole("button", { name: "Escribir consulta", exact: true }).click()
  await dp
    .getByLabel("Resumen clínico", { exact: true })
    .fill("Consulta manual ficticia para regresión CU-01. Sin servicios de IA.")
  const finish = dp.getByRole("button", { name: "Finalizar consulta", exact: true })
  await finish.waitFor()
  await finish.click()
  await dp.getByText("Guardada en el historial", { exact: true }).waitFor()
  await dp.screenshot({ path: out + "/medical-confirmed-1440.png", fullPage: true })
  await dp.goto(`${base}/patients/${f.patientA}`)
  await dp.getByRole("heading", { name: /^Historial/ }).first().waitFor()
  await dp.locator(`[aria-controls="historia-${consultationId}-detalle"]`).click()
  await dp.locator(`#historia-${consultationId}-detalle`).getByRole("link", { name: "Abrir consulta" }).click()
  await dp.getByRole("heading", { name: "Consulta confirmada", level: 1 }).waitFor()
  await dp.getByRole("button", { name: "Descargar PDF" }).first().waitFor()
  const pdf = await dc.request.get(`${base}/api/consultations/${consultationId}/final-report`)
  assert.equal(pdf.status(), 200)
  assert((await pdf.body()).subarray(0, 4).toString() === "%PDF")
  const cc = await ctx(),
    cp = await cc.newPage()
  await login(cp, f.accounts.care)
  assert.equal(
    (await cc.request.get(`${base}/api/consultations/${consultationId}/final-report`)).status(),
    403,
  )
  const sec = await ctx(),
    sp = await sec.newPage()
  await login(sp, f.accounts.secretary)
  assert.equal(
    (await sec.request.get(`${base}/api/consultations/${consultationId}/final-report`)).status(),
    403,
  )
  pass(
    "REAL navigated medical regression: new manual consultation, save/finalize, patient history, PDF bytes; care-only and secretary still denied PDF",
  )
  // Ban takes effect across care reads; fixture restored afterward.
  await svc.auth.admin.updateUserById(f.accounts.care.id, { ban_duration: "1h" })
  try {
    const response = await cc.request.get(base + "/api/care/session")
    if (response.status() === 200) assert.equal((await response.json()).patients.length, 0)
    else assert([401, 403].includes(response.status()))
  } finally {
    ok(await svc.auth.admin.updateUserById(f.accounts.care.id, { ban_duration: "none" }))
  }
  pass("Auth account ban denies care access globally; restored only for fictitious fixture")
  fs.writeFileSync(out + "/regression-results.json", JSON.stringify({ report }, null, 2) + "\n")
} finally {
  await browser.close()
}
