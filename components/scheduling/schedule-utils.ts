import type { ScheduleData } from "@/lib/scheduling/contracts"
import type { AppLocale } from "@/lib/i18n/config"
// Solo importaciones de tipos: scripts/check-calendar-unit.mjs carga este archivo directo con Node.
export type Command = (kind: string, data: Record<string, unknown>) => Promise<boolean>
export type CalendarView = "day" | "week" | "month"
export type ScheduleTab = "calendar" | "reception" | "requests"
// ICU emite espacios duros distintos según la versión: se normalizan como en lib/i18n/format.ts (servidor y navegador).
const plain = (text: string) => text.replace(/[  ]/g, " ")
export function dayInZone(zone: string, date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}
/** «HH:MM» de 24 h en la zona del hospital: la clave que comparan la agenda y la base. No es texto de pantalla. */
export function localTime(value: string, zone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value))
}
/** Hora para mostrar: «09:00» en es-AR (24 h), «9:00 AM» en en-US (12 h). */
export function displayTime(value: string, zone: string, locale: AppLocale) {
  return plain(
    new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      ...(locale === "es-AR" ? ({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" } as const) : { hour: "numeric", minute: "2-digit" }),
    }).format(new Date(value)),
  )
}
/** «HH:MM» guardado (regla, excepción, horario libre) para mostrar: igual en es-AR, «9:30 AM» en en-US. */
export function clockLabel(time: string, locale: AppLocale) {
  const match = /^(\d{2}):(\d{2})/.exec(time)
  if (!match) return time
  if (locale === "es-AR") return time.slice(0, 5)
  return plain(
    new Intl.DateTimeFormat(locale, { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(
      Date.UTC(2000, 0, 1, Number(match[1]), Number(match[2])),
    ),
  )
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
// La semana de la agenda empieza el lunes en los dos idiomas: rangos, vista semanal, mes y selector coinciden.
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
const calendarDay = (day: string, locale: AppLocale, options: Intl.DateTimeFormatOptions) =>
  plain(new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options }).format(new Date(`${day}T12:00:00Z`)))
/** «jueves 1 de octubre de 2026» / «Thursday, October 1, 2026»; con `month`, «octubre de 2026» / «October 2026». */
export function dateLabel(day: string, locale: AppLocale, month = false) {
  const text = calendarDay(day, locale, {
    ...(month ? {} : ({ weekday: "long", day: "numeric" } as const)),
    month: "long",
    year: "numeric",
  })
  // En español se quita la coma después del día de la semana; en inglés la lleva.
  return locale === "es-AR" ? text.replace(",", "") : text
}
/** «jueves 22 de octubre» / «Thursday, October 22»: la fecha corta del día elegido (la pantalla agrega «Hoy»). */
export function shortDayLabel(day: string, locale: AppLocale) {
  const text = calendarDay(day, locale, { weekday: "long", day: "numeric", month: "long" })
  return locale === "es-AR" ? text.replace(",", "") : text
}
/** «1 de enero de 1986» / «January 1, 1986». */
export function dayWords(day: string, locale: AppLocale) {
  return calendarDay(day, locale, { day: "numeric", month: "long", year: "numeric" })
}
/** Extremos del título de la semana para schedule.agenda.weekRange: «19» al «25 de octubre de 2026» / «October 19» – «25, 2026». */
export function weekRangeParts(day: string, locale: AppLocale) {
  const start = rangeFor(day, "week").start
  const end = nextDay(start, 6)
  const sameMonth = start.slice(0, 7) === end.slice(0, 7)
  if (locale === "es-AR")
    return {
      start: calendarDay(start, locale, sameMonth ? { day: "numeric" } : { day: "numeric", month: "long" }),
      end: calendarDay(end, locale, { day: "numeric", month: "long", year: "numeric" }),
    }
  const sameYear = start.slice(0, 4) === end.slice(0, 4)
  return {
    start: calendarDay(start, locale, sameYear ? { month: "long", day: "numeric" } : { month: "long", day: "numeric", year: "numeric" }),
    // Intl no tiene «día y año» sin mes («25, 2026»): se arma con sus dos partes.
    end: sameMonth
      ? `${calendarDay(end, locale, { day: "numeric" })}, ${calendarDay(end, locale, { year: "numeric" })}`
      : calendarDay(end, locale, { month: "long", day: "numeric", year: "numeric" }),
  }
}
/**
 * Disponibilidad de un horario (solo presentación; la base decide al reservar). `reason` es el motivo escrito del
 * bloqueo, si lo hay; si no, la pantalla muestra su texto de disponible / fuera de disponibilidad.
 */
export function availabilityAt(data: ScheduleData, doctor: string, day: string, time: string): { available: boolean; reason?: string } {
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
  return { available }
}
/** Plazo de un control como código: la pantalla arma «Vence hoy», «Faltan 5 días»… con schedule.requests.due. */
export function dueLabel(due: string, today: string): {
  kind: "overdue" | "today" | "tomorrow" | "remaining"
  days: number
  tone: "neutral" | "warning" | "danger"
} {
  const days = Math.round((Date.parse(`${due}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000)
  if (days < 0) return { kind: "overdue", days: -days, tone: "danger" }
  if (days === 0) return { kind: "today", days, tone: "warning" }
  if (days === 1) return { kind: "tomorrow", days, tone: "warning" }
  return { kind: "remaining", days, tone: days <= 3 ? "warning" : "neutral" }
}
