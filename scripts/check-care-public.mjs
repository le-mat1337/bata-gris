// Anonymous publication check. Cloud requires an explicit flag; no account or fixture writes.
import assert from "node:assert/strict"
import fs from "node:fs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const cloud = process.argv.includes("--cloud")
const base =
  process.env.CARE_PUBLIC_BASE || (cloud ? "https://batagris.vercel.app" : "http://127.0.0.1:3125")
const url = new URL(base)
assert.equal(url.origin, base, "Use an origin without path, credentials or query")
assert(
  cloud
    ? base === "https://batagris.vercel.app"
    : ["localhost", "127.0.0.1"].includes(url.hostname),
  "Remote checks require --cloud and the existing BataGris origin",
)
const output =
  process.env.CARE_PUBLIC_OUTPUT ||
  (cloud ? "docs/cuidador/evidence/cu-05/production" : "/tmp/cu05-public-local")
fs.mkdirSync(output, { recursive: true })
const id = "94000000-0000-4000-8000-000000000099"
const instructions = `/api/care/circles/${id}/instructions`
const followUp = `/api/care/circles/${id}/follow-up`
const news = `/api/care/circles/${id}/news`
const summaries = `/api/care/circles/${id}/summaries`
const assistance = `/api/care/circles/${id}/assistance`
const reminders = `/api/care/circles/${id}/reminders`
const coordination = `/api/care/circles/${id}/coordination`
const deliveries = `/api/care/circles/${id}/deliveries`
const medicalDeliveries = `/api/consultations/${id}/care-deliveries`
const medical = `/api/patients/${id}/care-summaries`
const recipients = `/api/admin/care/patients/${id}/recipients`
const results = [],
  errors = [],
  external = []
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 900 },
    serviceWorkers: "block",
  })
  await context.route("**/*", (r) => {
    if (new URL(r.request().url()).origin === base) return r.continue()
    external.push(new URL(r.request().url()).origin)
    return r.abort()
  })
  const page = await context.newPage()
  page.on("pageerror", (e) => errors.push(e.message))
  // Como el prototipo de la CEO, el cuidado empieza en la landing con la mascota.
  const landing = await page.goto(`${base}/login?care=1`)
  assert.equal(landing.status(), 200)
  assert.equal(new URL(page.url()).pathname, "/login/cuidado")
  await page.getByRole("heading", { name: /La app que cuida/ }).waitFor()
  assert(await page.locator('img[src="/care/brand/mascota.png"]').evaluate((img) => img.complete && img.naturalWidth > 0))
  results.push({ test: "care landing with mascot", status: "PASS" })
  // CU-13: manifest de cuidado, íconos del logo e imagen para compartir con URL absoluta.
  const head = await page.evaluate(() => ({
    manifest: document.querySelector('link[rel="manifest"]')?.getAttribute("href"),
    icon: document.querySelector('link[rel="icon"][type="image/png"]')?.getAttribute("href"),
    apple: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href"),
    og: document.querySelector('meta[property="og:image"]')?.getAttribute("content"),
  }))
  assert.equal(head.manifest, "/care.webmanifest")
  assert.match(head.icon ?? "", /^\/icon\.png/)
  assert.match(head.apple ?? "", /^\/apple-icon\.png/)
  assert.match(head.og ?? "", /^https?:\/\/[^/]+\/opengraph-image\.jpg/)
  results.push({ test: "care landing head: manifest, logo icons and share image", status: "PASS" })
  // La invitación es lo primero que ve una familia: también lleva el ícono del logo, aun con un enlace inválido.
  for (const route of ["/invite/care/enlace-invalido", "/reset-password/care/enlace-invalido"]) {
    await page.goto(base + route)
    const icons = await page.evaluate(() => ({
      icon: document.querySelector('link[rel="icon"][type="image/png"]')?.getAttribute("href"),
      apple: document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href"),
    }))
    assert.match(icons.icon ?? "", /^\/icon\.png/, `${route}: favicon viejo`)
    assert.match(icons.apple ?? "", /^\/apple-icon\.png/, `${route}: ícono de iPhone viejo`)
    results.push({ test: `logo icons on ${route}`, status: "PASS" })
  }
  const login = await page.goto(`${base}/login?care=1&modo=ingresar`)
  assert.equal(login.status(), 200)
  await page.getByRole("heading", { name: "Ingresá", exact: true }).waitFor()
  await page.getByLabel("Tu email", { exact: true }).waitFor()
  await page.getByLabel("Contraseña", { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert(
    await page.evaluate(
      // L9: fuentes de la guía de marca (next/font las sirve desde el propio sitio).
      () => document.fonts.check('400 16px "Nunito Sans"') && document.fonts.check("700 16px Montserrat"),
    ),
  )
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: `${output}/login-390.png`, fullPage: true })
  results.push({ test: "care login, local fonts and 390 px", status: "PASS" })
  for (const route of [
    "/api/care/session",
    "/api/care/profile",
    `/api/care/circles/${id}/items?kind=turno`,
    `/api/care/circles/${id}`,
    instructions,
    `${instructions}/${id}`,
    `${instructions}/operations/${id}`,
    `${instructions}/attachments/${id}`,
    followUp,
    `${followUp}?schedule=${id}&from=2026-10-14&to=2026-10-14`,
    `${followUp}?operation=${id}`,
    news,
    `${news}?id=${id}`,
    `${news}?operation=${id}`,
    summaries,
    `${summaries}?id=${id}&preview=true`,
    `${summaries}?operation=${id}`,
    `${summaries}?id=${id}&format=text`,
    `${summaries}?id=${id}&format=pdf`,
    assistance,
    `${assistance}?operation=${id}`,
    `${assistance}?target=instruction&entity=${id}`,
    `${assistance}?target=news&entity=${id}`,
    `${assistance}?target=follow&entity=${id}`,
    reminders,
    coordination,
    `${coordination}?schedule=${id}`,
    `${coordination}?operation=${id}`,
    deliveries,
    `${deliveries}?operation=${id}`,
    medicalDeliveries,
    `${medicalDeliveries}?operation=${id}`,
    medical,
    `${medical}?publication=${id}`,
    `${medical}?publication=${id}&format=text`,
    `${medical}?publication=${id}&format=pdf`,
    "/api/patients",
    "/api/scheduling",
  ]) {
    const response = await context.request.get(base + route, { maxRedirects: 0 })
    assert.equal(response.status(), 401, route)
    if (route.startsWith("/api/care/") || route.startsWith(medical) || route.startsWith(medicalDeliveries)) {
      assert.match(response.headers()["cache-control"], /no-store/)
      assert.match(response.headers()["cache-control"], /private/)
    }
    results.push({ test: `GET ${route}`, status: response.status() })
  }
  for (const route of [instructions, `${instructions}/attachments/${id}`, followUp, news, summaries, assistance, reminders, coordination, deliveries, medicalDeliveries, "/api/care/devices", `/api/care/reminders/${id}`, "/api/care/reminder-worker"]) {
    const response = await context.request.post(base + route, {
      data: {},
      headers: { origin: base },
      maxRedirects: 0,
    })
    assert.equal(response.status(), 401, route)
    assert.match(response.headers()["cache-control"], /no-store/)
    results.push({ test: `anonymous POST ${route}`, status: response.status(), dataWritten: false })
  }
  for (const [method, route] of [["put", assistance], ["delete", assistance], ["put", "/api/care/preferences"], ["put", reminders], ["put", "/api/care/devices"]]) {
    const response = await context.request[method](base + route, {
      data: {}, headers: { origin: base }, maxRedirects: 0,
    })
    assert.equal(response.status(), 401, route)
    assert.match(response.headers()["cache-control"], /private/)
    assert.match(response.headers()["cache-control"], /no-store/)
    results.push({ test: `anonymous ${method.toUpperCase()} ${route}`, status: response.status(), dataWritten: false })
  }
  for (const [route, type] of [["/care-sw.js", /javascript/], ["/care.webmanifest", /manifest\+json|application\/json/], ["/care/icon-192.png", /image\/png/], ["/care/icon-512.png", /image\/png/], ["/care/brand/favicon.png", /image\/png/], ["/care/brand/mascota.png", /image\/png/], ["/medico.webmanifest", /manifest\+json|application\/json/], ["/brand/icon-192.png", /image\/png/], ["/brand/maskable-512.png", /image\/png/], ["/icon.png", /image\/png/], ["/apple-icon.png", /image\/png/], ["/favicon.ico", /image\/(x-icon|vnd\.microsoft\.icon)/], ["/opengraph-image.jpg", /image\/jpeg/]]) {
    const response = await context.request.get(base + route, { maxRedirects: 0 })
    assert.equal(response.status(), 200, route)
    assert.match(response.headers()["content-type"], type)
    if (route === "/care-sw.js") assert.match(response.headers()["cache-control"], /no-store/)
    results.push({ test: `public static notification resource: ${route}`, status: response.status(), subscriptionCreated: false })
  }
  const noticePath = `/cuidado/avisos/${id}`
  const notice = await context.request.get(base + noticePath, { maxRedirects: 0 })
  assert.equal(notice.status(), 307)
  const noticeLogin = new URL(notice.headers().location, base)
  assert.equal(noticeLogin.pathname, "/login")
  assert.equal(noticeLogin.searchParams.get("next"), noticePath)
  results.push({ test: "notification opening requires login with bounded return", status: notice.status() })
  for (const method of ["get", "post"]) {
    const response = await context.request[method](base + recipients, {
      ...(method === "post" ? { data: {}, headers: { origin: base } } : {}),
      maxRedirects: 0,
    })
    assert.equal(response.status(), 404, `${method} admin recipient`)
    assert.match(response.headers()["cache-control"], /private/)
    assert.match(response.headers()["cache-control"], /no-store/)
    results.push({ test: `anonymous ${method.toUpperCase()} ${recipients}`, status: response.status(), dataWritten: false })
  }
  for (const route of ["/cuidado", `/cuidado/${id}`]) {
    const response = await context.request.get(base + route, { maxRedirects: 0 })
    assert.equal(response.status(), 307)
    const location = new URL(response.headers().location, base)
    assert.equal(location.pathname, "/login")
    assert.equal(location.searchParams.get("care"), "1")
    results.push({ test: `login required: ${route}`, status: response.status() })
  }
  const medicalPage = await context.request.get(`${base}/patients/${id}/care-summaries`, { maxRedirects: 0 })
  assert.equal(medicalPage.status(), 307)
  assert.equal(new URL(medicalPage.headers().location, base).pathname, "/login")
  assert.match(medicalPage.headers()["cache-control"], /no-store/)
  results.push({ test: "medical summary page requires login", status: medicalPage.status() })
  const deliveryPage = await context.request.get(`${base}/consultations/${id}/care-deliveries`, { maxRedirects: 0 })
  assert.equal(deliveryPage.status(), 307)
  assert.equal(new URL(deliveryPage.headers().location, base).pathname, "/login")
  assert.match(deliveryPage.headers()["cache-control"], /no-store/)
  results.push({ test: "medical delivery page requires login", status: deliveryPage.status() })
  assert.deepEqual(errors, [])
  assert.deepEqual(external, [])
  fs.writeFileSync(
    `${output}/results.json`,
    JSON.stringify(
      {
        base,
        at: new Date().toISOString(),
        mode: "anonymous publication smoke; no accounts, fixtures, memberships, clinical actions, files or messages created",
        results,
        browserErrors: errors,
        unexpectedExternalOrigins: external,
        limits:
          "Authenticated CU-01 through CU-08 workflows were tested locally, not against real Cloud accounts. No provider call, push registration, microphone capture or speech playback is attempted by this anonymous check.",
      },
      null,
      2,
    ) + "\n",
  )
  console.log(
    "PASS: ingreso, fuentes locales, portal/ficha protegidos; CU-01 a CU-08, coordinación, entregas, preferencias, dispositivos, worker y exportaciones sin sesión denegados; recursos estáticos de push y retorno autenticado acotado; administración 404, no-store, sin errores ni servicios externos.",
  )
} finally {
  await browser.close()
}
