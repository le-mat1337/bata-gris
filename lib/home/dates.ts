/** La zona viene del dispositivo; las fechas DATE conservan su día calendario. */
export function isValidTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("es", { timeZone: value }).format(0)
    return true
  } catch {
    return false
  }
}
export function isCalendarDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + "T12:00:00Z")
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}
export function homeDay(now: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}
export function calendarLabel(day: string, long = false) {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: "UTC",
    ...(long
      ? { weekday: "long", day: "numeric", month: "long" }
      : { day: "numeric", month: "short", year: "numeric" }),
  }).format(new Date(day + "T12:00:00Z"))
}
export function consultationDate(
  value: string | null,
  today: string,
  timeZone: string,
) {
  if (!value) return "Fecha no registrada"
  const date = new Date(value)
  const day = homeDay(date, timeZone)
  if (day === today)
    return `Hoy, ${new Intl.DateTimeFormat("es-AR", { timeZone, hour12: false, hour: "2-digit", minute: "2-digit" }).format(date)}`
  const yesterday = new Date(today + "T12:00:00Z")
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  return day === yesterday.toISOString().slice(0, 10)
    ? "Ayer"
    : calendarLabel(day)
}
export const PENDING_STATUSES = [
  "draft",
  "summarized",
  "ai_generated",
  "transcribed",
]
export function consultationHref(id: string, status: string) {
  return `/consultations/${id}${["summarized", "ai_generated", "validated"].includes(status) ? "#resultado" : ""}`
}
