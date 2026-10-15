// Visual/keyboard checks and a declared question revision using local fixtures only.
import fs from "node:fs"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { load } from "./lib/load-ts.mjs"
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    "/home/mat/.npm/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs"
)
const f = JSON.parse(fs.readFileSync("/tmp/cu04-fixtures.json"))
const base = "http://127.0.0.1:3125",
  out = process.env.CARE_EVIDENCE_OUT || "docs/cuidador/evidence/cu-04/visual"
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox"],
})
const results = []
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 900 },
    serviceWorkers: "block",
  })
  await ctx.route("**/*", (r) =>
    ["127.0.0.1", "localhost"].includes(new URL(r.request().url()).hostname)
      ? r.continue()
      : r.abort(),
  )
  const p = await ctx.newPage()
  await p.goto(base + "/login?care=1")
  await p.getByLabel("Tu email", { exact: true }).fill(f.accounts.owner.email)
  await p
    .getByLabel("Contraseña", { exact: true })
    .fill(f.accounts.owner.password)
  await p.getByRole("button", { name: "Ingresar →", exact: true }).click()
  await p.waitForURL((u) => u.pathname != "/login")
  await p.goto(base + "/cuidado/" + f.circleA)
  const panel = p.getByRole("region", {
    name: "Preparar consulta",
    exact: true,
  })
  await panel.getByRole("button", { name: /^Versión 1 ·/ }).click()
  await panel
    .getByRole("heading", { name: "Versión 1 guardada", exact: true })
    .waitFor()
  await panel
    .getByLabel("Destinatario habilitado por administración", { exact: true })
    .selectOption(f.authorizationId)
  await panel
    .getByRole("button", { name: "Compartir en BataGris", exact: true })
    .click()
  const dialog = p.getByRole("dialog")
  await dialog.waitFor()
  const node = await dialog.elementHandle()
  await p.waitForTimeout(16000)
  assert(
    await node.evaluate((el) => el.isConnected),
    "Successful polling preserves the review dialog",
  )
  for (const width of [320, 390, 1440]) {
    await p.setViewportSize({ width, height: 900 })
    await p.addScriptTag({ path: "node_modules/axe-core/axe.min.js" })
    const violations = await p.evaluate(async () =>
      (
        await axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
        })
      ).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
    )
    assert.deepEqual(violations, [])
    assert(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      "Dialog has no horizontal overflow",
    )
    await dialog.evaluate((el) => (el.scrollTop = 0))
    await p.screenshot({ path: `${out}/share-${width}.png` })
    for (let i = 0; i < 20; i++) {
      await p.keyboard.press("Tab")
      assert(
        await dialog.evaluate((el) => el.contains(document.activeElement)),
        "Focus trapped within review",
      )
    }
    results.push({
      width,
      violations,
      overflow: false,
      keyboardFocusTrap: true,
    })
  }
  await p.keyboard.press("Escape")
  await dialog.waitFor({ state: "hidden" })
  assert(
    await panel
      .getByRole("button", { name: "Compartir en BataGris", exact: true })
      .evaluate((el) => el === document.activeElement),
    "Escape restores trigger focus",
  )
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: base,
  })
  await panel
    .getByRole("button", { name: "Copiar resumen", exact: true })
    .click()
  await panel.getByText("Resumen copiado.", { exact: true }).waitFor()
  const copied = await p.evaluate(() => navigator.clipboard.readText())
  const canonical = await (
    await ctx.request.get(
      `${base}/api/care/circles/${f.circleA}/summaries?id=${f.summaryId}&format=text`,
    )
  ).text()
  assert.equal(
    copied,
    canonical,
    "Native Chromium Clipboard API returns the authorized canonical text",
  )
  const { emptyNews } = load("lib/care/news.ts")
  const question =
    "Pregunta ficticia para comprobar historia de resolución " + randomUUID()
  const created = await ctx.request.post(
    `${base}/api/care/circles/${f.circleA}/news`,
    {
      data: {
        action: "create",
        operationId: randomUUID(),
        newsId: randomUUID(),
        expectedVersion: 0,
        reason: null,
        content: {
          ...emptyNews(),
          category: "question",
          questionState: "pending",
          text: question,
        },
      },
    },
  )
  assert.equal(created.status(), 200)
  const diary = p.getByRole("region", { name: "Novedades compartidas" })
  await diary.getByLabel("Categoría de filtro").selectOption("question")
  await diary
    .getByRole("button", { name: "Filtrar novedades", exact: true })
    .click()
  const card = diary.locator("article").filter({ hasText: question })
  await card.getByRole("button", { name: "Corregir", exact: true }).click()
  await diary
    .getByLabel("Estado declarado", { exact: true })
    .selectOption("resolved")
  await diary
    .getByLabel("Motivo del cambio", { exact: true })
    .fill("Resolución declarada para la prueba; no es respuesta médica")
  await diary
    .getByRole("button", { name: "Guardar novedad", exact: true })
    .click()
  await diary.getByText("Novedad guardada.", { exact: true }).waitFor()
  await card.getByRole("button", { name: "Historia", exact: true }).click()
  const history = diary.getByRole("region", { name: "Historia de la novedad" })
  await history
    .getByText("Pregunta · Resuelta según declaración familiar", {
      exact: true,
    })
    .waitFor()
  await history
    .getByText("Pregunta · Pregunta pendiente", { exact: true })
    .waitFor()
  assert.equal(await history.getByRole("heading", { level: 4 }).count(), 2)
  await p.setViewportSize({ width: 390, height: 900 })
  await history.scrollIntoViewIfNeeded()
  await p.screenshot({ path: out + "/question-history-390.png" })
  fs.writeFileSync(
    out + "/results.json",
    JSON.stringify(
      {
        results,
        pollPreservesDialog: true,
        escapeRestoresFocus: true,
        confirmedPublication: false,
        nativeClipboardMatches: true,
        questionStateHistory: true,
        environment:
          "Chromium emulation and axe; no physical device or screen reader",
      },
      null,
      2,
    ) + "\n",
  )
  console.log(
    "PASS Review dialog 320/390/1440, axe, focus trap, Escape, successful 15s poll; no publication performed",
  )
} finally {
  await browser.close()
}
