import countries from "i18n-iso-countries"
import es from "i18n-iso-countries/langs/es.json"
import en from "i18n-iso-countries/langs/en.json"
import type { AppLocale } from "@/lib/i18n/config"
import { collator } from "@/lib/i18n/format"
countries.registerLocale(es)
countries.registerLocale(en)

// Se guarda el código ISO; el nombre se muestra en el idioma de la pantalla (ADR-042).
const LANGUAGE: Record<AppLocale, string> = { "es-AR": "es", "en-US": "en" }
// En inglés el nombre oficial de estos códigos es largo o se aleja del uso común en EE. UU.
// («United States of America», «Taiwan, Province of China»): se usa la forma corta del catálogo.
const SHORT_EN = new Set(["US", "RU", "IR", "TW", "CZ", "MK", "PS", "TZ", "CI"])
const CODES = Object.keys(countries.getNames("es"))
const KNOWN = new Set(CODES)

export const isCountry = (code: string) => KNOWN.has(code)
export function countryName(code?: string | null, locale: AppLocale = "es-AR") {
  if (!code) return ""
  const language = LANGUAGE[locale]
  const name = countries.getName(code, language, { select: language === "en" && SHORT_EN.has(code) ? "alias" : "official" })
  return name || code
}

const OPTIONS = new Map<AppLocale, { code: string; name: string }[]>()
/** Catálogo de países ordenado alfabéticamente en el idioma pedido. */
export function countryOptions(locale: AppLocale = "es-AR") {
  let list = OPTIONS.get(locale)
  if (!list) {
    const order = collator(locale)
    list = CODES.map((code) => ({ code, name: countryName(code, locale) })).sort((a, b) => order.compare(a.name, b.name))
    OPTIONS.set(locale, list)
  }
  return list
}
export const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
