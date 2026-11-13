/**
 * Rangos de fecha para el panel admin de uso (Sesión 15).
 *
 * Módulo PURO (sin "server-only", sin acceso a DB): lo comparten el server
 * component que arma los agregados y el client component del filtro. No contiene
 * datos clínicos ni PII: solo el dominio cerrado de rangos y su normalización.
 */

/** Opciones de rango disponibles en el filtro. `days: null` = "todo" (sin corte). `key` nombra su texto en
 * admin.usage.range.{long,short}.<key> (ADR-042): la pantalla lo traduce. */
export const USAGE_RANGE_OPTIONS = [
  { value: "7d", key: "days7", days: 7 },
  { value: "30d", key: "days30", days: 30 },
  { value: "90d", key: "days90", days: 90 },
  { value: "all", key: "all", days: null },
] as const

export type UsageRange = (typeof USAGE_RANGE_OPTIONS)[number]["value"]

/** Default seguro: cualquier rango inválido cae acá. */
export const DEFAULT_USAGE_RANGE: UsageRange = "30d"

const VALID_RANGES = new Set<string>(USAGE_RANGE_OPTIONS.map((o) => o.value))

/** Normaliza un valor arbitrario (query param) a un rango válido; default si no. */
export function normalizeUsageRange(value: string | string[] | undefined | null): UsageRange {
  const raw = Array.isArray(value) ? value[0] : value
  if (raw && VALID_RANGES.has(raw)) {
    return raw as UsageRange
  }
  return DEFAULT_USAGE_RANGE
}

/** Clave del texto del rango (admin.usage.range.{long,short}.<clave>). */
export function usageRangeKey(range: UsageRange) {
  return USAGE_RANGE_OPTIONS.find((o) => o.value === range)?.key ?? "all"
}

/**
 * Convierte un rango en filtros de fecha (ISO). `from` es el corte inferior
 * inclusive; `to` queda abierto (hasta ahora). `all` no aplica corte.
 */
export function rangeToFilters(range: UsageRange): { from?: string } {
  const option = USAGE_RANGE_OPTIONS.find((o) => o.value === range)
  if (!option || option.days === null) {
    return {}
  }
  const from = new Date(Date.now() - option.days * 24 * 60 * 60 * 1000).toISOString()
  return { from }
}
