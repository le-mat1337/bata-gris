/**
 * Rangos de fecha para el panel admin de uso (Sesión 15).
 *
 * Módulo PURO (sin "server-only", sin acceso a DB): lo comparten el server
 * component que arma los agregados y el client component del filtro. No contiene
 * datos clínicos ni PII: solo el dominio cerrado de rangos y su normalización.
 */

/** Opciones de rango disponibles en el filtro. `days: null` = "todo" (sin corte). */
export const USAGE_RANGE_OPTIONS = [
  { value: "7d", label: "Últimos 7 días", days: 7 },
  { value: "30d", label: "Últimos 30 días", days: 30 },
  { value: "90d", label: "Últimos 90 días", days: 90 },
  { value: "all", label: "Todo", days: null },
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

/** Etiqueta humana del rango (para mostrar el rango activo). */
export function usageRangeLabel(range: UsageRange): string {
  return USAGE_RANGE_OPTIONS.find((o) => o.value === range)?.label ?? range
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
