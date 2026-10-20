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
// Calendar days (YYYY-MM-DD) carry no instant: shown as day/month/year and never shifted by a zone.
export function careDate(day: string | null | undefined): string {
  if (!day) return ""
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day.split("-").reverse().join("/") : day
}
// Ends a sentence once: «2:25 p. m.» already carries the period (OBS-04 «p. m..»).
export const sentence = (text: string) => (text.endsWith(".") ? text : `${text}.`)
