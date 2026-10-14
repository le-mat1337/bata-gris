import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const { newsCommandSchema, emptyNews } = load("lib/care/news.ts")
const { periodDates, summaryCommandSchema, recipientCommandSchema } = load(
  "lib/care/summaries.ts",
)
const id = "b4000000-0000-4000-8000-000000000001"
const command = {
  operationId: id,
  newsId: id,
  action: "create",
  expectedVersion: 0,
  content: { ...emptyNews(), text: "Literal <script>texto</script>" },
  reason: null,
}
assert(newsCommandSchema.safeParse(command).success)
for (const field of ["actor", "circleId", "createdAt", "owner"])
  assert(!newsCommandSchema.safeParse({ ...command, [field]: id }).success)
assert(
  !newsCommandSchema.safeParse({
    ...command,
    content: { ...command.content, text: "a".repeat(4001) },
  }).success,
)
assert(
  !newsCommandSchema.safeParse({
    ...command,
    content: { ...command.content, intensity: "urgent" },
  }).success,
)
for (const [now, days] of [
  ["2023-03-15", 28],
  ["2024-03-15", 29],
  ["2024-05-15", 30],
  ["2024-02-15", 31],
]) {
  const p = periodDates("previous_month", "UTC", new Date(now + "T12:00:00Z"))
  assert.equal((Date.parse(p.to) - Date.parse(p.from)) / 86400000 + 1, days)
}
assert.deepEqual(
  periodDates(
    "seven",
    "America/Argentina/Tucuman",
    new Date("2024-03-01T01:00:00Z"),
  ),
  { from: "2024-02-23", to: "2024-02-29" },
)
assert.deepEqual(
  periodDates("thirty", "UTC", new Date("2024-03-01T12:00:00Z")),
  { from: "2024-02-01", to: "2024-03-01" },
)
const preview = {
  action: "preview",
  operationId: id,
  id,
  period: {
    preset: "seven",
    from: null,
    to: null,
    zone: "UTC",
    olderQuestions: true,
  },
}
assert(summaryCommandSchema.safeParse(preview).success)
assert(
  !summaryCommandSchema.safeParse({ ...preview, now: "2024-01-01" }).success,
)
assert(
  !summaryCommandSchema.safeParse({
    ...preview,
    document: { counts: { done: 99 } },
  }).success,
)
const save = {
  action: "save",
  operationId: id,
  id,
  previewId: id,
  selected: [],
  previousId: null,
  reviewed: true,
}
assert(summaryCommandSchema.safeParse(save).success)
assert(!summaryCommandSchema.safeParse({ ...save, reviewed: false }).success)
assert(
  !summaryCommandSchema.safeParse({ ...save, selected: Array(501).fill(id) })
    .success,
)
assert(
  !recipientCommandSchema.safeParse({
    operationId: id,
    id,
    doctorId: id,
    expectedVersion: 0,
    action: "authorize",
    actor: id,
  }).success,
)
console.log(
  "CU-04 strict contracts, inert text, no browser clock/document/actor, inclusive presets and calendar months: PASS",
)
