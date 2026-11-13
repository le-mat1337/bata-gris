import { IntlErrorCode, type IntlError } from "use-intl/core"

// Zona por defecto de next-intl: la del hospital piloto (lib/metrics/clinical.ts METRICS_ZONE). El cuidado sigue
// pasando su zona explícita en cada formato; esto solo evita advertencias y diferencias de hidratación.
export const DEFAULT_TIME_ZONE = "America/Argentina/Tucuman"

// Un mensaje faltante no rompe la pantalla: se ve la clave (fácil de detectar en el barrido en inglés) y se
// registra sin contenido clínico (solo el código y la ruta de la clave).
export function onIntlError(error: IntlError) {
  if (error.code === IntlErrorCode.ENVIRONMENT_FALLBACK) return
  console.error(`[i18n] ${error.code}: ${error.originalMessage ?? ""}`.slice(0, 300))
}
export function intlFallback({ namespace, key }: { namespace?: string; key: string }) {
  return namespace ? `${namespace}.${key}` : key
}
