import type { AppLocale } from "@/lib/i18n/config"
import { formatDateTime } from "@/lib/i18n/format"

// Fechas de la consulta en palabras (ADR-042). En es-AR producen el mismo texto que los formatos anteriores
// (reloj de 24 h); en en-US, el reloj de 12 h con AM/PM de la guía de estilo. La zona no cambia.
export const HOSPITAL_ZONE = "America/Argentina/Tucuman"

const clock = (locale: AppLocale): Intl.DateTimeFormatOptions =>
  locale === "es-AR" ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : { hour: "numeric", minute: "2-digit" }

/** «22 de octubre de 2026, 03:20» · «October 22, 2026 at 3:20 AM», en la zona del hospital. */
export const momentText = (locale: AppLocale, value: string) =>
  formatDateTime(locale, value, { timeZone: HOSPITAL_ZONE, day: "numeric", month: "long", year: "numeric", ...clock(locale) })

/** «22 de octubre de 2026»: un día de calendario (YYYY-MM-DD) no corre por zona; un instante, en la zona del hospital. */
export function dayText(locale: AppLocale, value: string) {
  const calendar = /^\d{4}-\d{2}-\d{2}$/.test(value)
  return formatDateTime(locale, calendar ? `${value}T12:00:00Z` : value, {
    timeZone: calendar ? "UTC" : HOSPITAL_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  })
}

/** «22 de octubre, 03:20» · «October 22 at 3:20 AM», en la zona del dispositivo (vencimiento del audio). */
export const untilText = (locale: AppLocale, value: string) =>
  formatDateTime(locale, value, { day: "numeric", month: "long", ...clock(locale) })
