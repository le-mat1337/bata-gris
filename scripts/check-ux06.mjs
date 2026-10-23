// UX-06: navegador Chromium real y Supabase local; fallos de transporte simulados.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { createClient } from "@supabase/supabase-js"
// Playwright puede incluir cookies en errores de transporte: nunca imprimir el error crudo.
process.on("unhandledRejection", () => {
  console.error("Falló una operación asíncrona de prueba; detalle omitido para proteger sesión y contenido.")
  process.exitCode = 1
})
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
import { localTestSettings } from "./lib/local-test-settings.mjs"
const s = localTestSettings()
const base = process.env.UX06_BASE_URL || "http://127.0.0.1:3106"
assert.equal(new URL(base).hostname, "127.0.0.1")
const output = process.env.UX06_OUTPUT || "docs/ux/evidence/ux-06/integral"
fs.mkdirSync(output, { recursive: true })
const scenario = process.env.UX06_CASE || "integral"
assert(["editor", "alta", "integral", "servicios", "cuentas", "salida"].includes(scenario))
const results = [],
  visual = []
const check = (label) => {
  results.push(label)
  fs.writeFileSync(`${output}/resultados.json`, JSON.stringify(results, null, 2) + "\n")
  console.log("OK:", label)
}
// Service role solo prepara cuentas/fixtures; todas las operaciones bajo prueba usan sesión.
const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})
async function doctor(profile = true) {
  const email = `ux06-${randomUUID()}@example.test`,
    password = randomBytes(24).toString("base64url")
  const r = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  assert.ifError(r.error)
  if (profile)
    assert.ifError(
      (
        await admin.from("doctors").insert({
          id: r.data.user.id,
          email,
          name: "Profesional ficticio UX Seis",
          license_number: "UX06-FICTICIA",
        })
      ).error,
    )
  return { id: r.data.user.id, email, password }
}
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
})
async function login(d) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 900 },
    locale: "es-AR",
    reducedMotion: "reduce",
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(15000)
  await page.goto(base + "/login")
  await page.getByLabel("Email", { exact: true }).fill(d.email)
  await page.getByLabel("Contraseña", { exact: true }).fill(d.password)
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL((url) => url.pathname !== "/login")
  return { ctx, page }
}
async function matrix(page, name) {
  for (const width of [320, 360, 390, 768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    const dimensions = await page.evaluate(() => ({
      viewport: innerWidth,
      document: document.documentElement.scrollWidth,
    }))
    visual.push({ vista: name, width, ...dimensions })
    fs.writeFileSync(`${output}/visual.json`, JSON.stringify(visual, null, 2) + "\n")
    if ([390, 1440].includes(width))
      await page.screenshot({
        path: `${output}/${name}-${width}.png`,
        fullPage: true,
      })
    assert(
      dimensions.document <= dimensions.viewport + 1,
      `Overflow ${name} a ${width}: ${dimensions.document}`,
    )
  }
}
try {
  const a = await doctor(),
    b = await doctor()
  const { page, ctx } = await login(a),
    other = await login(b)
  const button = (name) => page.getByRole("button", { name, exact: true })
  const api = async (path, data, method = "POST", client = page.request) => {
    const r = await client.fetch(base + path, {
      method,
      ...(data === undefined ? {} : { data }),
    })
    return { status: r.status(), body: await r.json() }
  }
  if (["editor", "alta"].includes(scenario)) {
    if (scenario !== "alta") {
      const made = await api("/api/patients", {
        data: { firstName: "Ficha ficticia UX Seis" },
      })
      assert.equal(made.status, 200)
      const id = made.body.patientId
      await page.goto(base + `/patients/${id}`)
      await button("Editar ficha").click()
      await page.getByLabel("Nombre", { exact: true }).fill("Edición local conservada UX06")
      assert.equal(
        (await api(`/api/patients/${id}`, { data: { firstName: "Otra pestaña UX06" }, version: 1 }, "PATCH"))
          .status,
        200,
      )
      await button("Guardar ficha").click()
      await page.getByRole("alert").filter({ hasText: "otra pestaña" }).waitFor()
      await ctx.setOffline(true)
      page.once("dialog", (d) => d.accept())
      await button("Revisar versión guardada").click()
      await page.getByRole("alert").filter({ hasText: "No se pudo cargar la ficha" }).waitFor()
      assert.equal(
        await page.getByLabel("Nombre", { exact: true }).inputValue(),
        "Edición local conservada UX06",
      )
      await matrix(page, "conflicto-sin-conexion")
      await ctx.setOffline(false)
      page.once("dialog", (d) => d.accept())
      await button("Revisar versión guardada").click()
      await page.waitForFunction(
        () => document.getElementById("patient-first-name")?.value === "Otra pestaña UX06",
      )
      check(
        "Conflicto real y desconexión simulada al revisar versión: error visible, cambios conservados y recuperación explícita",
      )
      await page.getByLabel("Nombre", { exact: true }).fill("Edición guardada con respuesta perdida UX06")
      let patches = 0
      await page.route(`**/api/patients/${id}`, async (r) => {
        if (r.request().method() !== "PATCH") return r.continue()
        patches++
        assert.equal((await r.fetch()).status(), 200)
        await r.abort("failed")
      })
      await button("Guardar ficha").dblclick()
      await page.getByText(/La edición pudo completarse/).waitFor()
      assert(await button("Guardar ficha").isDisabled())
      assert.equal(patches, 1)
      page.once("dialog", (d) => d.dismiss())
      await button("Revisar versión guardada").click()
      assert.equal(
        await page.getByLabel("Nombre", { exact: true }).inputValue(),
        "Edición guardada con respuesta perdida UX06",
      )
      page.once("dialog", (d) => d.accept())
      await button("Revisar versión guardada").click()
      await page.waitForFunction(() => document.querySelector('[role="alert"]') === null)
      assert.equal(patches, 1)
      assert.equal((await api(`/api/patients/${id}`, undefined, "GET")).body.patient.admin_version, 3)
      await page.unroute(`**/api/patients/${id}`)
      check(
        "Edición persistida con respuesta perdida: doble clic único, reenvío bloqueado y reconciliación por lectura explícita",
      )
    }
    // Respuesta de alta guardada pero truncada: nunca ofrecer un segundo POST.
    await page.goto(base + "/patients/new")
    await page.getByLabel("Nombre", { exact: true }).fill("Alta incierta UX06")
    let writes = 0
    await page.route("**/api/patients", async (r) => {
      writes++
      assert.equal((await r.fetch()).status(), 200)
      await r.fulfill({
        status: 200,
        contentType: "application/json",
        body: "{",
      })
    })
    await button("Guardar ficha").click()
    await page.getByText(/El alta pudo completarse/).waitFor()
    assert(await button("Guardar ficha").isDisabled())
    assert.equal(writes, 1)
    assert.equal(await page.getByLabel("Nombre", { exact: true }).inputValue(), "Alta incierta UX06")
    await matrix(page, "alta-respuesta-incierta")
    check(
      "Alta persistida con respuesta JSON truncada bloquea repetición, conserva campos y remite a Pacientes",
    )
    await page.unroute("**/api/patients")
    page.once("dialog", (d) => d.accept())
    await page.goto(base + "/")
  }
  if (scenario === "integral") {
    await matrix(page, "inicio")
    const markers = [],
      urls = []
    page.on("console", (m) => markers.push(m.text()))
    page.on("request", (r) => urls.push(r.url()))
    const newPatient = await api("/api/patients", {
      data: {
        firstName: "Paciente ficticio " + "Nombre extenso ".repeat(5),
        lastName: "UX06",
        dni: "UX06-PRIVACIDAD",
      },
    })
    assert.equal(newPatient.status, 200)
    const patientId = newPatient.body.patientId
    const created = await api("/api/consultations", {
      patient: { kind: "existing", patientId },
    })
    const id = created.body.consultationId
    await page.goto(base + `/consultations/${id}`)
    await page.getByLabel("Confirmo que el paciente dio").check()
    await button("Escribir consulta").click()
    await page.getByLabel("Texto temporal de la consulta").fill("UX06-TEMPORAL-NO-PERSISTIR")
    await button("Usar este texto").click()
    const summary =
      "Resumen ficticio UX06. " + "Información no aportada requiere evaluación profesional. ".repeat(25)
    await page.getByLabel("Resumen clínico", { exact: true }).fill(summary)
    await matrix(page, "resumen-extenso")
    await button("Confirmar resumen clínico").click()
    await button("Generar análisis clínico orientativo").waitFor()
    assert.equal(
      (await api(`/api/consultations/${id}`, undefined, "GET")).body.consultation.status,
      "summarized",
    )
    assert.equal((await api("/api/clinical-analysis", { consultationId: id })).status, 503)
    check(
      "Consulta escrita con paciente existente: resumen extenso guardado; análisis sigue manual y sin proveedor devuelve 503 real",
    )
    // Fixture IA guardado directamente, no generación de proveedor.
    const absent = { estado: "no_informado" }
    const fixture = {
      structuredData: {
        ...Object.fromEntries(
          [
            "motivoConsulta",
            "sintomas",
            "alergias",
            "medicacionActual",
            "antecedentesPersonales",
            "antecedentesFamiliares",
            "antecedentesQuirurgicos",
            "habitosToxicos",
            "signosVitales",
          ].map((k) => [k, absent]),
        ),
        datosContextuales: {
          edadMencionada: null,
          generoMencionado: null,
          embarazoMencionado: "no_informado",
        },
      },
      analysis: {
        resumenClinico: summary,
        triage: {
          nivel: "bajo",
          scoreNumerico: 1,
          fundamento: "Caso ficticio.",
          redFlags: [],
          esOrientativo: true,
        },
        diagnosticosDiferenciales: [],
        pautasAlarma: [],
        preguntasFaltantes: ["Información faltante ficticia"],
        sugerenciasMedicas: [],
        limitaciones: ["Fixture sin evaluación clínica"],
        disclaimer: "Orientativo. Requiere validación médica.",
      },
      metadata: {
        promptVersion: "clinical-analysis.v2",
        modelUsed: "fixture-local-ux06",
      },
    }
    assert.ifError(
      (
        await admin
          .from("consultations")
          .update({
            status: "ai_generated",
            ai_output: fixture,
            structured_data: fixture.structuredData,
          })
          .eq("id", id)
      ).error,
    )
    await page.reload()
    await button("Aceptar").first().waitFor()
    await matrix(page, "revision")
    await button("Editar").first().click()
    await page.getByLabel("Versión editada por el médico").fill("Versión final ficticia UX06")
    for (let i = 1; i < 8; i++) await button("Aceptar").nth(i).click()
    await button("Rechazar").nth(8).click()
    await page.getByLabel("Motivo del rechazo (obligatorio)").fill("Motivo ficticio UX06")
    await button("Ver vista previa").click()
    await matrix(page, "previa")
    await button("Confirmar validación médica").click()
    await page.getByText("Validación guardada en el servidor", { exact: true }).waitFor()
    await button("Ver versión guardada").click()
    await button("Descargar informe PDF").waitFor()
    await matrix(page, "informe")
    const final = (await api(`/api/consultations/${id}`, undefined, "GET")).body.consultation
    assert.equal(final.status, "validated")
    assert.deepEqual(final.ai_output, fixture)
    const pdf = await page.request.get(base + `/api/consultations/${id}/final-report`)
    assert.equal(pdf.status(), 200)
    const pdfPath = `${output}/informe-ficticio.pdf`
    fs.writeFileSync(pdfPath, await pdf.body())
    const text = execFileSync("pdftotext", [pdfPath, "-"], {
      encoding: "utf8",
    })
    assert(text.includes("Versión final ficticia UX06"))
    assert(!text.includes("UX06-TEMPORAL-NO-PERSISTIR"))
    for (const target of [id, randomUUID()]) {
      assert.equal(
        (await api(`/api/consultations/${target}`, undefined, "GET", other.page.request)).status,
        404,
      )
      assert.equal(
        (await other.page.request.get(base + `/api/consultations/${target}/final-report`)).status(),
        404,
      )
      assert.equal(
        (
          await api(
            `/api/consultations/${target}/summary`,
            { clinicalSummary: summary },
            "PATCH",
            other.page.request,
          )
        ).status,
        404,
      )
    }
    check(
      "Recorrido resumen→fixture IA→nueve decisiones→previa→validación→PDF real; original intacto, sin texto temporal y aislamiento de lectura/escritura/PDF",
    )
    for (const status of ["draft", "summarized", "transcribed", "ai_generated", "validated"]) {
      const row = await api("/api/consultations", {
        patient: { kind: "anonymous" },
      })
      const legacyId = row.body.consultationId
      assert.ifError(
        (
          await admin
            .from("consultations")
            .update({
              status,
              structured_data: { motivoConsulta: "Formato anterior ficticio" },
              ...(status === "summarized" ? { clinical_summary: summary } : {}),
            })
            .eq("id", legacyId)
        ).error,
      )
      await page.goto(base + `/consultations/${legacyId}`)
      assert(!(await page.locator("body").innerText()).includes("Application error"))
      assert.equal(
        (await api(`/api/consultations/${legacyId}`, undefined, "GET")).body.consultation.status,
        status,
      )
      if (status === "transcribed") await matrix(page, "legacy")
    }
    await page.goto(base + "/patients")
    await page.locator("article").first().waitFor()
    await matrix(page, "pacientes")
    await page.goto(base + `/patients/${patientId}`)
    await page.getByRole("heading", { name: "Historial de este paciente" }).waitFor()
    await matrix(page, "ficha")
    await page.goto(base + "/consultations")
    await page.locator("article").first().waitFor()
    await matrix(page, "historial")
    await page.goto(base + "/metrics")
    await page.getByRole("heading", { name: "Métricas", exact: true }).waitFor()
    await matrix(page, "metricas")
    await page.evaluate(() => {
      document.body.style.zoom = "2"
    })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await page.evaluate(() => {
      document.body.style.zoom = ""
    })
    assert(!urls.some((u) => /UX06-PRIVACIDAD|UX06-TEMPORAL/.test(u)))
    assert(!markers.some((u) => /UX06-PRIVACIDAD|UX06-TEMPORAL/.test(u)))
    const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))
    assert(!/UX06-PRIVACIDAD|UX06-TEMPORAL/.test(storage))
    check(
      "Estados reales y legacy reabiertos; matriz 320/360/390/768/1280/1440 en diez vistas; zoom CSS 200% en métricas, sin marcadores en URLs/consola/storage",
    )
  }
  if (scenario === "servicios") {
    const created = await api("/api/consultations", { patient: { kind: "anonymous" } })
    const id = created.body.consultationId
    assert.equal(
      (
        await api(
          `/api/consultations/${id}/summary`,
          {
            clinicalSummary: "Resumen ficticio UX06 para comprobar indisponibilidad.",
          },
          "PATCH",
        )
      ).status,
      200,
    )
    const analysis = await api("/api/clinical-analysis", { consultationId: id })
    const summary = await api("/api/clinical-summary", { transcript: "Texto temporal ficticio UX06" })
    const observed = {
      analysisStatus: analysis.status,
      summaryStatus: summary.status,
      analysisConfigurationExposed: /OPENAI_API_KEY|\.env/.test(analysis.body.error),
      summaryConfigurationExposed: /OPENAI_API_KEY|\.env/.test(summary.body.error),
    }
    fs.writeFileSync(`${output}/servicios.json`, JSON.stringify(observed, null, 2) + "\n")
    assert.equal(analysis.status, 503)
    assert.equal(summary.status, 503)
    assert(
      !observed.analysisConfigurationExposed && !observed.summaryConfigurationExposed,
      "Los errores de servicio deben orientar al médico sin instrucciones de configuración interna",
    )
    await page.goto(base + `/consultations/${id}`)
    await button("Generar análisis clínico orientativo").click()
    await page.getByRole("alert").filter({ hasText: "no está disponible" }).waitFor()
    await matrix(page, "analisis-no-disponible")
    check(
      "503 reales sin IA configurada: resumen/análisis con mensajes para el médico; pantalla conserva resumen y ofrece comprobar estado",
    )
  }
  if (scenario === "salida") {
    const made = await api("/api/patients", { data: { fullName: "Paciente legacy ficticio UX06" } })
    assert.equal(made.status, 200)
    const id = made.body.patientId
    await page.goto(base + `/patients/${id}`)
    await button("Editar ficha").click()
    await page.getByLabel("Nombre completo (registro anterior)").fill("Edición local legacy UX06")
    const enabled = await button("Nueva consulta con este paciente").isEnabled()
    if (enabled) {
      await button("Nueva consulta con este paciente").click()
      await page.waitForURL(/\/consultations\/[a-f0-9-]+$/)
    }
    const observed = {
      altaDisponibleDuranteEdicion: enabled,
      navegoSinProteccion: new URL(page.url()).pathname !== `/patients/${id}`,
      consultas: (await api("/api/consultations", undefined, "GET")).body.consultations.length,
    }
    fs.writeFileSync(`${output}/salida.json`, JSON.stringify(observed, null, 2) + "\n")
    assert(
      !enabled && !observed.navegoSinProteccion,
      "Iniciar consulta no debe descartar una edición administrativa abierta",
    )
    assert.equal(observed.consultas, 0)
    await matrix(page, "edicion-protegida")
    // La ficha legacy también debe bloquear su campo adicional durante una respuesta tardía.
    await page.route(`**/api/patients/${id}`, async (r) => {
      if (r.request().method() !== "PATCH") return r.continue()
      const response = await r.fetch()
      await new Promise((resolve) => setTimeout(resolve, 2000))
      await r.fulfill({ response }).catch(() => {})
    })
    await button("Guardar ficha").click()
    assert(
      await page.getByLabel("Nombre completo (registro anterior)").isDisabled(),
      "El campo legacy debe bloquear edición durante guardado",
    )
    await page.getByText("Ficha guardada.", { exact: true }).waitFor()
    await page.route("**/api/consultations", async (r) => {
      const response = await r.fetch()
      await new Promise((resolve) => setTimeout(resolve, 2000))
      await r.fulfill({ response }).catch(() => {})
    })
    await button("Nueva consulta con este paciente").click()
    assert(
      await button("Editar ficha").isDisabled(),
      "No abrir edición mientras una creación tardía puede navegar",
    )
    await page.waitForURL(/\/consultations\/[a-f0-9-]+$/)
    const consultation = (await api(`/api/consultations/${page.url().split("/").pop()}`, undefined, "GET"))
      .body.consultation
    assert.equal(consultation.patient.id, id)
    assert.equal(consultation.patient.full_name, "Edición local legacy UX06")
    await page.unroute("**/api/consultations")
    await page.goto(base + `/patients/${id}`)
    await page.route("**/api/consultations", async (r) => {
      assert.equal((await r.fetch()).status(), 200)
      await r.abort("failed")
    })
    await button("Nueva consulta con este paciente").click()
    await page.getByRole("alert").filter({ hasText: "No se pudo confirmar el alta" }).waitFor()
    await button("Editar ficha").click()
    await button("Cancelar edición").click()
    assert(
      await button("Nueva consulta con este paciente").isDisabled(),
      "Cambiar de modo no debe habilitar reenvío de alta incierta",
    )
    check(
      "Alta y edición mutuamente bloqueadas durante trabajo/respuesta tardía; campo legacy protegido; identidad conservada y alta incierta no se reenvía al cambiar de modo",
    )
  }
  if (scenario === "cuentas") {
    assert.equal((await other.page.goto(base + "/admin")).status(), 404)
    assert.ifError((await admin.from("admin_users").insert({ user_id: a.id, email: a.email })).error)
    console.log("Paso cuentas: admin")
    await page.goto(base + "/admin")
    await page.getByRole("heading", { name: "Administración", exact: true, level: 1 }).waitFor()
    await page.getByRole("button", { name: "Invitar personal", exact: true }).click()
    const inviteEmail = `ux06-invitado-${randomUUID()}@example.test`
    await page.getByLabel("Email", { exact: true }).fill(inviteEmail)
    await page.getByLabel("Nombre y apellido", { exact: true }).fill("Invitado ficticio UX Seis")
    await page.locator("#licenseNumber").fill("UX06-INVITADO")
    console.log("Paso cuentas: crear invitacion")
    await button("Crear invitación").click()
    const linkField = page.getByLabel("Enlace de invitación (copialo ahora)")
    await linkField.waitFor()
    const invitePath = new URL(await linkField.inputValue()).pathname
    const guestContext = await browser.newContext(),
      guest = await guestContext.newPage()
    guest.setDefaultTimeout(15000)
    const password = randomBytes(24).toString("base64url")
    console.log("Paso cuentas: abrir invitacion")
    await guest.goto(base + invitePath)
    await guest.getByLabel("Contraseña nueva", { exact: true }).fill(password)
    await guest.getByLabel("Repetí la contraseña", { exact: true }).fill(password)
    await guest.getByRole("button", { name: "Activar cuenta", exact: true }).click()
    console.log("Paso cuentas: esperar login")
    await guest.waitForURL(/\/login/)
    console.log("Paso cuentas: abrir invitacion")
    await guest.goto(base + invitePath)
    await guest.getByText("Este enlace ya no se puede usar", { exact: true }).waitFor()
    const invited = (await admin.from("doctors").select("id").eq("email", inviteEmail).single()).data
    assert(invited)
    console.log("Paso cuentas: login invitado")
    const invitedSession = await login({ email: inviteEmail, password })
    await invitedSession.page.goto(base + "/profile")
    await invitedSession.page
      .getByLabel("Nombre y apellido", { exact: true })
      .fill("Perfil ficticio actualizado UX06")
    await invitedSession.page.getByRole("button", { name: "Guardar cambios", exact: true }).click()
    await invitedSession.page.getByText("Perfil guardado.", { exact: true }).waitFor()
    assert.equal(
      (await admin.from("doctors").select("name").eq("id", invited.id).single()).data.name,
      "Perfil ficticio actualizado UX06",
    )
    check(
      "Administración 404 sin rol; admin crea invitación local sin envío; aceptación única, login y edición de perfil reales",
    )
    console.log("Paso cuentas: recargar admin")
    await page.reload()
    const row = page.locator("tr").filter({
      has: page.locator(`input[name='doctorId'][value='${invited.id}']`),
    })
    await row.locator("summary").click()
    console.log("Paso cuentas: reset")
    await row.getByRole("button", { name: "Resetear contraseña" }).click()
    await row.locator("code").waitFor()
    const resetPath = new URL(await row.locator("code").innerText()).pathname
    const nextPassword = randomBytes(24).toString("base64url")
    console.log("Paso cuentas: abrir reset")
    await guest.goto(base + resetPath)
    await guest.getByLabel("Contraseña nueva", { exact: true }).fill(nextPassword)
    await guest.getByLabel("Repetí la contraseña", { exact: true }).fill(nextPassword)
    await guest.getByRole("button", { name: "Guardar contraseña", exact: true }).click()
    console.log("Paso cuentas: esperar login")
    await guest.waitForURL(/\/login/)
    console.log("Paso cuentas: abrir reset")
    await guest.goto(base + resetPath)
    await guest.getByText("Este enlace ya no se puede usar", { exact: true }).waitFor()
    const renewed = await login({ email: inviteEmail, password: nextPassword })
    assert.equal(new URL(renewed.page.url()).pathname, "/")
    console.log("Paso cuentas: recargar admin")
    await page.reload()
    await row.locator("summary").click()
    await row.getByRole("button", { name: "Desactivar cuenta" }).click()
    await row.getByRole("button", { name: "Reactivar cuenta" }).waitFor()
    await renewed.page.goto(base + "/")
    await renewed.page.getByRole("heading", { name: "Cuenta desactivada" }).waitFor()
    await row.getByRole("button", { name: "Reactivar cuenta" }).click()
    await row.getByRole("button", { name: "Desactivar cuenta" }).waitFor()
    const active = await login({ email: inviteEmail, password: nextPassword })
    assert.equal(new URL(active.page.url()).pathname, "/")
    check(
      "Reset de uso único y nueva contraseña; desactivación bloquea sesión, reactivación permite login sin borrar datos",
    )
    console.log("Paso cuentas: sin perfil")
    const noProfile = await doctor(false)
    const session = createClient(s.API_URL, s.ANON_KEY, {
      auth: { persistSession: false },
    })
    assert.ifError((await session.auth.signInWithPassword(noProfile)).error)
    // Cookie SSR real generada por login; perfil ausente redirige al formulario informativo.
    const incomplete = await login(noProfile)
    assert.equal((await api("/api/patients/search", {}, "POST", incomplete.page.request)).status, 403)
    assert.equal(
      (await api("/api/consultations", { patient: { kind: "anonymous" } }, "POST", incomplete.page.request))
        .status,
      403,
    )
    const anonymous = await browser.newContext()
    for (const path of ["/api/patients/search", "/api/consultations", "/api/metrics/usage-summary"]) {
      assert.equal((await anonymous.request.get(base + path)).status(), 401)
    }
    await guest.goto(base + "/invite/inexistente-ficticio")
    await guest.getByText("Este enlace ya no se puede usar", { exact: true }).waitFor()
    await guest.goto(base + "/reset-password/inexistente-ficticio")
    await guest.getByText("Este enlace ya no se puede usar", { exact: true }).waitFor()
    check(
      "Perfil ausente devuelve 403; APIs anónimas 401; invitación/reset inexistentes con mensajes genéricos",
    )
  }
} catch (error) {
  fs.writeFileSync(`${output}/fallo.json`, JSON.stringify({
    tipo: error instanceof Error ? error.name : "unknown",
    gruposCompletados: results.length,
    detalle: "Error crudo omitido: puede contener cookies o contenido de requests.",
  }, null, 2) + "\n")
  console.error("Falló UX-06; ver grupos completados y fallo.json (sin cookies ni cuerpos).")
  process.exitCode = 1
} finally {
  // Esperar intercepciones evita que el cierre oculte la aserción con un error que imprime cookies.
  await Promise.all(browser.contexts().flatMap((context) => context.pages()).map((page) => page.unrouteAll({ behavior: "wait" })))
  await browser.close()
}
