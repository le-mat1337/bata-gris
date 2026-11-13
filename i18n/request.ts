import { getRequestConfig } from "next-intl/server"
import { cookies, headers } from "next/headers"
import { MESSAGES } from "@/messages"
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_HEADER, toLocale } from "@/lib/i18n/config"
import { DEFAULT_TIME_ZONE, intlFallback, onIntlError } from "@/lib/i18n/messages-core"

// Sin enrutamiento por idioma (decisión del 13/11/2026): el proxy resuelve el idioma y lo deja en una cabecera
// interna. La cookie queda de respaldo para rutas que el proxy no toca.
export default getRequestConfig(async () => {
  const fromHeader = toLocale((await headers()).get(LOCALE_HEADER))
  const locale = fromHeader ?? toLocale((await cookies()).get(LOCALE_COOKIE)?.value) ?? DEFAULT_LOCALE
  return {
    locale,
    messages: MESSAGES[locale],
    timeZone: DEFAULT_TIME_ZONE,
    onError: onIntlError,
    getMessageFallback: intlFallback,
  }
})
