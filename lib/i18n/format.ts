import type { AppLocale } from "./config"

// Formatos de fecha, número y lista con idioma explícito (ADR-042). Reemplazan los "es-AR" fijos: el mismo
// helper sirve en el navegador (useFormat) y en el servidor (PDF, correos), donde el idioma llega por parámetro.
// ICU emite espacios duros distintos según la versión (U+00A0/U+202F): se normalizan para que pantalla, copia y
// PDF coincidan (misma regla que lib/care/datetime.ts).
export const plain = (text: string) => text.replace(/[  ]/g, " ")

function safeDate(value: Date | string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateTime(
  locale: AppLocale,
  value: Date | string | number | null | undefined,
  options: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" },
) {
  const date = safeDate(value)
  if (!date) return typeof value === "string" ? value : ""
  try {
    return plain(new Intl.DateTimeFormat(locale, options).format(date))
  } catch {
    // Zona inválida guardada en un perfil viejo: mismo formato sin zona.
    const rest = { ...options }
    delete rest.timeZone
    return plain(new Intl.DateTimeFormat(locale, rest).format(date))
  }
}

// Días de calendario (YYYY-MM-DD): no tienen instante, se muestran sin correr por zona. En español queda
// dd/mm/aaaa como hasta ahora; en inglés el estilo medio («Nov 13, 2026») evita el 03/04 ambiguo entre países.
export function formatDay(locale: AppLocale, day: string | null | undefined) {
  if (!day) return ""
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day
  if (locale === "es-AR") return day.split("-").reverse().join("/")
  const [y, m, d] = day.split("-").map(Number)
  return plain(new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(Date.UTC(y, m - 1, d)))
}

export function formatNumber(locale: AppLocale, value: number, options?: Intl.NumberFormatOptions) {
  return plain(new Intl.NumberFormat(locale, options).format(value))
}

export function formatList(locale: AppLocale, items: string[], type: Intl.ListFormatType = "conjunction") {
  return new Intl.ListFormat(locale, { style: "long", type }).format(items)
}

// Nombres de días (0 = domingo, como Date.getDay) y de meses (0 = enero), en el largo pedido.
export function weekdayNames(locale: AppLocale, width: "long" | "short" | "narrow" = "long") {
  const format = new Intl.DateTimeFormat(locale, { weekday: width, timeZone: "UTC" })
  // 2023-01-01 fue domingo.
  return Array.from({ length: 7 }, (_, i) => plain(format.format(Date.UTC(2023, 0, 1 + i))))
}
export function monthNames(locale: AppLocale, width: "long" | "short" = "long") {
  const format = new Intl.DateTimeFormat(locale, { month: width, timeZone: "UTC" })
  return Array.from({ length: 12 }, (_, i) => plain(format.format(Date.UTC(2023, i, 1))))
}

export const collator = (locale: AppLocale) => new Intl.Collator(locale, { sensitivity: "base" })

// Mayúscula inicial respetando el idioma («miércoles» → «Miércoles»).
export const capitalize = (locale: AppLocale, text: string) =>
  text ? text.charAt(0).toLocaleUpperCase(locale) + text.slice(1) : text
