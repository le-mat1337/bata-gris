import assert from "node:assert/strict"
import {
  dayInZone,
  nextDay,
  nextMonth,
  weekStart,
  rangeFor,
  availabilityAt,
  localTime,
} from "../components/scheduling/schedule-utils.ts"
const zone = "America/Argentina/Tucuman"
assert.equal(dayInZone(zone, new Date("2026-10-01T02:30:00Z")), "2026-09-30")
assert.equal(localTime("2026-10-01T12:00:00Z", zone), "09:00")
assert.equal(nextDay("2026-12-31", 1), "2027-01-01")
assert.equal(nextMonth("2026-01-31", 1), "2026-02-01")
assert.equal(weekStart("2026-10-04"), "2026-09-28")
assert.deepEqual(rangeFor("2026-10-01", "month"), { start: "2026-09-28", days: 42 })
assert.deepEqual(rangeFor("2026-10-01", "week"), { start: "2026-09-28", days: 7 })
const data = {
  rules: [
    {
      doctor_id: "a",
      weekday: 4,
      start_time: "09:00:00",
      end_time: "17:00:00",
      valid_from: "2026-01-01",
      valid_until: null,
    },
  ],
  exceptions: [],
}
assert.equal(availabilityAt(data, "a", "2026-10-01", "09:00").available, true)
assert.equal(availabilityAt(data, "a", "2026-10-01", "17:00").available, false)
assert.equal(availabilityAt(data, "b", "2026-10-01", "10:00").available, true)
assert.equal(availabilityAt(data, "b", "2026-10-04", "00:00").available, true)
assert.equal(availabilityAt(data, "a", "2026-10-02", "10:00").available, false)
assert.equal(availabilityAt(data, "a", "2025-12-31", "10:00").available, false)
data.exceptions.push({
  doctor_id: "a",
  day: "2026-10-01",
  start_time: "10:00:00",
  end_time: "11:00:00",
  kind: "blocked",
  reason: "Ausencia",
})
assert.equal(availabilityAt(data, "a", "2026-10-01", "10:30").reason, "Ausencia")
data.exceptions.push({
  doctor_id: "a",
  day: "2026-10-01",
  start_time: "10:00:00",
  end_time: "18:00:00",
  kind: "open",
})
assert.equal(availabilityAt(data, "a", "2026-10-01", "10:30").available, false)
assert.equal(availabilityAt(data, "a", "2026-10-01", "17:30").available, true)
console.log("Calendario: límites de fecha, zona horaria, semana/mes y prioridad de bloqueos OK")
