import { createTranslator } from "use-intl/core"
import { MESSAGES, type Namespace } from "@/messages"
import type { AppLocale } from "./config"
import { DEFAULT_TIME_ZONE, intlFallback, onIntlError } from "./messages-core"

// Traductor puro, sin pedido HTTP: correos, PDF, workers y scripts de prueba (load-ts.mjs). Dentro de un
// pedido de Next conviene getTranslations() de next-intl/server, que toma el idioma resuelto por el proxy.
export function translator<const NS extends Namespace>(locale: AppLocale, namespace: NS) {
  return createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace,
    timeZone: DEFAULT_TIME_ZONE,
    onError: onIntlError,
    getMessageFallback: intlFallback,
  })
}
// Sin espacio de nombres: claves completas «ns.clave» (errores que viajan como clave desde lib/).
export function fullTranslator(locale: AppLocale) {
  return createTranslator({
    locale,
    messages: MESSAGES[locale],
    timeZone: DEFAULT_TIME_ZONE,
    onError: onIntlError,
    getMessageFallback: intlFallback,
  })
}
