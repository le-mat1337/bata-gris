import { DEFAULT_LOCALE, type AppLocale } from "@/lib/i18n/config"
import { formatDateTime } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"

/** La zona viene del dispositivo; las fechas DATE conservan su día calendario. */
export function isValidTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0)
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
/** «24 sept 2026» / «Sep 24, 2026»; con `long`, «jueves, 24 de septiembre» / «Thursday, September 24». */
export function calendarLabel(day: string, long = false, locale: AppLocale = DEFAULT_LOCALE) {
  return formatDateTime(locale, day + "T12:00:00Z", {
    timeZone: "UTC",
    ...(long
      ? { weekday: "long", day: "numeric", month: "long" }
      : { day: "numeric", month: "short", year: "numeric" }),
  })
}

// Hora corta de la consulta: 24 h en es-AR («09:30»), 12 h en en-US («9:30 AM»).
const clock = (locale: AppLocale): Intl.DateTimeFormatOptions =>
  locale === "es-AR" ? { hour12: false, hour: "2-digit", minute: "2-digit" } : { hour: "numeric", minute: "2-digit" }

/**
 * Cuándo fue una consulta, como código (ADR-042): «hoy» con la hora, «ayer», otro día o sin fecha.
 * La pantalla arma el texto con su idioma (staffShell.dates.consultation o una frase propia).
 */
export type ConsultationMoment =
  | { moment: "unknown" }
  | { moment: "today"; time: string }
  | { moment: "yesterday" }
  | { moment: "day"; date: string }
export function consultationMoment(
  value: string | null,
  today: string,
  timeZone: string,
  locale: AppLocale = DEFAULT_LOCALE,
): ConsultationMoment {
  if (!value) return { moment: "unknown" }
  const date = new Date(value)
  const day = homeDay(date, timeZone)
  if (day === today) return { moment: "today", time: formatDateTime(locale, date, { timeZone, ...clock(locale) }) }
  const yesterday = new Date(today + "T12:00:00Z")
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  return day === yesterday.toISOString().slice(0, 10)
    ? { moment: "yesterday" }
    : { moment: "day", date: calendarLabel(day, false, locale) }
}
/** Valores ICU de un momento: `{moment, select, today {…{time}} yesterday {…} unknown {…} other {…{date}}}`. */
export function momentValues(moment: ConsultationMoment) {
  return {
    moment: moment.moment,
    time: moment.moment === "today" ? moment.time : "",
    date: moment.moment === "day" ? moment.date : "",
  }
}
/**
 * «Hoy, 09:30», «Ayer», «24 sept 2026» o «Fecha no registrada» en el idioma de `t`.
 * Sin `t` devuelve el texto es-AR de siempre: respaldo mientras los tramos patients y consultations pasan
 * su traductor (ADR-042). Se quita cuando todas las llamadas lo reciban.
 */
export function consultationDate(
  value: string | null,
  today: string,
  timeZone: string,
  t?: Translator<"staffShell">,
  locale: AppLocale = DEFAULT_LOCALE,
) {
  const moment = consultationMoment(value, today, timeZone, t ? locale : DEFAULT_LOCALE)
  if (t) return t("dates.consultation", momentValues(moment))
  switch (moment.moment) {
    case "today":
      return `Hoy, ${moment.time}` // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
    case "yesterday":
      return "Ayer" // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
    case "unknown":
      return "Fecha no registrada" // i18n-ignore: respaldo es-AR sin traductor (ver arriba)
    default:
      return moment.date
  }
}
export const PENDING_STATUSES = ["draft"]
export function consultationHref(id: string) {
  return `/consultations/${id}`
}
