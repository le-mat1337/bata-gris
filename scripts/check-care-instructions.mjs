import assert from "node:assert/strict"
import fs from "node:fs"
import sharp from "sharp"
import { PDFDocument } from "pdf-lib"
import { load } from "./lib/load-ts.mjs"
const c = load("lib/care/instructions.ts"),
  a = load("lib/care/attachment-validation.ts")
const esInstructions = load("lib/i18n/translator.ts").translator("es-AR", "careInstructions")
const { careRequestOriginAllowed } = load("lib/care/request-origin.ts")
assert(
  careRequestOriginAllowed(
    "http://localhost:3125/api",
    new Headers({
      host: "127.0.0.1:3125",
      origin: "http://127.0.0.1:3125",
      "sec-fetch-site": "same-origin",
    }),
  ),
)
assert(
  !careRequestOriginAllowed(
    "http://localhost:3125/api",
    new Headers({ host: "127.0.0.1:3125", origin: "https://evil.invalid" }),
  ),
)
assert(
  !careRequestOriginAllowed(
    "http://localhost:3125/api",
    new Headers({ "sec-fetch-site": "cross-site" }),
  ),
)
const id = "96000000-0000-4000-8000-000000000001"
const content = c.emptyContent("medication")
content.medication.name = "Ficticio"
const cmd = {
  operationId: id,
  instructionId: id,
  expectedVersion: 0,
  action: "create",
  reviewed: true,
  content,
  attachmentId: null,
  reason: null,
}
assert(c.instructionCommandSchema.safeParse(cmd).success)
assert.equal(c.commandProblem(cmd), null)
assert(c.missingInformation(content, esInstructions).includes("fecha de indicación"))
for (const extra of [
  { origin: "professional" },
  { consultationId: id },
  { reviewer: id },
  { circleId: id },
  { createdAt: new Date().toISOString() },
])
  assert(!c.instructionCommandSchema.safeParse({ ...cmd, ...extra }).success)
assert(!c.instructionCommandSchema.safeParse({ ...cmd, reviewed: false }).success)
assert(!c.instructionCommandSchema.safeParse({ ...cmd, expectedVersion: -1 }).success)
assert(
  !c.instructionContentSchema.safeParse({
    ...content,
    medication: { ...content.medication, frequency: "daily_task" },
  }).success,
)
assert.equal(c.validDate("2024-02-29"), true)
for (const v of ["2025-02-29", "2026-04-31", "2026-1-1", "1899-01-01", "2200-01-01"])
  assert(!c.validDate(v), v)
assert.equal(c.endFromDays("2024-02-28", 3), "2024-03-01")
assert.equal(c.endFromDays("2026-12-31", 1), "2026-12-31")
assert.equal(c.daysBetween("2026-10-14", "2026-10-23"), 10)
content.medication = {
  ...content.medication,
  startDate: "2026-10-14",
  endDate: "2026-10-23",
  durationDays: 10,
  durationBasis: "days",
  frequency: "twice_daily",
}
assert.equal(c.commandProblem(cmd), null)
assert(c.regimen(content, esInstructions).includes("2 veces por día"))
assert(!c.regimen(content, esInstructions).includes("12"))
content.medication.endDate = "2026-10-24"
assert(c.commandProblem(cmd))
content.medication = {
  ...content.medication,
  startDate: null,
  endDate: "2026-10-23",
  durationDays: null,
  durationBasis: "end",
}
assert.equal(c.commandProblem(cmd), null)
const literal = "  <script>window.bad=true</script>\nSin separar automáticamente.  "
const general = { ...c.emptyContent("general"), receivedText: literal }
assert.equal(c.instructionContentSchema.parse(general).receivedText, literal)
assert.equal(c.contentProblem(general), null)
assert(
  c.commandProblem({
    ...cmd,
    action: "suspend",
    expectedVersion: 1,
    content: null,
    reason: "",
  }),
)
assert.equal(
  c.commandProblem({
    ...cmd,
    action: "suspend",
    expectedVersion: 1,
    content: null,
    reason: "Declaración ficticia",
  }),
  null,
)
const pdf = await PDFDocument.create()
pdf.addPage()
const bytes = await pdf.save()
assert.equal((await a.validateAttachment(bytes, "application/pdf")).length, 64)
for (const format of ["png", "jpeg"]) {
  const image = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#f0ecf7" },
  })
    [format]()
    .toBuffer()
  assert.equal((await a.validateAttachment(image, `image/${format}`)).length, 64)
  await assert.rejects(a.validateAttachment(image, format === "png" ? "image/jpeg" : "image/png"))
  await assert.rejects(a.validateAttachment(image.subarray(0, 24), `image/${format}`))
}
for (const bytes of [
  Buffer.alloc(0),
  Buffer.from("<script>alert(1)</script>"),
  Buffer.from("%PDF-1.4\n%%EOF"),
  Buffer.alloc(c.MAX_ATTACHMENT_BYTES + 1),
])
  await assert.rejects(a.validateAttachment(bytes, "application/pdf"))
pdf.addJavaScript("bad", 'app.alert("test")')
await assert.rejects(a.validateAttachment(await pdf.save(), "application/pdf"))
await assert.rejects(a.validateAttachment(bytes, "text/html"))
const code =
  fs.readFileSync("components/care/instruction-editor.tsx", "utf8") +
  fs.readFileSync("components/care/proto/use-instructions.ts", "utf8")
assert(!/localStorage|sessionStorage|indexedDB|dangerouslySetInnerHTML/.test(code))
console.log(
  "PASS CU-02: contratos estrictos, fechas de calendario, desconocidos, semántica de frecuencia, transcripción literal y decodificación JPEG/PNG/PDF; rechazo de archivo falso/truncado/activo/grande.",
)
