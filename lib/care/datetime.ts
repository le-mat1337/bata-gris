// Shared display format for care timestamps. Server code (summary text/PDF) runs in UTC, so callers
// pass the reference zone; dateStyle/timeStyle keep "a. m./p. m." (toLocaleString("es-AR") alone
// renders a 12-hour clock without it). ICU versions differ in the non-breaking spaces they emit
// (U+00A0/U+202F), so they are normalized: screen (browser) and copy/PDF (server) must match.
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ")
export function careDateTime(value: string | null | undefined, zone?: string, locale = "es-AR"): string {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return plain(new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short", timeZone: zone }).format(date))
  } catch {
    return plain(new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }).format(date))
  }
}
