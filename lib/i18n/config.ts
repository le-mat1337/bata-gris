// Idiomas de la interfaz (ADR-042). es-AR es el idioma fuente: todo texto nace en español rioplatense y
// tiene su par en en-US. Los ids completos (con región) sirven igual para Intl, la base y el payload push.
export const LOCALES = ["es-AR", "en-US"] as const
export type AppLocale = (typeof LOCALES)[number]
export const DEFAULT_LOCALE: AppLocale = "es-AR"
// Cookie del navegador (la escribe el selector o un enlace con ?lang=) y cabecera interna que fija el proxy
// en cada pedido. La cabecera que mande el cliente se pisa siempre: nunca decide el idioma por su cuenta.
export const LOCALE_COOKIE = "bg-locale"
export const LOCALE_HEADER = "x-bg-locale"
export const LOCALE_PARAM = "lang"
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365

export function isLocale(value: unknown): value is AppLocale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value)
}

// Acepta también la forma corta («en», «es») y variantes regionales («en-GB», «es-MX») de un enlace o cookie vieja.
export function toLocale(value: unknown): AppLocale | null {
  if (typeof value !== "string" || !value) return null
  if (isLocale(value)) return value
  const base = value.trim().toLowerCase().split(/[-_]/)[0]
  return base === "en" ? "en-US" : base === "es" ? "es-AR" : null
}

// Negociación mínima de Accept-Language con pesos q: el primer idioma admitido con mayor peso gana.
export function negotiate(header: string | null | undefined): AppLocale | null {
  if (!header) return null
  const ranked = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().split(";")
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="))
      const weight = q ? Number(q.slice(2)) : 1
      return { tag: tag.trim(), weight: Number.isFinite(weight) ? weight : 0, index }
    })
    .filter((entry) => entry.tag && entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
  for (const entry of ranked) {
    const locale = toLocale(entry.tag)
    if (locale) return locale
  }
  return null
}

// Idioma corto que guardan la consulta por voz y los perfiles de IA.
export type ContentLanguage = "es" | "en"
export const contentLanguage = (locale: AppLocale): ContentLanguage => (locale === "en-US" ? "en" : "es")
export const localeOfLanguage = (language: string | null | undefined): AppLocale =>
  language === "en" ? "en-US" : "es-AR"

// Orden de resolución (decisión del usuario, 13/11/2026: sin prefijo en la URL):
// - con sesión: preferencia de la cuenta (app_metadata.ui_locale) → cookie → es-AR. Nunca el navegador: así el
//   idioma no cambia según el equipo y las pruebas en español no dependen del LANG de la máquina.
// - sin sesión: ?lang= → cookie → Accept-Language (en Vercel, o con I18N_ACCEPT_LANGUAGE=1; se apaga con =0)
//   → es-AR. La landing se indexa solo en español: el inglés lleva noindex y los buscadores no mandan idioma.
export function resolveLocale(input: {
  account?: unknown
  param?: string | null
  cookie?: string | null
  acceptLanguage?: string | null
  signedIn: boolean
  allowNegotiation: boolean
}): AppLocale {
  if (input.signedIn) return toLocale(input.account) ?? toLocale(input.cookie) ?? DEFAULT_LOCALE
  return (
    toLocale(input.param) ??
    toLocale(input.cookie) ??
    (input.allowNegotiation ? negotiate(input.acceptLanguage) : null) ??
    DEFAULT_LOCALE
  )
}
