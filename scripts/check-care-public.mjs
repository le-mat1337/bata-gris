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
  (cloud ? "docs/cuidador/evidence/cu-03/production" : "/tmp/cu03-public-local")
fs.mkdirSync(output, { recursive: true })
const id = "94000000-0000-4000-8000-000000000099"
const instructions = `/api/care/circles/${id}/instructions`
const followUp = `/api/care/circles/${id}/follow-up`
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
  const login = await page.goto(`${base}/login?care=1`)
  assert.equal(login.status(), 200)
  await page.getByRole("heading", { name: "Ingresá", exact: true }).waitFor()
  await page.getByLabel("Tu email", { exact: true }).waitFor()
  await page.getByLabel("Contraseña", { exact: true }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert(
    await page.evaluate(
      () => document.fonts.check("400 16px CareDM") && document.fonts.check("700 16px CareSyne"),
    ),
  )
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.screenshot({ path: `${output}/login-390.png`, fullPage: true })
  results.push({ test: "care login, local fonts and 390 px", status: "PASS" })
  for (const route of [
    "/api/care/session",
    `/api/care/circles/${id}`,
    instructions,
    `${instructions}/${id}`,
    `${instructions}/operations/${id}`,
    `${instructions}/attachments/${id}`,
    followUp,
    `${followUp}?schedule=${id}&from=2026-10-14&to=2026-10-14`,
    `${followUp}?operation=${id}`,
    "/api/patients",
    "/api/scheduling",
  ]) {
    const response = await context.request.get(base + route, { maxRedirects: 0 })
    assert.equal(response.status(), 401, route)
    if (route.startsWith("/api/care/")) {
      assert.match(response.headers()["cache-control"], /no-store/)
      assert.match(response.headers()["cache-control"], /private/)
    }
    results.push({ test: `GET ${route}`, status: response.status() })
  }
  for (const route of [instructions, `${instructions}/attachments/${id}`, followUp]) {
    const response = await context.request.post(base + route, {
      data: {},
      headers: { origin: base },
      maxRedirects: 0,
    })
    assert.equal(response.status(), 401, route)
    assert.match(response.headers()["cache-control"], /no-store/)
    results.push({ test: `anonymous POST ${route}`, status: response.status(), dataWritten: false })
  }
  for (const route of ["/cuidado", `/cuidado/${id}`]) {
    const response = await context.request.get(base + route, { maxRedirects: 0 })
    assert.equal(response.status(), 307)
    const location = new URL(response.headers().location, base)
    assert.equal(location.pathname, "/login")
    assert.equal(location.searchParams.get("care"), "1")
    results.push({ test: `login required: ${route}`, status: response.status() })
  }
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
          "Authenticated CU-01/CU-02/CU-03 workflows, concurrent declarations and real attachments were tested locally, not against real Cloud accounts.",
      },
      null,
      2,
    ) + "\n",
  )
  console.log(
    "PASS: ingreso público, fuentes locales, portal protegido y GET/POST de CU-02/CU-03 sin sesión denegados; no-store, sin errores de navegador ni servicios externos.",
  )
} finally {
  await browser.close()
}
