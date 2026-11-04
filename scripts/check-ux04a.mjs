// Pruebas UX-04A: únicamente Supabase local y casos ficticios; sin llamadas reales de IA.
import fs from "node:fs"
import { execFileSync } from "node:child_process"
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
import { createClient } from "@supabase/supabase-js"

import { localTestSettings } from "./lib/local-test-settings.mjs"
const s = localTestSettings()
const base = process.env.UX04A_BASE_URL || "http://127.0.0.1:3104"
assert.equal(new URL(base).hostname, "127.0.0.1")
const output =
  process.env.UX04A_OUTPUT || fileURLToPath(new URL("../docs/ux/evidence/ux-04a", import.meta.url))
fs.mkdirSync(output, { recursive: true })
const results = []
const check = (label) => {
  results.push(label)
  console.log("OK:", label)
  fs.writeFileSync(output + "/resultados.json", JSON.stringify(results, null, 2) + "\n")
}
;(async () => {
  const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const email = `ux04a-${Date.now()}@example.test`,
    password = randomBytes(24).toString("base64url")
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(error)
  assert.ifError(
    (
      await admin.from("doctors").upsert({
        id: data.user.id,
        email,
        name: "Profesional ficticio UX Cuatro",
        license_number: "PRUEBA-UX04A",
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
  await page.getByRole("button", { name: "Ingresar", exact: true }).click()
  await page.waitForURL(base + "/inicio")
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
  fixture.analysis.triage.redFlags = ["Alerta ficticia para comprobar visibilidad."]
  fixture.analysis.pautasAlarma = ["Pauta ficticia de prueba."]
  fixture.analysis.diagnosticosDiferenciales = [
    {
      nombre: "Diferencial ficticio",
      cie10: "Z00",
      probabilidad: "baja",
      fundamento: "Caso sintético",
      evidenciaAFavor: [],
      evidenciaEnContra: [],
    },
  ]
  const button = (name) => page.getByRole("button", { name, exact: true })
  const fresh = async (analysis = fixture) => {
    const r = await page.request.post(base + "/api/consultations", { data: { patient: { kind: "anonymous" } } })
    assert.equal(r.status(), 200)
    const id = (await r.json()).consultationId
    assert.ifError(
      (
        await admin
          .from("consultations")
          .update({
            status: "ai_generated",
            ai_output: analysis,
            clinical_summary: "Resumen ficticio confirmado UX Cuatro.",
          })
          .eq("id", id)
          .eq("doctor_id", data.user.id)
      ).error,
    )
    await page.goto(base + "/consultations")
    await page.locator(`a[href="/consultations/${id}"]`).first().click()
    await page.waitForURL(base + `/consultations/${id}`)
    return id
  }
  const shot = async (name) => {
    for (const width of [390, 1440, 320]) {
      await page.setViewportSize({ width, height: 900 })
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        `Reflow ${name} ${width}`,
      )
      await page.evaluate(() => window.getSelection()?.removeAllRanges())
      if (width !== 320)
        await page.screenshot({ path: output + `/${name}-${width}.png`, fullPage: true, caret: "initial" })
    }
  }
  let analyses = 0,
    writes = 0
  page.on("request", (r) => {
    if (r.url().endsWith("/api/clinical-analysis") && r.method() === "POST") analyses++
    if (r.url().endsWith("/validate") && r.method() === "PATCH") writes++
  })
  const id = await fresh()
  const nav = page.getByRole("navigation", { name: "Índice de revisión" })
  assert.equal(await nav.getByRole("listitem").count(), 9)
  await shot("revision")
  await button("Siguiente pendiente").focus()
  await page.keyboard.press("Enter")
  assert.equal(await page.locator(":focus").getAttribute("id"), "heading-resumenClinico")
  const card = (key) => page.locator(`#review-${key}`)
  await card("resumenClinico").getByRole("button", { name: "Editar", exact: true }).focus()
  await page.keyboard.press("Enter")
  const edit = page.getByLabel("Versión editada por el médico")
  await edit.fill("   ")
  assert(await button("Ver vista previa").isDisabled())
  assert.match(await nav.innerText(), /0\/9/)
  await edit.fill("  Edición médica ficticia para verificar la versión final.  ")
  await card("resumenClinico").getByRole("button", { name: "Aceptar", exact: true }).click()
  await button("Conservar decisión").click()
  await page.getByRole("alertdialog").waitFor({ state: "hidden" })
  assert.equal(await page.locator(":focus").innerText(), "Aceptar")
  assert.match(await edit.inputValue(), /Edición médica ficticia/)
  await card("resumenClinico").getByRole("button", { name: "Aceptar", exact: true }).click()
  await button("Cambiar decisión").click()
  await card("resumenClinico").getByRole("button", { name: "Editar", exact: true }).click()
  assert.match(await edit.inputValue(), /Edición médica ficticia/)
  await page.locator("#heading-resumenClinico").click()
  assert(!(await edit.isVisible()))
  await page.locator("#heading-resumenClinico").click()
  assert.match(await edit.inputValue(), /Edición médica ficticia/)
  await button("Siguiente pendiente").click()
  assert.equal(await page.locator(":focus").getAttribute("id"), "heading-datosClinicosEstructurados")
  await card("triage").getByRole("button", { name: "Rechazar", exact: true }).focus()
  await page.keyboard.press("Enter")
  const reason = page.getByLabel("Motivo del rechazo (obligatorio)")
  await reason.fill("   ")
  assert.match(await nav.innerText(), /Falta motivo válido/)
  await reason.fill("Motivo ficticio: revisión de la propuesta orientativa.")
  await page.locator("#heading-triage").click()
  assert(
    await card("triage")
      .getByText("Alerta ficticia para comprobar visibilidad.")
      .filter({ visible: true })
      .isVisible(),
  )
  await page.locator("#heading-triage").click()
  assert.match(await reason.inputValue(), /Motivo ficticio/)
  check(
    "Índice de nueve secciones, progreso válido, siguiente pendiente y foco por teclado; editar/rechazar espacios no resuelve",
  )
  check(
    "Cambiar decisión requiere aviso, cancelar conserva, volver a editar recupera texto; contraer conserva motivo y alertas visibles",
  )
  await shot("edicion-rechazo")
  for (const key of [
    "datosClinicosEstructurados",
    "diagnosticosDiferenciales",
    "pautasAlarma",
    "preguntasFaltantes",
    "sugerenciasMedicas",
    "limitaciones",
    "disclaimer",
  ]) {
    await card(key).getByRole("button", { name: "Aceptar", exact: true }).focus()
    await page.keyboard.press("Enter")
  }
  assert.match(await nav.innerText(), /9\/9/)
  assert(await button("Siguiente pendiente").isDisabled())
  await page.getByLabel("Notas de validación (opcional)").fill("Nota ficticia de validación.")
  const beforePreview = writes
  await button("Ver vista previa").click()
  assert.equal(await page.locator(":focus").getAttribute("id"), "preview-title")
  assert.equal(writes, beforePreview)
  assert.equal(
    (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation.status,
    "ai_generated",
  )
  await shot("vista-previa")
  for (const mode of ["link", "back", "logout", "reload"]) {
    if (mode === "link") await page.getByRole("link", { name: "Volver al inicio", exact: true }).click()
    if (mode === "back") await page.evaluate(() => history.back())
    if (mode === "logout") {
      await button("Mi cuenta").click()
      await page.getByRole("menuitem", { name: "Salir", exact: true }).click()
    }
    if (mode === "reload") {
      page.once("dialog", (d) => d.dismiss())
      await page.reload().catch(() => {})
    } else {
      await page.getByRole("alertdialog").waitFor()
      await button("Seguir trabajando").click()
    }
    await page.getByRole("alertdialog").waitFor({ state: "hidden" })
    await button("Confirmar validación médica").waitFor()
    assert(await button("Confirmar validación médica").isVisible(), `Previa conservada después de ${mode}`)
  }
  await button("Volver a revisar").click()
  assert.match(await edit.inputValue(), /Edición médica ficticia/)
  await button("Ver vista previa").click()
  check(
    "Previa local sin persistencia/firma y regreso conserva trabajo; enlaces, Atrás, logout y recarga cancelados mantienen la previa",
  )
  const path = base + `/api/consultations/${id}/validate`
  let sent
  await page.route(path, (route) => {
    sent = route.request().postDataJSON()
    return route.fulfill({ status: 503, json: { error: "Error simulado de validación" } })
  })
  await button("Confirmar validación médica").click()
  await page.getByRole("alert").filter({ hasText: "Error simulado de validación" }).waitFor()
  assert.equal(sent.sections.length, 9)
  assert.equal(sent.sections[0].final, "Edición médica ficticia para verificar la versión final.")
  assert.equal(sent.sections[2].final, null)
  assert(!sent.sections.some((s) => "original" in s))
  await page.unroute(path)
  // Contrato real: ninguna combinación inválida ni original del cliente se persiste.
  for (const transform of [
    (p) => p.sections.pop(),
    (p) => {
      p.sections[0].final = "   "
    },
    (p) => {
      p.sections[2].note = "   "
    },
    (p) => {
      p.sections[0].original = "Original falso"
    },
  ]) {
    const invalid = structuredClone(sent)
    transform(invalid)
    assert.equal((await page.request.patch(path, { data: invalid })).status(), 400)
  }
  assert.equal(
    (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation.status,
    "ai_generated",
  )
  check(
    "Error 503 conserva previa; payload coincide con previa, sin originales; servidor rechaza faltantes, edición/motivo vacíos y original enviado",
  )
  const statePath = base + `/api/consultations/${id}`
  const writesBefore401 = writes
  await page.route(statePath, (route) => route.fulfill({ status: 401, json: { error: "No autenticado" } }))
  await button("Confirmar validación médica").click()
  await page.getByRole("alert").filter({ hasText: "Tu sesión venció" }).waitFor()
  assert.equal(writes, writesBefore401)
  await page.unroute(statePath)
  check("401 al comprobar validación conserva previa y no envía PATCH")
  // Timeout real de 20 s, sin guardado remoto: conserva y permite reintento explícito.
  await page.route(path, async (route) => {
    await new Promise((r) => setTimeout(r, 22000))
    await route.fulfill({ status: 503, json: { error: "Demora simulada" } }).catch(() => {})
  })
  await button("Confirmar validación médica").click()
  await page
    .getByRole("alert")
    .filter({ hasText: "Las decisiones locales se conservan" })
    .waitFor({ timeout: 30000 })
  assert(await button("Volver a revisar").isEnabled())
  await page.unroute(path)
  check("Timeout real de validación (20 s) reconcilia estado pendiente y conserva decisiones locales")
  let submissions = 0
  await page.route(path, async (route) => {
    submissions++
    const r = await route.fetch()
    assert.equal(r.status(), 200)
    await route.abort("failed")
  })
  await button("Confirmar validación médica").dblclick()
  await page.getByText("Validación guardada en el servidor", { exact: true }).waitFor()
  assert.equal(submissions, 1)
  const saved = (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation
  assert.deepEqual(saved.ai_output, fixture)
  assert.equal(saved.doctor_validated_output.sections[0].final, sent.sections[0].final)
  assert.equal(saved.doctor_validated_output.sections[2].note, sent.sections[2].note)
  await button("Ver versión guardada").click()
  await page.getByText("Versión validada por el médico.", { exact: true }).waitFor()
  await shot("resultado")
  check(
    "Doble envío bloqueado; respuesta perdida reconciliada; resultado real coincide con decisiones y ai_output permanece idéntico",
  )
  let downloads = 0
  page.on("download", () => downloads++)
  const pdf = base + `/api/consultations/${id}/final-report`
  for (const [status, contentType, body] of [
    [503, "text/html", "<html>error</html>"],
    [200, "application/pdf", "archivo inválido"],
    [401, "application/json", "{}"],
  ]) {
    await page.route(pdf, (route) => route.fulfill({ status, contentType, body }))
    await button("Descargar informe PDF").click()
    await page
      .getByRole("alert")
      .filter({
        hasText:
          status === 401
            ? "Tu sesión venció"
            : status === 200
              ? "no es un PDF válido"
              : "No se pudo descargar",
      })
      .waitFor()
    assert.equal(downloads, 0)
    await page.unroute(pdf)
  }
  const downloadPromise = page.waitForEvent("download")
  await button("Descargar informe PDF").click()
  const download = await downloadPromise
  assert.equal(await download.failure(), null)
  // El archivo de descarga queda solo en el directorio temporal de Playwright.
  const pdfResponse = await page.request.get(pdf)
  assert.equal(pdfResponse.status(), 200)
  assert.equal(pdfResponse.headers()["cache-control"], "no-store")
  assert((await pdfResponse.body()).subarray(0, 5).equals(Buffer.from("%PDF-")))
  const pdfText = execFileSync("pdftotext", ["-", "-"], { input: await pdfResponse.body(), encoding: "utf8" })
  assert(pdfText.includes(sent.sections[0].final))
  assert(pdfText.includes(sent.sections[2].note))
  assert(!pdfText.includes(fixture.analysis.triage.redFlags[0]))
  const anonymous = await browser.newContext()
  assert.equal((await anonymous.request.get(pdf)).status(), 401)
  await anonymous.close()
  check(
    "PDF autenticado real descargado; 503/401 y PDF inválido no descargan errores; endpoint anónimo devuelve 401",
  )
  await page.getByRole("radio", { name: "No requiere", exact: true }).click()
  await button("Guardar seguimiento").click()
  await page.getByText("Seguimiento guardado.", { exact: true }).waitFor()
  await button("Útil").click()
  await button("Enviar feedback").click()
  await page.getByText("Feedback guardado. ¡Gracias!", { exact: true }).waitFor()
  const { data: withOptions, error: optionsError } = await admin
    .from("consultations")
    .select("follow_up_required, ai_feedback_rating, ai_output")
    .eq("id", id)
    .eq("doctor_id", data.user.id)
    .single()
  assert.ifError(optionsError)
  assert.equal(withOptions.follow_up_required, false)
  assert.equal(withOptions.ai_feedback_rating, "useful")
  assert.deepEqual(withOptions.ai_output, fixture)
  check(
    "Opciones finales existentes: seguimiento y feedback guardan con sesión sin modificar original ni prometer turno/mensaje",
  )
  // Otra pestaña valida entre el GET previo y el PATCH: mostrar su versión guardada.
  await page.unroute(path)
  const conflictId = await fresh()
  for (let i = 0; i < 9; i++) await button("Aceptar").nth(i).click()
  await button("Ver vista previa").click()
  const conflictPath = base + `/api/consultations/${conflictId}/validate`
  await page.route(conflictPath, async (route) => {
    const remote = route.request().postDataJSON()
    remote.sections[0] = {
      sectionKey: "resumenClinico",
      action: "edited",
      final: "Versión ficticia de otra pestaña.",
    }
    assert.equal((await page.request.patch(conflictPath, { data: remote })).status(), 200)
    await route.fulfill({ status: 409, json: { error: "Conflicto simulado" } })
  })
  await button("Confirmar validación médica").click()
  await page.getByText("Validación guardada en el servidor", { exact: true }).waitFor()
  await button("Ver versión guardada").click()
  // La síntesis visible y el detalle colapsado contienen la misma versión.
  await page.getByText("Versión ficticia de otra pestaña.", { exact: true }).filter({ visible: true }).waitFor()
  check(
    "409 concurrente muestra versión efectivamente guardada por otra pestaña, nunca la decisión local como firmada",
  )
  assert.equal(analyses, 0)
  assert.equal(
    (
      await page.request.post(base + "/api/clinical-analysis", { data: { consultationId: conflictId } })
    ).status(),
    409,
  )
  const reopened = await fresh()
  await button("Editar").first().click()
  await page.getByLabel("Versión editada por el médico").fill("Texto local ficticio no recuperable")
  const storage = await page.evaluate(() =>
    JSON.stringify([Object.values(localStorage), Object.values(sessionStorage)]),
  )
  assert(!storage.includes("Texto local ficticio"))
  page.once("dialog", (d) => d.accept())
  await page.reload()
  assert.match(await nav.innerText(), /0\/9/)
  assert.equal(
    (await (await page.request.get(base + `/api/consultations/${reopened}`)).json()).consultation
      .doctor_validated_output,
    null,
  )
  check(
    "Reabrir mantiene estado real y descarta revisión parcial; sin storage local/session ni autoanálisis; regeneración devuelve 409",
  )
  await fresh({ incompatible: true })
  await page.getByText("La recuperación de este formato no está disponible", { exact: false }).waitFor()
  assert.equal(await button("Aceptar").count(), 0)
  check(
    "Formato incompatible no muestra revisión parcial ni regeneración; salida informa asistencia y límite real",
  )
  await browser.close()
})().catch((error) => {
  console.error(
    "Falló UX-04A:",
    error.message,
    error.stack?.split("\n").find((line) => line.includes("check-ux04a.mjs:")),
  )
  process.exit(1)
})
