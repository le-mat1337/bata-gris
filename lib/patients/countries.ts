import countries from "i18n-iso-countries"
import es from "i18n-iso-countries/langs/es.json"
countries.registerLocale(es)
export const COUNTRIES = Object.entries(countries.getNames("es"))
  .map(([code, name]) => ({ code, name }))
  .sort((a, b) => a.name.localeCompare(b.name, "es"))
export const countryName = (code?: string | null) =>
  COUNTRIES.find((c) => c.code === code)?.name || code || "No informado"
export const isCountry = (code: string) => COUNTRIES.some((c) => c.code === code)
export const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
