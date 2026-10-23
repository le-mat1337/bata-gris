import { shiftDay, type metricsPeriod } from "./clinical"

/** «1 al 31 de octubre de 2026», «1 de septiembre al 22 de octubre de 2026» o «todo el historial». */
export function periodWords(period: ReturnType<typeof metricsPeriod>) {
  if (!period.start || !period.end) return "todo el historial"
  const last = shiftDay(period.end, -1)
  const fmt = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-AR", { timeZone: "UTC", ...opts }).format(new Date(`${d}T12:00:00Z`))
  if (period.start === last) return fmt(last, { day: "numeric", month: "long", year: "numeric" })
  if (period.start.slice(0, 7) === last.slice(0, 7)) return `${fmt(period.start, { day: "numeric" })} al ${fmt(last, { day: "numeric", month: "long", year: "numeric" })}`
  if (period.start.slice(0, 4) === last.slice(0, 4))
    return `${fmt(period.start, { day: "numeric", month: "long" })} al ${fmt(last, { day: "numeric", month: "long", year: "numeric" })}`
  return `${fmt(period.start, { day: "numeric", month: "long", year: "numeric" })} al ${fmt(last, { day: "numeric", month: "long", year: "numeric" })}`
}
