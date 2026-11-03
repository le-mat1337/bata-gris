// Piloto (ADR-034). Fase A: invitar desde /admin con «Nuevo centro…» y sin matrícula, compartir el enlace
// (WhatsApp y mail con el texto armado), aceptar con una contraseña de 8, completar la matrícula en el
// primer ingreso y «Reenviar» una pendiente. Fase B (con MAIL_OUTBOX_DIR igual al del servidor): el mail
// de invitación llega con el mismo enlace y «¿Olvidaste tu contraseña?» manda un enlace que sirve; con un
// mail sin cuenta la respuesta es la misma y no sale nada. Fase C: invitar al portal de cuidado sin ficha. Requiere el host de producción local
// (127.0.0.1:3121, scripts/visual-test-server.mjs) y el Supabase local. Crea y elimina sus cuentas `piloto-*`.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID, randomBytes } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
import { localTestSettings } from "./lib/local-test-settings.mjs"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs")

const settings = localTestSettings()
assert.equal(settings.API_URL, "http://127.0.0.1:55321", "Solo Supabase local")
const base = "http://127.0.0.1:3121"
const out = (process.argv.find((a) => a.startsWith("--out=")) ?? "--out=docs/ux/evidence/piloto-acceso/fase-a").slice(6)
fs.mkdirSync(out, { recursive: true })
const db = createClient(settings.API_URL, settings.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const tag = randomUUID().slice(0, 8)
const center = `Consultorio Piloto ${tag}`
const adminEmail = `piloto-admin-${tag}@example.test`, adminPassword = randomBytes(16).toString("hex")
const doctorEmail = `piloto-medica-${tag}@example.test`
const otherEmail = `piloto-otra-${tag}@example.test`
const audits = [], passed = []
let browser
// Bandeja de pruebas compartida con el servidor (lib/mail/send.ts): los mails quedan como JSON.
const outbox = process.env.MAIL_OUTBOX_DIR
const mailsTo = (address) =>
  outbox && fs.existsSync(outbox)
    ? fs.readdirSync(outbox).sort().map((f) => JSON.parse(fs.readFileSync(`${outbox}/${f}`, "utf8"))).filter((m) => m.to === address)
    : []
const linkIn = (mail) => mail.text.match(/https?:\/\/\S+/)[0]

async function axe(page, label) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
  const r = await page.evaluate(async () => {
    const res = await window.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] })
    return res.violations.map((v) => ({ id: v.id, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }))
  })
  audits.push({ page: label, width: page.viewportSize().width, violations: r })
  assert.deepEqual(r, [], `axe en ${label}`)
}
// Espera a que terminen las animaciones (el panel lateral entra deslizándose) antes de capturar.
const shot = async (page, name) => {
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))))
  await page.screenshot({ path: `${out}/${name}-${page.viewportSize().width}.png` })
}
const ok = (text) => {
  passed.push(text)
  console.log(`OK: ${text}`)
}
async function signIn(page, email, password) {
  await page.goto(base + "/login", { waitUntil: "networkidle" })
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Ingresar" }).click()
}

try {
  const created = await db.auth.admin.createUser({ email: adminEmail, password: adminPassword, email_confirm: true })
  assert.ifError(created.error)
  assert.ifError((await db.from("admin_users").insert({ user_id: created.data.user.id, email: adminEmail })).error)
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] })

  let invite
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
    const page = await context.newPage()
    await signIn(page, adminEmail, adminPassword)
    await page.waitForURL(/\/admin$/)
    await page.getByRole("button", { name: "Invitar personal" }).click()
    const sheet = page.getByRole("dialog")
    if (width === 1440) {
      await sheet.getByLabel("Hospital o consultorio").selectOption("new")
      await sheet.getByLabel("Nombre del centro nuevo").fill(center)
    } else {
      // La invitación siguiente ya propone el centro de la anterior.
      const { data } = await db.from("hospitals").select("id").eq("name", center).single()
      assert.equal(await sheet.getByLabel("Hospital o consultorio").inputValue(), data.id, "Centro preseleccionado")
    }
    await sheet.getByLabel("Nombre y apellido").fill("Dra. Lucía Piloto")
    await sheet.getByLabel("Email").fill(width === 1440 ? doctorEmail : otherEmail)
    await sheet.getByText("Si no la sabés, la completa el médico al entrar.").waitFor()
    await shot(page, "invitar")
    await axe(page, "invitar")
    await sheet.getByRole("button", { name: "Crear invitación" }).click()
    const invited = width === 1440 ? doctorEmail : otherEmail
    await sheet.getByText(outbox ? `Le mandamos la invitación por mail a ${invited}.` : "Listo. Mandale el enlace ahora").waitFor()
    const link = await sheet.getByLabel("Enlace de invitación").inputValue()
    if (outbox) {
      const [sent] = mailsTo(invited)
      assert.equal(sent?.subject, "Tu invitación a BataGris")
      assert.equal(linkIn(sent), link, "El mail lleva el mismo enlace que se muestra")
    }
    assert.match(link, /^http:\/\/127\.0\.0\.1:3121\/invite\/[A-Za-z0-9_-]{43}$/)
    const wa = decodeURIComponent((await sheet.getByRole("link", { name: "WhatsApp" }).getAttribute("href")).replace("https://wa.me/?text=", ""))
    assert(wa.startsWith("Hola Lucía, te invito a probar BataGris.") && wa.includes(link) && /Vence el \d{1,2} de \w+\./.test(wa), "Mensaje de WhatsApp")
    const mail = await sheet.getByRole("link", { name: "Mail" }).getAttribute("href")
    assert(mail.startsWith(`mailto:${width === 1440 ? doctorEmail : otherEmail}?subject=Tu%20invitaci%C3%B3n%20a%20BataGris&body=`), "Mail con destinatario y asunto")
    await shot(page, "compartir")
    await axe(page, "compartir")
    if (width === 1440) invite = link
    await context.close()
  }
  const { data: centers } = await db.from("hospitals").select("id").eq("name", center)
  assert.equal(centers.length, 1, "Un solo centro nuevo")
  const { data: second } = await db.from("doctor_invitations").select("hospital_id, license_number").eq("email", otherEmail).single()
  assert.deepEqual(second, { hospital_id: centers[0].id, license_number: null })
  ok("Invitar con «Nuevo centro…» y sin matrícula: crea el centro y deja el enlace listo para WhatsApp o mail")
  ok("La invitación siguiente propone el mismo centro")

  {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
    const page = await context.newPage()
    await page.goto(invite, { waitUntil: "networkidle" })
    await page.getByRole("heading", { name: "Activá tu cuenta" }).waitFor()
    await page.getByText("Es una versión de prueba: lo que cargues se guarda en BataGris.").waitFor()
    await page.getByLabel("Contraseña nueva", { exact: true }).fill("ocho1234")
    await page.getByRole("list", { name: "Requisitos de la contraseña" }).getByText("Entre 8 y 72 caracteres (cumplido)").waitFor()
    await page.getByLabel("Repetí la contraseña", { exact: true }).fill("ocho1234")
    await shot(page, "activar")
    await axe(page, "activar")
    await page.getByRole("button", { name: "Activar cuenta" }).click()
    await page.waitForURL(/\/login/)
    const { data: staff } = await db.from("staff_profiles").select("user_id").eq("email", doctorEmail).single()
    await signIn(page, doctorEmail, "ocho1234")
    await page.waitForURL(/\/profile/)
    await page.getByLabel("Matrícula").fill("MP 4242")
    await shot(page, "primer-ingreso")
    await page.getByRole("button", { name: /Guardar|Continuar/ }).click()
    await page.waitForURL((u) => u.pathname === "/inicio")
    const { data: doctor } = await db.from("doctors").select("license_number").eq("id", staff.user_id).single()
    assert.equal(doctor.license_number, "MP 4242")
    await context.close()
  }
  ok("Aceptar con contraseña de 8, primer ingreso pide la matrícula y después entra a Inicio")

  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
    const page = await context.newPage()
    await signIn(page, adminEmail, adminPassword)
    await page.waitForURL(/\/admin$/)
    const { data: before } = await db.from("doctor_invitations").select("id").eq("email", otherEmail).eq("status", "pending").single()
    await page.getByRole("button", { name: "Reenviar la invitación de Dra. Lucía Piloto" }).click()
    const sheet = page.getByRole("dialog")
    await sheet.getByText("El enlace anterior deja de servir.").waitFor()
    await sheet.getByRole("button", { name: "Crear enlace nuevo" }).click()
    await sheet.getByLabel("Enlace de invitación").waitFor()
    await shot(page, "reenviar")
    await axe(page, "reenviar")
    const { data: rows } = await db.from("doctor_invitations").select("id, status").eq("email", otherEmail)
    assert.equal(rows.find((r) => r.id === before.id).status, "revoked")
    assert.equal(rows.filter((r) => r.status === "pending").length, 1)
    await context.close()
  }
  ok("«Reenviar» revoca el enlace anterior y muestra uno nuevo para compartir")

  if (outbox) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
    const page = await context.newPage()
    await page.goto(base + "/login", { waitUntil: "networkidle" })
    await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click()
    await page.waitForURL(/\/login\/recuperar$/)
    await page.getByLabel("Email").fill(doctorEmail)
    await page.getByRole("button", { name: "Mandarme el enlace" }).click()
    await page.getByText("Si ese mail tiene una cuenta, te mandamos un enlace").waitFor()
    await shot(page, "recuperar")
    await axe(page, "recuperar")
    const reset = mailsTo(doctorEmail).find((m) => m.subject === "Elegí una contraseña nueva para BataGris")
    assert(reset, "Llega el mail de recuperación")
    assert.match(linkIn(reset), /^http:\/\/127\.0\.0\.1:3121\/reset-password\/[A-Za-z0-9_-]{43}$/)
    await page.goto(linkIn(reset), { waitUntil: "networkidle" })
    await page.getByLabel("Contraseña nueva", { exact: true }).fill("nueva-88")
    await page.getByLabel("Repetí la contraseña", { exact: true }).fill("nueva-88")
    await page.getByRole("button", { name: "Guardar contraseña" }).click()
    await page.waitForURL(/\/login/)
    await signIn(page, doctorEmail, "nueva-88")
    await page.waitForURL((u) => u.pathname === "/inicio")
    // Portal de cuidado y un mail sin cuenta: la misma respuesta, y no sale ningún mail.
    const nobody = `piloto-nadie-${tag}@example.test`
    await context.clearCookies()
    await page.goto(base + "/login?care=1&modo=ingresar", { waitUntil: "networkidle" })
    await page.getByRole("link", { name: "¿Olvidaste tu contraseña?" }).click()
    await page.waitForURL(/\/login\/recuperar\?care=1$/)
    await page.getByLabel("Tu email").fill(nobody)
    await page.getByRole("button", { name: "Mandarme el enlace" }).click()
    await page.getByText("Si ese mail tiene una cuenta, te mandamos un enlace").waitFor()
    await shot(page, "recuperar-cuidado")
    await axe(page, "recuperar-cuidado")
    assert.equal(mailsTo(nobody).length, 0)
    await context.close()
    ok("Mail de invitación con el mismo enlace; «¿Olvidaste tu contraseña?» manda un enlace que sirve y no delata mails sin cuenta")
  }

  // Fase D (con GOOGLE_AUTH_ENABLED=1 en el servidor y en el script): el botón en los dos ingresos, el pedido
  // a Supabase con la vuelta a /auth/callback y PKCE, y los retornos de error. El ida y vuelta con Google
  // necesita credenciales reales y se prueba en producción.
  if (process.env.GOOGLE_AUTH_ENABLED === "1") {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
      const page = await context.newPage()
      for (const [path, name, care] of [["/login", "login-google", false], ["/login?care=1&modo=ingresar", "login-google-cuidado", true]]) {
        await page.goto(base + path, { waitUntil: "networkidle" })
        const button = page.getByRole("button", { name: "Continuar con Google" })
        await button.waitFor()
        await shot(page, name)
        await axe(page, name)
        // Seguir la redirección hasta Supabase: el pedido lleva la vuelta y el desafío PKCE.
        const authorize = page.waitForRequest((r) => r.url().startsWith(`${settings.API_URL}/auth/v1/authorize`))
        await button.click()
        const url = new URL((await authorize).url())
        assert.equal(url.searchParams.get("provider"), "google")
        assert.equal(url.searchParams.get("code_challenge_method")?.toLowerCase(), "s256")
        const redirect = new URL(url.searchParams.get("redirect_to"))
        assert.equal(redirect.origin + redirect.pathname, `${base}/auth/callback`)
        assert.equal(redirect.searchParams.get("care"), care ? "1" : null)
      }
      await context.close()
    }
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
    const page = await context.newPage()
    await page.goto(`${base}/auth/callback?error=access_denied&error_code=signup_disabled&error_description=Signups+not+allowed+for+this+instance`)
    await page.waitForURL(/\/login\?error=/)
    await page.getByText("Esa cuenta de Google no tiene invitación.").waitFor()
    await shot(page, "google-sin-invitacion")
    await page.goto(`${base}/auth/callback?care=1&error=access_denied&error_code=signup_disabled`)
    await page.waitForURL(/\/login\?care=1&modo=ingresar&error=/)
    await page.getByText("Esa cuenta de Google no tiene invitación.").waitFor()
    await page.goto(`${base}/auth/callback?code=codigo-que-no-existe`)
    await page.getByText("No pudimos ingresar con Google.").waitFor()
    assert.equal((await context.cookies()).filter((c) => c.name.includes("auth-token")).length, 0, "Sin sesión tras un código inválido")
    await context.close()
    ok("Google: botón en los dos ingresos, pedido con PKCE y vuelta a /auth/callback, y un mail sin invitación vuelve al ingreso con la explicación")
  }

  // Fase C: invitación al portal de cuidado sin ficha; la cuenta nace sin personas y puede cargar a quien cuida.
  {
    const carer = `piloto-cuida-${tag}@example.test`
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
    const page = await context.newPage()
    await signIn(page, adminEmail, adminPassword)
    await page.waitForURL(/\/admin$/)
    await page.goto(base + "/admin/cuidado", { waitUntil: "networkidle" })
    const card = page.locator("section", { has: page.getByRole("heading", { name: "Invitar al portal de cuidado" }) })
    await card.getByLabel("Nombre y apellido").fill("Ana Cuidadora Piloto")
    await card.getByLabel("Email").fill(carer)
    await card.getByRole("button", { name: "Crear invitación" }).click()
    await card.getByText(outbox ? `Le mandamos la invitación por mail a ${carer}.` : "Invitación creada. Mandale el enlace ahora").waitFor()
    const link = await card.getByLabel("Enlace de invitación").inputValue()
    assert.match(link, /^http:\/\/127\.0\.0\.1:3121\/invite\/care\/[A-Za-z0-9_-]{43}$/)
    const wa = decodeURIComponent((await card.getByRole("link", { name: "WhatsApp" }).getAttribute("href")).replace("https://wa.me/?text=", ""))
    assert(wa.startsWith("Hola Ana, te invito a probar Bata Gris para organizar el cuidado de tu familia.") && wa.includes(link))
    if (outbox) {
      const [sent] = mailsTo(carer)
      assert.equal(sent?.subject, "Tu invitación a Bata Gris")
      assert.equal(linkIn(sent), link)
      assert(!/paciente|ficha/i.test(sent.text), "El mail no habla de una ficha")
    }
    await card.getByRole("list", { name: "Invitaciones al portal pendientes" }).getByText("Ana Cuidadora Piloto", { exact: true }).waitFor()
    await shot(page, "portal-invitar")
    await axe(page, "portal-invitar")
    await context.close()

    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "es-AR", timezoneId: "America/Argentina/Tucuman" })
    const cp = await phone.newPage()
    await cp.goto(link, { waitUntil: "networkidle" })
    await cp.getByRole("heading", { name: "Creá tu cuenta" }).waitFor()
    await cp.getByText("Es una versión de prueba: lo que cargues se guarda en BataGris.").waitFor()
    await cp.getByLabel("Contraseña", { exact: true }).fill("cuida-88")
    await cp.getByLabel("Confirmá la contraseña").fill("cuida-88")
    await shot(cp, "portal-crear")
    await axe(cp, "portal-crear")
    await cp.getByRole("button", { name: "Crear cuenta" }).click()
    await cp.waitForURL(/\/cuidado\/perfil\?nuevo=1$/)
    await cp.goto(base + "/cuidado", { waitUntil: "networkidle" })
    await cp.getByRole("heading", { name: "Todavía no cuidás a nadie en Bata Gris" }).waitFor()
    await cp.getByRole("link", { name: "Cargar a la persona que cuidás" }).waitFor()
    await shot(cp, "portal-inicio")
    await phone.close()
    const { data: invitation } = await db.from("care_account_invitations").select("status").eq("email", carer).single()
    assert.equal(invitation.status, "accepted")
    ok("Invitar al portal de cuidado sin ficha: mail y enlace, cuenta con contraseña de 8 y un inicio listo para cargar a quien cuida")
  }

  fs.writeFileSync(`${out}/resultado.json`, JSON.stringify({ passed, audits }, null, 2) + "\n")
  console.log(`Piloto (fases A y C${outbox ? ", B" : ""}${process.env.GOOGLE_AUTH_ENABLED === "1" ? ", D" : ""}): ${passed.length} comprobaciones correctas.`)
} finally {
  if (browser) await browser.close()
  // Todo lo que cuelga de las cuentas `piloto-*-<tag>` (personal, cuidado e invitaciones), el centro nuevo y Auth.
  execFileSync("psql", [settings.DB_URL, "-v", "ON_ERROR_STOP=1", "-qc", `begin; set local session_replication_role=replica;
create temp table gone on commit drop as select id from auth.users where email like 'piloto-%-${tag}@example.test';
create temp table invs on commit drop as select id from public.doctor_invitations where email like 'piloto-%-${tag}@example.test';
delete from public.admin_audit_logs where target_invitation_id in (select id from invs);
delete from public.doctor_invitations where id in (select id from invs);
delete from public.care_account_invitations where email like 'piloto-%-${tag}@example.test';
do $$ declare t record; begin
 for t in select table_name, column_name from information_schema.columns c join information_schema.tables using(table_schema,table_name)
  where c.table_schema='public' and table_type='BASE TABLE' and column_name in ('user_id','actor_id','doctor_id','created_by','target_user_id') loop
  execute format('delete from public.%I where %I in (select id from gone)', t.table_name, t.column_name); end loop;
end $$;
delete from public.doctors where id in (select id from gone);
delete from public.hospital_audit where hospital_id in (select id from public.hospitals where name='${center}');
delete from public.hospitals where name='${center}';
delete from auth.users where id in (select id from gone);
commit;`], { stdio: "pipe" })
}
