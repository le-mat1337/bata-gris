import assert from "node:assert/strict"
import { load } from "./lib/load-ts.mjs"
const c = load("lib/care/follow-up.ts")
const esInstructions = load("lib/i18n/translator.ts").translator("es-AR", "careInstructions")
const base = {
  zone: "America/Argentina/Tucuman",
  start: "2024-02-29",
  end: null,
  mode: "daily",
  slots: [
    { label: "Mañana", time: null },
    { label: "Noche", time: null },
  ],
  weekdays: [],
  hours: null,
  anchor: null,
}
assert.equal(c.configProblem(base), null)
assert(c.configProblem({ ...base, start: "2025-02-29" }))
assert(c.configProblem({ ...base, slots: [] }))
assert(c.configProblem({ ...base, slots: [base.slots[0], base.slots[0]] }))
assert(c.configProblem({ ...base, mode: "interval" }))
assert.equal(
  c.configProblem({
    ...base,
    mode: "interval",
    slots: [],
    hours: 8,
    anchor: "2024-02-29T22:00:00-03:00",
  }),
  null,
)
assert.equal(
  c.dayInZone("America/Argentina/Tucuman", new Date("2024-03-01T01:00:00Z")),
  "2024-02-29",
)
assert.equal(c.shiftDay("2024-02-28", 1), "2024-02-29")
assert.equal(c.shiftDay("2024-12-31", 1), "2025-01-01")
const o = {
  key: "2024-02-29:1",
  date: "2024-02-29",
  label: "Mañana",
  at: null,
  anomaly: false,
  cancelled: false,
  version: 0,
  history: [],
}
assert.equal(c.occasionState(o, base.zone, new Date("2024-03-01T01:00:00Z"), esInstructions), "Pendiente")
assert.equal(c.occasionState(o, base.zone, new Date("2024-03-01T04:00:00Z"), esInstructions), "Sin registro")
assert.equal(
  c.occasionState(
    { ...o, history: [{ outcome: "not_done" }] },
    base.zone,
    new Date("2024-03-01T01:00:00Z"),
    esInstructions,
  ),
  "No realizada declarada",
)
assert.equal(c.occasionCounts([]).coverage, null)
assert.deepEqual(
  c.occasionCounts([o, { ...o, history: [{ outcome: "done" }] }, { ...o, cancelled: true }]),
  {
    applicable: 2,
    done: 1,
    notDone: 0,
    missing: 1,
    cancelled: 1,
    coverage: 50,
  },
)
assert(!c.followCommandSchema.safeParse({ action: "record", author: "fake" }).success)
assert(!c.scheduleConfigSchema.safeParse({ ...base, patient: "fake" }).success)
console.log("CU-03 contracts, calendar labels and missing-data indicators: PASS")
