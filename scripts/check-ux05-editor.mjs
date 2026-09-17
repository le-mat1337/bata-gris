// Riesgos de edición administrativa en navegador real; solo fixtures locales.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { createClient } from "@supabase/supabase-js"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.UX05_BASE_URL || "http://127.0.0.1:3106"
assert.equal(new URL(base).hostname, "127.0.0.1")
const output = process.env.UX05_OUTPUT || "docs/ux/evidence/ux-05"
fs.mkdirSync(output, { recursive: true })
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const email = `ux05-editor-${randomUUID()}@example.test`,
  password = randomBytes(24).toString("base64url")
const made = await admin.auth.admin.createUser({ email, password, email_confirm: true })
assert(!made.error)
assert(
  !(
    await admin.from("doctors").insert({
      id: made.data.user.id,
      email,
      name: "Profesional ficticio editor",
      license_number: "UX05-FICTICIA",
    })
  ).error,
)
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const results = []
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: "es-AR" })
  page.setDefaultTimeout(15000)
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await page.waitForURL(base + "/")
  await page.goto(base + "/patients/new")
  await page.getByLabel("Nombre", { exact: true }).fill("Ficha ficticia independiente")
  await page.locator("summary").filter({ hasText: "Contacto" }).click()
  await page.getByLabel("Mail", { exact: true }).fill("invalido")
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click()
  assert.equal(await page.getByLabel("Mail", { exact: true }).getAttribute("aria-invalid"), "true")
  assert(await page.getByLabel("Mail", { exact: true }).evaluate((el) => el === document.activeElement))
  await page.getByLabel("Mail", { exact: true }).fill("ficticio@example.test")
  await page.getByRole("link", { name: "Volver a pacientes" }).click()
  await page.getByRole("button", { name: "Seguir trabajando" }).click()
  assert.equal(await page.getByLabel("Nombre", { exact: true }).inputValue(), "Ficha ficticia independiente")
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click()
  await page.waitForURL(/\/patients\/[a-f0-9-]+$/)
  const id = page.url().split("/").pop(),
    current = (await (await page.request.get(base + `/api/patients/${id}`)).json()).patient
  assert.equal((await (await page.request.get(base + "/api/consultations")).json()).consultations.length, 0)
  results.push(
    "Alta independiente guarda ficha sin crear consulta; email inválido asociado al campo con foco; protección de salida conserva datos",
  )
  await page.getByRole("button", { name: "Editar ficha", exact: true }).click()
  await page.locator("summary").filter({ hasText: "Contacto" }).click()
  await page.getByLabel("Teléfono", { exact: true }).fill("EDICION LOCAL FICTICIA")
  assert.equal(
    (
      await page.request.patch(base + `/api/patients/${id}`, {
        data: { version: current.admin_version, data: { phone: "OTRA PESTANA FICTICIA" } },
      })
    ).status(),
    200,
  )
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click()
  await page.getByRole("alert").filter({ hasText: "otra pestaña" }).waitFor()
  assert.equal(await page.getByLabel("Teléfono", { exact: true }).inputValue(), "EDICION LOCAL FICTICIA")
  page.once("dialog", (d) => d.dismiss())
  await page.getByRole("button", { name: "Revisar versión guardada" }).click()
  assert.equal(await page.getByLabel("Teléfono", { exact: true }).inputValue(), "EDICION LOCAL FICTICIA")
  page.once("dialog", (d) => d.accept())
  await page.getByRole("button", { name: "Revisar versión guardada" }).click()
  await page.waitForFunction(
    () => document.getElementById("patient-phone")?.value === "OTRA PESTANA FICTICIA",
  )
  await page.getByLabel("Mail", { exact: true }).fill("")
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click()
  await page.getByText("Ficha guardada.", { exact: true }).waitFor()
  const final = (await (await page.request.get(base + `/api/patients/${id}`)).json()).patient
  assert.equal(final.email, null)
  assert.equal(final.phone, "OTRA PESTANA FICTICIA")
  assert.equal(final.full_name, current.full_name)
  results.push(
    "Conflicto de edición preserva texto local; descartar requiere confirmación; recargar versión y borrar campo explícito conserva los demás",
  )
  await page.goto(base + "/patients/new")
  await page.getByLabel("Nombre", { exact: true }).fill("Alta incierta ficticia")
  await page.route("**/api/patients", (r) => r.fulfill({ status: 503, json: { error: "Error simulado" } }))
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click()
  await page.getByText(/El alta pudo completarse/).waitFor()
  assert(await page.getByRole("button", { name: "Guardar ficha", exact: true }).isDisabled())
  assert.equal(await page.getByLabel("Nombre", { exact: true }).inputValue(), "Alta incierta ficticia")
  results.push("503 de alta inyectado conserva campos y bloquea reenvío incierto; remite a revisar fichas")
} finally {
  await browser.close()
}
fs.writeFileSync(output + "/editor.json", JSON.stringify(results, null, 2) + "\n")
console.log(`${results.length} grupos de edición correctos`)
