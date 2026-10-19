// Shared display format for care timestamps. Server code (summary text/PDF) runs in UTC, so callers
// pass the reference zone; dateStyle/timeStyle keep "a. m./p. m." (toLocaleString("es-AR") alone
// renders a 12-hour clock without it).
export function careDateTime(value: string | null | undefined, zone?: string, locale = "es-AR"): string {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: zone }).format(date)
  } catch {
    return new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(date)
  }
}
