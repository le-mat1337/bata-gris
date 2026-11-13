// Presentación de datos del paciente en la interfaz (rework L2). El dato guardado no cambia.
// Las funciones reciben el idioma (ADR-042); sin él, muestran español como hasta ahora.
import { countryName } from "@/lib/patients/countries"
import { documentTypeLabel } from "@/lib/patients/presentation"
import { spanishText, type PatientText } from "@/lib/patients/text"
import { DEFAULT_LOCALE, type AppLocale } from "@/lib/i18n/config"
import { formatDateTime } from "@/lib/i18n/format"

type DocumentFields = { dni?: string | null; document_type?: string | null; document_country?: string | null }
const HOSPITAL_ZONE = "America/Argentina/Tucuman"

/** «DNI 30.123.456»; otros documentos y países se muestran como se guardaron. Sin tipo conocido (undefined) se asume DNI, como en Inicio. */
export function patientDocument(p: DocumentFields, { t, locale }: PatientText = spanishText()) {
  if (!p.dni) return t("document.notRecorded")
  const type = p.document_type === undefined ? "dni" : p.document_type
  const label = documentTypeLabel(type, t)
  const argentine = type === "dni" && (!p.document_country || p.document_country === "AR")
  // El DNI se escribe con puntos de miles en cualquier idioma: es el formato del documento, no un número.
  const number = argentine && /^\d{7,8}$/.test(p.dni) ? p.dni.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : p.dni
  const country = p.document_country && p.document_country !== "AR" ? ` · ${countryName(p.document_country, locale)}` : ""
  return `${label} ${number}${country}`
}

/** El documento se guarda sin puntos: una búsqueda numérica los quita para que «30.123» encuentre «30123456». */
export function searchQuery(query: string) {
  return /^[\d.\s-]+$/.test(query.trim()) ? query.replace(/[.\s-]/g, "") : query
}

/** Fecha de calendario en palabras: «1 de enero de 1986» · «January 1, 1986». */
export function dayInWords(day: string, locale: AppLocale = DEFAULT_LOCALE) {
  return formatDateTime(locale, new Date(day + "T12:00:00Z"), { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })
}

/** Opciones de hora: 24 h en español (como hasta ahora) y 12 h con AM/PM en inglés de EE. UU. */
export function clockOptions(locale: AppLocale, spanish: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions {
  return locale === "en-US" ? { hour: "numeric", minute: "2-digit" } : spanish
}

/**
 * «Iniciada hoy, 23:35», «Confirmada ayer», «Iniciada el 21 oct 2026» a partir de consultationDate (lib/home/dates).
 * @deprecated Compara el texto en español: usar whenText, que parte de la fecha y traduce.
 */
export function whenLabel(prefix: string, relative: string) {
  if (/^Hoy/.test(relative)) return `${prefix} ${relative.replace(/^Hoy/, "hoy")}`
  if (relative === "Ayer") return `${prefix} ayer`
  if (relative === "Fecha no registrada") return relative
  return `${prefix} el ${relative}`
}

/** Día de una consulta respecto de hoy en la zona del dispositivo (misma regla que consultationDate de lib/home/dates). */
export type ConsultationMoment =
  | { kind: "unknown" }
  | { kind: "today"; time: string }
  | { kind: "yesterday" }
  | { kind: "day"; date: string }
export function consultationMoment(
  value: string | null,
  today: string,
  timeZone: string,
  locale: AppLocale = DEFAULT_LOCALE,
): ConsultationMoment {
  if (!value) return { kind: "unknown" }
  const date = new Date(value)
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date)
  if (day === today)
    return { kind: "today", time: formatDateTime(locale, date, { timeZone, ...clockOptions(locale, { hour12: false, hour: "2-digit", minute: "2-digit" }) }) }
  const yesterday = new Date(today + "T12:00:00Z")
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  if (day === yesterday.toISOString().slice(0, 10)) return { kind: "yesterday" }
  return {
    kind: "day",
    date: formatDateTime(locale, new Date(day + "T12:00:00Z"), { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }),
  }
}
/** «Hoy, 23:35», «Ayer», «22 de oct de 2026» o «Fecha no registrada». */
export function consultationWhen(value: string | null, today: string, timeZone: string, { t, locale }: PatientText = spanishText()) {
  const moment = consultationMoment(value, today, timeZone, locale)
  if (moment.kind === "unknown") return t("when.unknown")
  if (moment.kind === "today") return t("when.today", { time: moment.time })
  if (moment.kind === "yesterday") return t("when.yesterday")
  return moment.date
}
/** «Iniciada hoy, 23:35» o «Confirmada el 22 de oct de 2026»: reemplaza a whenLabel sin comparar texto. */
export function whenText(
  action: "started" | "confirmed",
  value: string | null,
  today: string,
  timeZone: string,
  { t, locale }: PatientText = spanishText(),
) {
  const moment = consultationMoment(value, today, timeZone, locale)
  if (moment.kind === "unknown") return t("when.unknown")
  if (moment.kind === "today") return t("when.actionToday", { action, time: moment.time })
  if (moment.kind === "yesterday") return t("when.actionYesterday", { action })
  return t("when.actionDay", { action, date: moment.date })
}

/** Fecha y hora en palabras en la zona del hospital: «22 de octubre de 2026, 03:20» · «October 22, 2026 at 3:20 AM». */
export function momentInWords(value: string, locale: AppLocale = DEFAULT_LOCALE) {
  return formatDateTime(locale, value, {
    timeZone: HOSPITAL_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
    ...clockOptions(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
  })
}

/** «hoy a las 15:05», «mañana a las 15:05», «ayer a las 18:20» o «22 de octubre de 2026, 15:05», en la zona del hospital. */
export function relativeMoment(value: string, now = new Date(), { t, locale }: PatientText = spanishText()) {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: HOSPITAL_ZONE }).format(d)
  const time = formatDateTime(locale, value, {
    timeZone: HOSPITAL_ZONE,
    ...clockOptions(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
  })
  const diff = Math.round((Date.parse(`${day(new Date(value))}T12:00:00Z`) - Date.parse(`${day(now)}T12:00:00Z`)) / 86400000)
  if (diff === 0) return t("moment.today", { time })
  if (diff === 1) return t("moment.tomorrow", { time })
  if (diff === -1) return t("moment.yesterday", { time })
  return momentInWords(value, locale)
}
