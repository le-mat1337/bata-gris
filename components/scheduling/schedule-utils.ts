import type { ScheduleData } from "@/lib/scheduling/contracts"
export type Command = (kind: string, data: Record<string, unknown>) => Promise<boolean>
export type CalendarView = "day" | "week" | "month"
export type ScheduleTab = "calendar" | "reception" | "requests"
export function dayInZone(zone: string, date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}
export function localTime(value: string, zone: string) {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value))
}
export function nextDay(day: string, amount: number) {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + amount)
  return date.toISOString().slice(0, 10)
}
export function nextMonth(day: string, amount: number) {
  const date = new Date(`${day.slice(0, 7)}-01T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + amount)
  return date.toISOString().slice(0, 10)
}
export function weekStart(day: string) {
  return nextDay(day, -(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7)
}
export function rangeFor(day: string, view: CalendarView) {
  return view === "month"
    ? { start: weekStart(`${day.slice(0, 7)}-01`), days: 42 }
    : view === "week"
      ? { start: weekStart(day), days: 7 }
      : { start: day, days: 1 }
}
export function dateLabel(day: string, month = false) {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "UTC",
    ...(month ? {} : ({ weekday: "long", day: "numeric" } as const)),
    month: "long",
    year: "numeric",
  }).format(new Date(`${day}T12:00:00Z`))
}
export const stateTone: Record<string, string> = {
  scheduled: "schedule-status-programmed",
  waiting: "schedule-status-waiting",
  in_progress: "schedule-status-active",
  attended: "schedule-status-done",
  absent: "schedule-status-muted",
  left: "schedule-status-muted",
  cancelled: "schedule-status-muted",
}
// Presentation only. The database remains authoritative when reserving.
export function availabilityAt(data: ScheduleData, doctor: string, day: string, time: string) {
  const exceptions = data.exceptions.filter(
    (e) =>
      e.doctor_id === doctor &&
      e.day === day &&
      time >= e.start_time.slice(0, 5) &&
      time < e.end_time.slice(0, 5),
  )
  const block = exceptions.find((e) => e.kind === "blocked")
  if (block) return { available: false, reason: block.reason }
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay()
  const available =
    !data.rules.some((r) => r.doctor_id === doctor) ||
    exceptions.some((e) => e.kind === "open") ||
    data.rules.some(
      (r) =>
        r.doctor_id === doctor &&
        r.weekday === weekday &&
        r.valid_from <= day &&
        (!r.valid_until || day <= r.valid_until) &&
        time >= r.start_time.slice(0, 5) &&
        time < r.end_time.slice(0, 5),
    )
  return { available, reason: available ? "Horario disponible" : "Fuera de disponibilidad" }
}
