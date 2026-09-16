// Pruebas UX-03: únicamente Supabase local y casos ficticios; sin llamadas reales de IA.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { fileURLToPath } from "node:url"
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright")
import { createClient } from "@supabase/supabase-js"

const s = JSON.parse(fs.readFileSync("/tmp/batagris-supabase-status.json"))
assert.equal(s.API_URL, "http://127.0.0.1:55321")
const base = process.env.UX03_BASE_URL || "http://127.0.0.1:3103"
assert.equal(new URL(base).hostname, "127.0.0.1")
const output = process.env.UX03_OUTPUT || fileURLToPath(new URL("../docs/ux/evidence/ux-03", import.meta.url))
fs.mkdirSync(output, { recursive: true })
const results = []
const check = (label) => {
  results.push(label)
  console.log("OK:", label)
  fs.writeFileSync(output + "/resultados.json", JSON.stringify(results, null, 2) + "\n")
}
;(async () => {
  const admin = createClient(s.API_URL, s.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const email = `ux03-${Date.now()}@example.test`,
    password = randomBytes(24).toString("base64url")
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  assert.ifError(error)
  assert.ifError(
    (
      await admin.from("doctors").upsert({
        id: data.user.id,
        email,
        name: "Profesional ficticio UX Tres",
        license_number: "PRUEBA-UX03",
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
  await page.getByLabel("Apellido", { exact: true }).fill("UX Tres")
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
    .filter({ hasText: "Paciente ficticio UX Tres" })
    .waitFor()
  let accept = false
  page.on("dialog", (dialog) => (accept ? dialog.accept() : dialog.dismiss()))
  const button = (name) => page.getByRole("button", { name, exact: true })
  const shot = async (name) => {
    for (const width of [390, 1440, 320]) {
      await page.setViewportSize({ width, height: 900 })
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.evaluate(() => window.getSelection()?.removeAllRanges())
      if (width !== 320) await page.screenshot({ path: output + `/${name}-${width}.png`, fullPage: true })
    }
  }
  assert(await button("Escribir consulta").isDisabled())
  assert(await button("Iniciar Grabación").isDisabled())
  await page.getByLabel("Confirmo que el paciente dio").check()
  await shot("modalidades")
  await button("Escribir consulta").focus()
  await page.keyboard.press("Enter")
  await page.getByLabel("Texto temporal de la consulta").fill("Material ficticio UX Tres")
  await button("Grabar consulta").click()
  assert.equal(
    await page.getByLabel("Texto temporal de la consulta").inputValue(),
    "Material ficticio UX Tres",
  )
  accept = true
  await button("Grabar consulta").click()
  accept = false
  assert(page.url().endsWith(id))
  assert.equal(creates, 1)
  assert.equal(
    (await (await page.request.get(base + `/api/consultations/${id}`)).json()).consultation.patient.id,
    before.patient.id,
  )
  check(
    "Consentimiento, teclado y cambio de modalidad confirmado conservan ID/paciente; cancelar conserva texto",
  )
  // Fallos de API de dispositivo simulados sobre navegador Chromium real.
  await page.evaluate(() => {
    window.__gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
  })
  for (const [name, message] of [
    ["NotAllowedError", "No se autorizó"],
    ["NotFoundError", "No se encontró"],
    ["NotReadableError", "Puede estar ocupado"],
  ]) {
    await page.evaluate((name) => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException("", name)
      }
    }, name)
    await button("Iniciar Grabación").click()
    await page.getByText(message, { exact: false }).waitFor()
  }
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = window.__gum
    window.__supported = MediaRecorder.isTypeSupported
    MediaRecorder.isTypeSupported = () => false
  })
  await button("Iniciar Grabación").click()
  await page.getByText("Este navegador no ofrece", { exact: false }).waitFor()
  await page.evaluate(() => {
    MediaRecorder.isTypeSupported = window.__supported
  })
  check("Permiso denegado, dispositivo ausente/ocupado y formato incompatible: errores diferenciados (mocks)")
  await button("Iniciar Grabación").dblclick()
  await page.getByText("Grabando", { exact: true }).waitFor()
  assert.equal(await page.evaluate(() => window.__tracks.length), 1)
  await shot("grabando")
  await button("Pausar").click()
  await page.getByText("Pausado", { exact: true }).waitFor()
  await button("Reanudar").click()
  await page.getByText("Grabando", { exact: true }).waitFor()
  await page.waitForTimeout(1100)
  await button("Detener").dblclick()
  await page.getByText("Audio listo", { exact: true }).waitFor()
  assert(await page.evaluate(() => window.__tracks.every((t) => t.readyState === "ended")))
  check(
    "Micrófono sintético Chromium: doble inicio único, pausa, reanudación, doble detención y tracks liberados",
  )
  let requests = 0,
    firstBody
  await page.route("**/api/transcriptions", async (route) => {
    requests++
    const body = route.request().postDataBuffer()
    assert(body.includes(Buffer.from('filename="consulta.webm"')))
    assert(body.includes(Buffer.from("audio/webm;codecs=opus")))
    const form = await new Request("http://localhost", {
      method: "POST",
      headers: route.request().headers(),
      body,
    }).formData()
    const captured = Buffer.from(await form.get("audio").arrayBuffer())
    if (!firstBody) firstBody = captured
    else assert.deepEqual(captured, firstBody)
    await new Promise((r) => setTimeout(r, 350))
    await route.fulfill({ status: 503, json: { error: "Servicio simulado" } })
  })
  await button("Transcribir Audio").dblclick()
  await page.getByText("El servicio de transcripción no está disponible.", { exact: false }).waitFor()
  assert.equal(requests, 1)
  await shot("error-reintento")
  await button("Nueva grabación").click() // cancelar conserva el audio
  assert(await button("Reintentar transcripción").isVisible())
  await button("Reintentar transcripción").dblclick()
  await page.getByText("El servicio de transcripción no está disponible.", { exact: false }).waitFor()
  assert.equal(requests, 2)
  assert.equal(await page.evaluate(() => window.__tracks.length), 1)
  await page.unroute("**/api/transcriptions")
  await page.route("**/api/transcriptions", (route) =>
    route.fulfill({ json: { transcription: "Referencia ficticia de audio para UX Tres." } }),
  )
  await button("Reintentar transcripción").click()
  await page.getByLabel("Resumen clínico", { exact: true }).waitFor()
  assert.equal(analyses, 0)
  check(
    "Error conserva audio; cancelar reemplazo y doble reintento no recapturan ni duplican; éxito abre editor sin análisis (transcripción mock)",
  )
  await page.unroute("**/api/transcriptions")
  accept = true
  await page.reload()
  accept = false
  await page.getByLabel("Confirmo que el paciente dio").check()
  // Resolver getUserMedia después de desmontar.
  await page.evaluate(() => {
    window.__gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((resolve) => {
        window.__grant = async () => resolve(await window.__gum({ audio: true }))
      })
  })
  await button("Iniciar Grabación").click()
  await page.getByText("Solicitando permiso al micrófono…", { exact: true }).waitFor()
  accept = true
  await button("Escribir consulta").click()
  accept = false
  await page.evaluate(() => window.__grant())
  await page.waitForTimeout(250)
  assert(await page.evaluate(() => window.__tracks.every((t) => t.readyState === "ended")))
  check("Permiso tardío tras cambiar modalidad: todos los tracks liberados")
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = window.__gum
  })
  await button("Grabar consulta").click()
  await button("Iniciar Grabación").click()
  await page.getByText("Grabando", { exact: true }).waitFor()
  await page.waitForTimeout(1100)
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" })
    document.dispatchEvent(new Event("visibilitychange"))
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" })
  })
  await page.getByText("La grabación se detuvo al ocultar", { exact: false }).waitFor()
  await page.getByText("Audio listo", { exact: true }).waitFor()
  assert(await page.evaluate(() => window.__tracks.every((t) => t.readyState === "ended")))
  check("Interrupción por visibilidad simulada: detiene captura y conserva fragmentos con advertencia")
  accept = true
  await button("Nueva grabación").click()
  accept = false
  await page.getByText("Grabando", { exact: true }).waitFor()
  await page.waitForTimeout(1100)
  await page.evaluate(() => window.__tracks.at(-1).dispatchEvent(new Event("ended")))
  await page.getByText("Se desconectó el micrófono.", { exact: false }).waitFor()
  await page.getByText("Audio listo", { exact: true }).waitFor()
  assert(await page.evaluate(() => window.__tracks.every((t) => t.readyState === "ended")))
  check("Interrupción ended simulada: captura detenida, audio disponible y advertencia")
  // Límites acelerados: MediaRecorder real, fragmento/ticks inyectados; no representa ocho horas físicas.
  await page.evaluate(() => {
    const NativeRecorder = MediaRecorder
    window.MediaRecorder = new Proxy(NativeRecorder, {
      construct(Target, args) {
        const instance = new Target(...args)
        window.__recorder = instance
        return instance
      },
    })
    const interval = window.setInterval
    window.setInterval = (fn, ms, ...args) => {
      if (ms === 1000) window.__tick = fn
      return interval(fn, ms, ...args)
    }
  })
  accept = true
  await button("Nueva grabación").click()
  accept = false
  await page.getByText("Grabando", { exact: true }).waitFor()
  await page.evaluate(() =>
    window.__recorder.ondataavailable({
      data: new Blob([new Uint8Array(4_000_001)], { type: "audio/webm" }),
    }),
  )
  await page.getByText("El audio supera 4 MB y no puede enviarse.", { exact: false }).waitFor()
  assert(await button("Reintentar transcripción").isDisabled())
  assert(await page.evaluate(() => window.__tracks.every((t) => t.readyState === "ended")))
  check(
    "Límite de tamaño por fragmento sintético: detiene captura, bloquea envío, conserva material y explica el límite",
  )
  accept = true
  await button("Nueva grabación").click()
  accept = false
  await page.getByText("Grabando", { exact: true }).waitFor()
  await page.waitForTimeout(1100)
  await page.evaluate(() => {
    for (let i = 0; i < 28800; i++) window.__tick()
  })
  await page.getByText("Se alcanzó el máximo de 8 horas", { exact: false }).waitFor()
  assert(await page.evaluate(() => window.__tracks.every((t) => t.readyState === "ended")))
  check(
    "Límite de duración con reloj acelerado: detiene captura y libera tracks (no prueba de ocho horas reales)",
  )
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent("pagehide", {persisted:true}))
    window.dispatchEvent(new PageTransitionEvent("pageshow", {persisted:true}))
  })
  await page.getByText("Listo para grabar", {exact:true}).waitFor()
  assert.equal(await button("Transcribir Audio").count(), 0)
  await button("Iniciar Grabación").click()
  await page.getByText("Grabando", {exact:true}).waitFor()
  check("pagehide/pageshow simulados descartan audio y permiten una captura nueva, sin recuperación prometida")
  await browser.close()
})().catch((error) => {
  console.error(
    "Falló UX-03:",
    error.message,
    error.stack?.split("\n").find((line) => line.includes("check-ux03.mjs:")),
  )
  process.exit(1)
})
