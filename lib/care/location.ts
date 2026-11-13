// CU-10: Red, Para vos y recursos de apoyo según dónde vive la persona (país y ciudad de su perfil).
// El contenido vive en lib/care/content/*.json para editarlo sin tocar código (ver su README).
import recursos from "./content/recursos_apoyo.json"
import red from "./content/red_ejemplo.json"
import { DEFAULT_LOCALE, type AppLocale } from "@/lib/i18n/config"

export type Lugar = { pais?: string | null; ciudad?: string | null }
// i18n-ignore: claves internas de normalización, no se muestran
const ALIAS: Record<string, string> = { caba: "buenos aires", "capital federal": "buenos aires", "ciudad autonoma de buenos aires": "buenos aires", cdmx: "ciudad de mexico", df: "ciudad de mexico" }
export function normalizarLugar(texto: string | null | undefined) {
  const n = (texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim()
  return ALIAS[n] ?? n
}
/** Algo de un lugar es «de acá» si es online («*»), de todo el país, o de la misma ciudad. */
export function coincideLugar(item: Lugar, donde: Lugar) {
  if (item.pais === "*") return true
  if (!normalizarLugar(donde.pais) || normalizarLugar(item.pais) !== normalizarLugar(donde.pais)) return false
  return !normalizarLugar(item.ciudad) || !normalizarLugar(donde.ciudad) || normalizarLugar(item.ciudad) === normalizarLugar(donde.ciudad)
}
const cercania = (item: Lugar, donde: Lugar) =>
  normalizarLugar(item.pais) === normalizarLugar(donde.pais) && normalizarLugar(donde.pais) ? (normalizarLugar(item.ciudad) && normalizarLugar(item.ciudad) === normalizarLugar(donde.ciudad) ? 0 : 1) : 2
/** Primero la misma ciudad, después el mismo país, después el resto (orden estable). */
export const porCercania = <T extends Lugar>(items: T[], donde: Lugar) => items.map((item, i) => ({ item, i })).sort((a, b) => cercania(a.item, donde) - cercania(b.item, donde) || a.i - b.i).map((x) => x.item)
/** «Buenos Aires, Argentina». Con `locale`, el país en ese idioma (nombrePais); sin él, tal cual se guardó. */
export const lugarTexto = (donde: Lugar, locale?: AppLocale) =>
  [donde.ciudad?.trim(), locale && donde.pais ? nombrePais(locale, donde.pais.trim()) : donde.pais?.trim()].filter(Boolean).join(", ")

// ADR-042: el país del registro se guarda con su nombre en español (lo usan PAIS_MONEDA y recursos_apoyo.json). Para
// mostrarlo en otro idioma se pasa por su código ISO y Intl.DisplayNames; lo que no está en la lista (texto libre,
// «Otro») se muestra tal cual.
export const PAIS_ISO: Record<string, string> = {
  Argentina: "AR", Bolivia: "BO", Brasil: "BR", Chile: "CL", Colombia: "CO", "Costa Rica": "CR", Cuba: "CU", Ecuador: "EC",
  "El Salvador": "SV", Guatemala: "GT", Honduras: "HN", México: "MX", Nicaragua: "NI", Panamá: "PA", Paraguay: "PY", Perú: "PE",
  "Puerto Rico": "PR", "República Dominicana": "DO", Uruguay: "UY", Venezuela: "VE", España: "ES", "Estados Unidos": "US",
}
export function nombrePais(locale: AppLocale, pais: string): string {
  const iso = PAIS_ISO[pais]
  if (locale === DEFAULT_LOCALE || !iso) return pais
  try {
    return new Intl.DisplayNames(locale, { type: "region" }).of(iso) ?? pais
  } catch {
    return pais
  }
}

type Linea = { nombre: string; numero: string; detalle: string; verificado: boolean; fuente: string }
type Recursos = { pais: string | null; emergencia: { nombre: string; numero: string } | null; lineas: Linea[] }
/** Recursos de apoyo del país: la emergencia siempre y solo las líneas verificadas. */
export function recursosDe(pais: string | null | undefined): Recursos {
  const clave = Object.keys(recursos.paises).find((p) => normalizarLugar(p) === normalizarLugar(pais))
  if (!clave) return { pais: null, emergencia: null, lineas: [] }
  const data = recursos.paises[clave as keyof typeof recursos.paises]
  return { pais: clave, emergencia: data.emergencia, lineas: (data.lineas as Linea[]).filter((l) => l.verificado) }
}
export const redEjemplo = red
