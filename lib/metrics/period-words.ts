import { shiftDay, type metricsPeriod } from "./clinical"
import type { AppLocale } from "@/lib/i18n/config"
import { formatDateTime } from "@/lib/i18n/format"
import type { Translator } from "@/lib/i18n/types"

/** Día, mes y año de un día de calendario, cada uno en el idioma pedido («1», «octubre», «2026»). */
function dayParts(locale: AppLocale, day: string) {
  const at = `${day}T12:00:00Z`
  const part = (options: Intl.DateTimeFormatOptions) => formatDateTime(locale, at, { timeZone: "UTC", ...options })
  return { day: part({ day: "numeric" }), month: part({ month: "long" }), year: part({ year: "numeric" }) }
}

/**
 * «1 al 31 de octubre de 2026», «1 de septiembre al 22 de octubre de 2026» o «todo el historial»; en inglés
 * «October 1–31, 2026». Cada idioma ordena las piezas en su mensaje (metrics.period.*).
 */
export function periodWords(period: ReturnType<typeof metricsPeriod>, t: Translator<"metrics">, locale: AppLocale) {
  if (!period.start || !period.end) return t("period.all")
  const last = shiftDay(period.end, -1)
  const start = dayParts(locale, period.start),
    end = dayParts(locale, last)
  const values = {
    startDay: start.day,
    startMonth: start.month,
    startYear: start.year,
    endDay: end.day,
    endMonth: end.month,
    endYear: end.year,
  }
  if (period.start === last) return t("period.day", values)
  if (period.start.slice(0, 7) === last.slice(0, 7)) return t("period.sameMonth", values)
  if (period.start.slice(0, 4) === last.slice(0, 4)) return t("period.sameYear", values)
  return t("period.range", values)
}
