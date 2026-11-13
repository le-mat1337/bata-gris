// ADR-042: contenido configurable de lib/care/content/ en el idioma de la pantalla. Los archivos *.en.json traen solo
// lo que se lee; números, fuentes, verificación, lugares y orden salen siempre del archivo en español, así una
// traducción nunca agrega ni cambia un teléfono. Los recursos dependen del país del perfil, no del idioma (CU-00).
import type { AppLocale } from "@/lib/i18n/config"
import { nombrePais, recursosDe, redEjemplo } from "../location"
import recursosEs from "./recursos_apoyo.json"
import recursosEn from "./recursos_apoyo.en.json"
import redEn from "./red_ejemplo.en.json"

type PaisEs = { emergencia: { nombre: string; numero: string }; lineas: { numero: string }[] }
type PaisEn = { emergencia: { nombre: string }; lineas: { nombre: string; detalle: string }[] }
const ES = recursosEs.paises as Record<string, PaisEs>
const EN = recursosEn.paises as Record<string, PaisEn>

/** Recursos de apoyo del país (solo líneas verificadas) con nombre del país, del servicio y de cada línea en el
 *  idioma de la pantalla. `pais` sigue siendo la clave en español; `paisNombre` es para mostrar. */
export function recursosApoyo(pais: string | null | undefined, locale: AppLocale) {
  const r = recursosDe(pais)
  const en = locale === "en-US" && r.pais && Object.hasOwn(EN, r.pais) ? EN[r.pais] : null
  const paisNombre = r.pais && nombrePais(locale, r.pais)
  if (!en || !r.pais) return { ...r, paisNombre }
  const lineasEs = ES[r.pais].lineas
  return {
    ...r,
    paisNombre,
    emergencia: r.emergencia && { ...r.emergencia, nombre: en.emergencia.nombre },
    // Cada línea se ubica por su número en el archivo en español: la traducción va en la misma posición.
    lineas: r.lineas.map((l) => {
      const o = en.lineas[lineasEs.findIndex((x) => x.numero === l.numero)]
      return o ? { ...l, nombre: o.nombre, detalle: o.detalle } : l
    }),
  }
}

type Lista = "publicaciones" | "encuentros" | "eventos"
const RED_EN = redEn as unknown as Record<Lista, Record<string, Record<string, string>>>
const traducir = <T extends { id: string }>(lista: Lista, items: T[]): T[] =>
  items.map((item) => (Object.hasOwn(RED_EN[lista], item.id) ? { ...item, ...RED_EN[lista][item.id] } : item))
const RED_INGLES = {
  ...redEjemplo,
  publicaciones: traducir("publicaciones", redEjemplo.publicaciones),
  encuentros: traducir("encuentros", redEjemplo.encuentros),
  eventos: traducir("eventos", redEjemplo.eventos),
}
/** Contenido de ejemplo de la Red y de Para vos en el idioma de la pantalla. */
export const redDeEjemplo = (locale: AppLocale) => (locale === "en-US" ? RED_INGLES : redEjemplo)
