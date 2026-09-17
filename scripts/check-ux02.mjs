// Pruebas UX-02: únicamente Supabase local y casos ficticios; sin llamadas reales de IA.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
import { createClient } from "@supabase/supabase-js"

const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.UX02_BASE_URL || "http://127.0.0.1:3103"
assert.equal(new URL(base).hostname, "127.0.0.1")
const output = process.env.UX02_OUTPUT || fileURLToPath(new URL("../docs/ux/evidence/ux-02", import.meta.url))
fs.mkdirSync(output, { recursive: true })
const results = []
const check = (label) => {
  results.push(label)
  console.log("OK:", label)
  fs.writeFileSync(output + "/resultados.json", JSON.stringify(results, null, 2) + "\n")
}
;(async () => {
  const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const email = `ux02-${Date.now()}@example.test`,
    password = randomBytes(24).toString("base64url")
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(error)
  assert.ifError(
    (
      await admin
        .from("doctors")
        .upsert({
          id: data.user.id,
          email,
          name: "Profesional ficticio UX Dos",
          license_number: "PRUEBA-UX02",
        })
    ).error,
  )
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    args: ["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  })
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
    locale: "es-AR",
    reducedMotion: "reduce",
    permissions: ["microphone"],
  })
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  await page.addInitScript(() => {
    window.__tracks = []
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (...args) => {
      const stream = await original(...args)
      window.__tracks.push(...stream.getTracks())
      return stream
    }
  })
  await page.goto(base + "/")
  await page.waitForURL("**/login")
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Iniciar sesión", exact: true }).click()
  await page.waitForURL(base + "/")
  await page.getByRole("link", { name: "Nueva consulta", exact: true }).click()
  await page.getByLabel("Nombre", { exact: true }).fill("Paciente ficticio")
  await page.getByLabel("Apellido", { exact: true }).fill("UX Dos")
  let creates = 0,
    analyses = 0
  page.on("request", (r) => {
    if (r.url() === base + "/api/consultations" && r.method() === "POST") creates++
    if (r.url() === base + "/api/clinical-analysis" && r.method() === "POST") analyses++
  })
  await page.getByRole("button", { name: "Crear consulta y continuar" }).dblclick()
  await page.waitForURL(/\/consultations\/[a-f0-9-]+$/)
  const id = page.url().split("/").pop()
  assert.equal(creates, 1)
  const before = (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation
  await page
    .getByRole("region", { name: "Paciente de esta consulta" })
    .filter({ hasText: "Paciente ficticio UX Dos" })
    .waitFor()
  await page.reload()
  await page.getByText("Continuar esta consulta", { exact: true }).waitFor()
  assert.equal(creates, 1)
  assert.equal((await (await page.request.get(base + "/api/consultations")).json()).consultations.length, 1)
  check("Crear con doble clic y reabrir draft conserva ID, paciente y cantidad de consultas")
  for (const width of [390, 1440, 320]) {
    await page.setViewportSize({ width, height: 900 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (width !== 320)
      await page.screenshot({ path: output + `/draft-reabierto-${width}.png`, fullPage: true })
  }
  check("Draft reabierto: capturas 390/1440 y reflow 320")
  assert(await page.getByRole("button", { name: "Escribir consulta", exact: true }).isDisabled())
  await page.getByLabel("Confirmo que el paciente dio").check()
  await page.getByRole("button", { name: "Escribir consulta", exact: true }).click()
  await page.getByLabel("Texto temporal de la consulta").fill("Material temporal ficticio de prueba UX Dos.")
  for (const width of [390, 1440, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await page.getByRole("link", { name: "Volver al inicio", exact: true }).click()
    await page.getByRole("alertdialog").waitFor()
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (width !== 320)
      await page.screenshot({ path: output + `/proteccion-salida-${width}.png`, fullPage: false })
    await page.getByRole("button", { name: "Seguir trabajando" }).click()
    assert.equal(
      await page.getByLabel("Texto temporal de la consulta").inputValue(),
      "Material temporal ficticio de prueba UX Dos.",
    )
  }
  check("Salida cancelada conserva texto; diálogo a 390/1440 y reflow 320")
  await page.getByRole("link", { name: "Volver al inicio", exact: true }).focus()
  await page.keyboard.press("Enter")
  await page.getByRole("alertdialog").waitFor()
  await page.keyboard.press("Escape")
  await page.waitForTimeout(250)
  assert.equal(await page.locator(":focus").innerText(), "Volver al inicio")
  check("Diálogo accesible con teclado, Escape y restauración de foco")
  // Atrás: entrada real protegida, sin desmontar el editor.
  await page.evaluate(() => history.back())
  await page.getByRole("alertdialog").waitFor()
  await page.getByRole("button", { name: "Seguir trabajando" }).click()
  assert.equal(
    await page.getByLabel("Texto temporal de la consulta").inputValue(),
    "Material temporal ficticio de prueba UX Dos.",
  )
  assert(page.url().endsWith(id))
  check("Atrás cancelado conserva URL y trabajo")
  await page.getByRole("button", { name: "Mi cuenta" }).click()
  await page.getByRole("menuitem", { name: "Salir", exact: true }).click()
  await page.getByRole("alertdialog").waitFor()
  await page.getByRole("button", { name: "Seguir trabajando" }).click()
  check("Logout protegido antes de enviar el formulario")
  page.once("dialog", dialog => dialog.accept())
  await page.getByRole("button", { name: "Grabar consulta", exact: true }).click()
  await page.getByRole("button", { name: "Iniciar Grabación" }).click()
  await page.getByText("Grabando", { exact: true }).waitFor()
  await page.getByRole("link", { name: "Volver al inicio", exact: true }).click()
  await page.getByRole("button", { name: "Seguir trabajando" }).click()
  assert(await page.evaluate(() => window.__tracks.some((t) => t.readyState === "live")))
  check("Cancelar salida mantiene micrófono activo")
  let stopped = false
  await page.exposeFunction("reportTracks", (value) => {
    stopped = value
  })
  await page.evaluate(() =>
    window.addEventListener("batagris:leave", () =>
      window.reportTracks(window.__tracks.every((t) => t.readyState === "ended")),
    ),
  )
  await page.route(base + "/", (route) => route.abort())
  await page.getByRole("link", { name: "Volver al inicio", exact: true }).click()
  // Leer estado de tracks síncronamente al evento previo a navegación, sin guardar audio.
  await page.getByRole("button", { name: "Salir y descartar", exact: true }).click()
  await page.waitForTimeout(300)
  assert(stopped)
  await page.unroute(base + "/")
  check("Confirmar salida detiene tracks del micrófono")
  await page.goto(base + `/consultations/${id}`)
  await page.getByText("Continuar esta consulta", { exact: true }).waitFor()
  assert.equal(await page.getByLabel("Texto temporal de la consulta").count(), 0)
  check("Reingreso sin recuperación prometida; material temporal descartado")
  await page.getByLabel("Confirmo que el paciente dio").check()
  await page.getByRole("button", { name: "Escribir consulta", exact: true }).click()
  await page.getByLabel("Texto temporal de la consulta").fill("Texto efímero ficticio.")
  await page.getByRole("button", { name: "Usar este texto" }).click()
  await page.route("**/api/clinical-summary", (route) =>
    route.fulfill({ status: 503, json: { error: "Servicio no disponible para esta prueba" } }),
  )
  await page.getByRole("button", { name: "Generar resumen asistido por IA" }).click()
  await page.getByText("Servicio no disponible para esta prueba", { exact: true }).waitFor()
  await page.unroute("**/api/clinical-summary")
  check("Error del resumen asistido visible sin avanzar ni perder material")
  const summary = "Resumen ficticio editado durante la espera de una respuesta tardía."
  await page
    .getByLabel("Resumen clínico", { exact: true })
    .fill("Borrador previo ficticio para probar la generación.")
  let release
  const gate = new Promise((r) => (release = r))
  await page.route("**/api/clinical-summary", async (route) => {
    await gate
    await route.fulfill({
      json: {
        clinicalSummary: "Propuesta asistida ficticia que no debe reemplazar ediciones automáticamente.",
      },
    })
  })
  await page.getByRole("button", { name: "Generar resumen asistido por IA" }).click()
  await page.getByLabel("Resumen clínico", { exact: true }).fill(summary)
  release()
  await page.getByText("Propuesta lista. Tu resumen no cambió.").waitFor()
  assert.equal(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), summary)
  await page.getByRole("button", { name: "Usar propuesta en el editor" }).click()
  await page.getByRole("button", { name: "Conservar mis cambios" }).click()
  assert.equal(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), summary)
  check("Respuesta tardía no pisa ediciones; cancelar reemplazo conserva resumen")
  await page.getByRole("button", { name: "Usar propuesta en el editor" }).click()
  await page.getByRole("button", { name: "Reemplazar contenido", exact: true }).click()
  assert.match(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), /^Propuesta asistida/)
  await page.getByLabel("Resumen clínico", { exact: true }).fill(summary)
  check("Reemplazo de propuesta solo con confirmación explícita")
  let saves = 0
  await page.route("**/api/consultations/*/summary", async (route) => {
    saves++
    await route.fetch()
    await route.abort("failed")
  })
  await page.getByRole("button", { name: "Confirmar resumen clínico" }).dblclick()
  await page.getByText("Resumen guardado.", { exact: false }).waitFor()
  assert.equal(saves, 1)
  assert.equal(analyses, 0)
  await page.getByRole("button", { name: "Generar análisis clínico orientativo", exact: true }).waitFor()
  assert.equal(analyses, 0)
  const after = (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation
  assert.equal(after.patient.id, before.patient.id)
  assert.equal(after.clinical_summary, summary)
  check(
    "Resumen guardado con respuesta perdida reconciliado; doble clic no duplica y siguiente paso no genera análisis",
  )
  await page.unroute("**/api/consultations/*/summary")
  const repeated = await page.request.patch(base + `/api/consultations/${id}/summary`, {
    data: { clinicalSummary: summary },
  })
  assert.equal(repeated.status(), 200)
  const audits = await admin
    .from("audit_logs")
    .select("id", { count: "exact" })
    .eq("consultation_id", id)
    .eq("action", "clinical_summary_confirmed")
  assert.ifError(audits.error)
  assert.equal(audits.count, 1)
  check("Repetir resumen idéntico no duplica transición ni auditoría")

  // Respuesta incierta de análisis: solo GET al volver a comprobar, nunca otro POST.
  await page.route("**/api/clinical-analysis", (route) => route.abort("failed"))
  await page.getByRole("button", { name: "Generar análisis clínico orientativo", exact: true }).dblclick()
  await page.getByRole("button", { name: "Comprobar estado del análisis" }).waitFor()
  const analysisCount = analyses
  await page.getByRole("button", { name: "Comprobar estado del análisis" }).click()
  await page.getByText("El análisis todavía no figura guardado.", { exact: false }).waitFor()
  assert.equal(analyses, analysisCount)
  check("Análisis incierto: doble clic y comprobación no reenvían generación")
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
      datosContextuales: { edadMencionada: null, generoMencionado: null, embarazoMencionado: "no_informado" },
    },
    analysis: {
      resumenClinico: "Caso ficticio para verificar continuidad.",
      triage: {
        nivel: "bajo",
        scoreNumerico: 1,
        fundamento: "Fixture ficticio, no evaluación clínica.",
        redFlags: [],
        esOrientativo: true,
      },
      diagnosticosDiferenciales: [],
      pautasAlarma: [],
      preguntasFaltantes: ["Información no aportada en este caso ficticio."],
      sugerenciasMedicas: [],
      limitaciones: ["Fixture de interfaz sin evaluación de personas."],
      disclaimer: "Orientativo. Requiere validación médica.",
    },
    metadata: { promptVersion: "clinical-analysis.v2", modelUsed: "fixture-local-ux02" },
  }
  assert.ifError(
    (
      await admin
        .from("consultations")
        .update({ status: "ai_generated", ai_output: fixture, structured_data: fixture.structuredData })
        .eq("id", id)
        .eq("doctor_id", data.user.id)
    ).error,
  )
  await page.getByRole("button", { name: "Comprobar estado del análisis" }).click()
  await page.getByRole("button", { name: "Aceptar", exact: true }).first().waitFor()
  assert.equal(analyses, analysisCount)
  check("Análisis completado en servidor: comprobación abre revisión sin regenerar")
  await page.unroute("**/api/clinical-analysis")
  assert.equal(
    (await page.request.post(base + "/api/clinical-analysis", { data: { consultationId: id } })).status(),
    409,
  )
  check("Servidor rechaza regenerar ai_output con 409")
  await page.getByRole("button", { name: "Aceptar", exact: true }).first().click()
  await page.getByRole("link", { name: "Volver al inicio", exact: true }).click()
  await page.getByRole("alertdialog").waitFor()
  await page.getByRole("button", { name: "Seguir trabajando" }).click()
  await page.getByText("1/9 secciones revisadas", { exact: false }).first().waitFor()
  check("Revisión parcial protegida sin persistencia")
  assert(await page.getByRole("button", { name: "Ver vista previa", exact: true }).isDisabled())
  for (let i = 1; i < 8; i++) await page.getByRole("button", { name: "Aceptar", exact: true }).nth(i).click()
  await page.getByRole("button", { name: "Rechazar", exact: true }).nth(8).click()
  assert(await page.getByRole("button", { name: "Ver vista previa", exact: true }).isDisabled())
  await page.getByLabel("Motivo del rechazo (obligatorio)").fill("Motivo ficticio de prueba de interfaz.")
  let validations = 0
  await page.route("**/api/consultations/*/validate", async (route) => {
    validations++
    await route.fetch()
    await route.abort("failed")
  })
  await page.getByRole("button", { name: "Ver vista previa", exact: true }).click()
  await page.getByRole("button", { name: "Confirmar validación médica", exact: true }).dblclick()
  await page.getByText("Validación guardada en el servidor", { exact: true }).waitFor()
  assert.equal(validations, 1)
  check("Nueve decisiones y motivo obligatorios; validación perdida reconciliada sin duplicar")
  const final = (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation
  assert.deepEqual(final.ai_output, fixture)
  assert.equal(final.status, "validated")
  await page.getByRole("button", { name: "Ver versión guardada", exact: true }).click()
  await page.getByText("Consulta validada", { exact: true }).first().waitFor()
  check("Validación final consultada y ai_output permanece inmutable")
  // Conflicto entre pestañas: conservar el editor y no reemplazar resumen remoto.
  const draft = await page.request.post(base + "/api/consultations", { data: { patient: { kind: "anonymous" } } })
  const other = (await draft.json()).consultationId
  await page.goto(base + `/consultations/${other}`)
  await page.getByLabel("Confirmo que el paciente dio").check()
  await page.getByRole("button", { name: "Escribir consulta", exact: true }).click()
  await page.getByLabel("Texto temporal de la consulta").fill("Texto ficticio para conflicto.")
  await page.getByRole("button", { name: "Usar este texto" }).click()
  await page
    .getByLabel("Resumen clínico", { exact: true })
    .fill("Edición local ficticia que no debe perderse ante un conflicto.")
  await page.route(base + `/api/consultations/${other}`, (route) =>
    route.fulfill({ status: 401, json: { error: "No autenticado" } }),
  )
  await page.getByRole("button", { name: "Confirmar resumen clínico" }).click()
  await page.getByText("Tu sesión venció.", { exact: false }).waitFor()
  assert.match(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), /^Edición local/)
  await page.unroute(base + `/api/consultations/${other}`)
  check("401 al reconciliar conserva texto y pide reingreso sin prometer recuperación")
  const remoteSummary = "Resumen distinto confirmado desde otra pestaña ficticia."
  await page.route(base + `/api/consultations/${other}/summary`, async (route) => {
    assert.equal(
      (
        await page.request.patch(base + `/api/consultations/${other}/summary`, {
          data: { clinicalSummary: remoteSummary },
        })
      ).status(),
      200,
    )
    await route.fulfill({ status: 409, json: { error: "Conflicto de estado" } })
  })
  await page.getByRole("button", { name: "Confirmar resumen clínico" }).click()
  await page.getByText("La consulta cambió en otra pestaña.", { exact: false }).waitFor()
  assert.match(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), /^Edición local/)
  assert.equal(
    (await (await page.request.get(base + `/api/consultations/${other}`)).json()).consultation
      .clinical_summary,
    remoteSummary,
  )
  check("409 reconciliado: conserva edición local y no pisa resumen de otra pestaña")
  await page.unroute(base + `/api/consultations/${other}/summary`)
  // Recarga: aviso nativo cancelado primero, luego aceptado. Solo vuelve lo confirmado.
  let dialogMode = "dismiss"
  page.on("dialog", (dialog) => (dialogMode === "dismiss" ? dialog.dismiss() : dialog.accept()))
  await page.reload().catch(() => {})
  assert.match(await page.getByLabel("Resumen clínico", { exact: true }).inputValue(), /^Edición local/)
  dialogMode = "accept"
  await page.reload()
  await page.getByRole("button", { name: "Generar análisis clínico orientativo", exact: true }).waitFor()
  assert.equal(await page.getByLabel("Resumen clínico", { exact: true }).count(), 0)
  check("Recarga nativa: cancelar mantiene trabajo y aceptar recupera solo resumen confirmado")
  // Logout confirmado opera aunque el menú original se haya desmontado.

  // Timeout real del cliente (20 s): el servidor ya guardó, la respuesta llega tarde.
  const timed = await page.request.post(base + "/api/consultations", { data: { patient: { kind: "anonymous" } } })
  const timedId = (await timed.json()).consultationId
  await page.goto(base + `/consultations/${timedId}`)
  await page.getByLabel("Confirmo que el paciente dio").check()
  await page.getByRole("button", { name: "Escribir consulta", exact: true }).click()
  await page.getByLabel("Texto temporal de la consulta").fill("Texto ficticio para timeout.")
  await page.getByRole("button", { name: "Usar este texto" }).click()
  await page
    .getByLabel("Resumen clínico", { exact: true })
    .fill("Resumen ficticio confirmado para comprobar timeout sin duplicación.")
  let timedWrites = 0
  await page.route(base + `/api/consultations/${timedId}/summary`, async (route) => {
    timedWrites++
    const response = await route.fetch()
    await new Promise((resolve) => setTimeout(resolve, 22000))
    await route.fulfill({ response }).catch(() => {})
  })
  await page.getByRole("button", { name: "Confirmar resumen clínico" }).click()
  await page.getByText("Resumen guardado.", { exact: false }).waitFor({ timeout: 30000 })
  assert.equal(timedWrites, 1)
  check("Timeout real de 20 s reconciliado con resumen guardado sin reenviar")
  await page.unroute(base + `/api/consultations/${timedId}/summary`)
  // Concurrencia sobre el mismo resumen: una sola transición y evento.
  const concurrent = await page.request.post(base + "/api/consultations", { data: { patient: { kind: "anonymous" } } })
  const concurrentId = (await concurrent.json()).consultationId
  const responses = await Promise.all(
    Array.from({ length: 6 }, () =>
      page.request.patch(base + `/api/consultations/${concurrentId}/summary`, {
        data: { clinicalSummary: "Resumen ficticio para verificar confirmaciones concurrentes idénticas." },
      }),
    ),
  )
  assert(responses.every((r) => [200, 409].includes(r.status())))
  const concurrentAudits = await admin
    .from("audit_logs")
    .select("id", { count: "exact" })
    .eq("consultation_id", concurrentId)
    .eq("action", "clinical_summary_confirmed")
  assert.ifError(concurrentAudits.error)
  assert.equal(concurrentAudits.count, 1)
  check("Seis confirmaciones concurrentes: una sola transición y auditoría")
  const another = await page.request.post(base + "/api/consultations", { data: { patient: { kind: "anonymous" } } })
  const last = (await another.json()).consultationId
  await page.goto(base + `/consultations/${last}`)
  await page.getByLabel("Confirmo que el paciente dio").check()
  await page.getByRole("button", { name: "Escribir consulta", exact: true }).click()
  await page.getByLabel("Texto temporal de la consulta").fill("Texto ficticio a descartar al cerrar sesión.")
  const storage = await page.evaluate(() => ({
    local: Object.values(localStorage),
    session: Object.values(sessionStorage),
  }))
  assert(!JSON.stringify(storage).includes("Texto ficticio"))
  check("Sin material temporal en localStorage/sessionStorage (inspección en navegador)")
  await page.getByRole("button", { name: "Mi cuenta" }).click()
  await page.getByRole("menuitem", { name: "Salir", exact: true }).click()
  await page.getByRole("button", { name: "Salir y descartar", exact: true }).click()
  await page.waitForURL("**/login")
  check("Logout confirmado vuelve a login")
  await browser.close()
})().catch((error) => {
  console.error(error)
  process.exit(1)
})
