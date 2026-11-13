// CU-10: Escala de sobrecarga del cuidador (Zarit Burden Interview, 22 ítems de 0 a 4; total 0–88).
// Ítems, cortes y textos viven en lib/care/content/ para cambiarlos sin tocar código (ver su README).
// Es orientativa: no diagnostica ni reemplaza una evaluación profesional.
// ADR-042: los textos de pantalla tienen un archivo por idioma (zarit.es.json, zarit.en.json). Los 22 ítems y sus
// opciones son texto licenciado: en inglés se usan solo cuando zarit_items.en.json trae la versión oficial completa;
// mientras tanto la pantalla en inglés muestra los ítems y las opciones en español (decisión del usuario, 13/11/2026).
import { z } from "zod"
import type { AppLocale, ContentLanguage } from "@/lib/i18n/config"
import type { MessageKey } from "@/lib/i18n/server"
import scoring from "./content/zarit_scoring.json"
import items from "./content/zarit_items.es.json"
import itemsEn from "./content/zarit_items.en.json"
import textos from "./content/zarit.es.json"
import textosEn from "./content/zarit.en.json"

export type Banda = { desde: number; hasta: number; nivel: string; etiqueta: string; color: "verde" | "amarillo" | "naranja" | "rojo"; mensaje: "sin_sobrecarga" | "leve" | "intensa"; repetirMeses: number }
type Perfil = { nombre: string; cita: string; bandas: Banda[] }
export const PERFILES = scoring.perfiles as Record<string, Perfil>
export const PERFIL_IDS = Object.keys(PERFILES) as [string, ...string[]]
export const PERFIL_ACTIVO: string = scoring.activo
export const TOTAL_ITEMS = 22

// Textos de pantalla por idioma. Las opciones de respuesta no están acá: son parte del instrumento licenciado.
export type ZaritTextos = Omit<typeof textos, "opciones">
type PerfilEn = { nombre: string; cita: string; niveles: Record<string, string> }
const TEXTOS_EN: ZaritTextos & { perfiles: Record<string, PerfilEn> } = textosEn
export const textosZarit = (locale: AppLocale): ZaritTextos => (locale === "en-US" ? TEXTOS_EN : textos)

// Perfiles de corte con el nombre, la cita y las etiquetas de nivel en el idioma de la pantalla. Los cortes, colores
// y claves son los mismos: el nivel guardado sigue siendo la clave del perfil (care_burden_level no cambia).
const PERFILES_EN: Record<string, Perfil> = Object.fromEntries(
  Object.entries(PERFILES).map(([id, p]) => {
    const en = TEXTOS_EN.perfiles[id]
    return [id, en ? { nombre: en.nombre, cita: en.cita, bandas: p.bandas.map((b) => ({ ...b, etiqueta: en.niveles[b.nivel] ?? b.etiqueta })) } : p]
  }),
)
export const perfilesZarit = (locale: AppLocale) => (locale === "en-US" ? PERFILES_EN : PERFILES)

type Item = { id: number; texto: string; area: string }
type Opcion = { valor: number; texto: string }
// `traduccionPropia`: la versión en inglés es una traducción de Bata Gris de la española, no la oficial; la pantalla
// lo aclara y usa los cortes de la versión de la que sale (`perfil` del archivo).
export type InstrumentoZarit = { idioma: ContentLanguage; items: Item[]; opciones: Opcion[]; perfil: string; traduccionPropia?: boolean }
type VersionIngles = { items: Item[]; opciones: Opcion[]; perfil?: string; traduccionPropia?: boolean }
// La versión inglesa cuenta solo si es completa: licencia registrada, 22 ítems con id 1 a 22 en orden y las cinco
// opciones de 0 a 4. Si falta algo, no se mezcla: se usa la española entera.
const licenciado = z
  .object({
    licencia: z.string().trim().min(1),
    opciones: z.array(z.object({ valor: z.number().int(), texto: z.string().trim().min(1) }).passthrough()).length(5),
    items: z.array(z.object({ id: z.number().int(), texto: z.string().trim().min(1), area: z.string() }).passthrough()).length(TOTAL_ITEMS),
  })
  .passthrough()
  .refine((v) => v.items.every((it, i) => it.id === i + 1) && v.opciones.every((o, i) => o.valor === i))
export function versionLicenciada(raw: unknown): VersionIngles | null {
  const parsed = licenciado.safeParse(raw)
  if (!parsed.success) return null
  const { items, opciones, perfil, traduccionPropia } = parsed.data as typeof parsed.data & { perfil?: unknown; traduccionPropia?: unknown }
  return {
    items,
    opciones,
    perfil: typeof perfil === "string" && PERFILES[perfil] ? perfil : undefined,
    traduccionPropia: traduccionPropia === true,
  }
}
const ESPANOL: InstrumentoZarit = { idioma: "es", items: items.items, opciones: textos.opciones, perfil: PERFIL_ACTIVO }
/** Instrumento para el idioma de la pantalla. En inglés, con una versión inglesa completa cargada, los cortes son
 *  los que indica el archivo (una traducción de la española usa los españoles); si no indica, los del criterio
 *  original de Zarit (si el archivo de cortes lo tiene). Sin versión inglesa, el instrumento español completo. */
export function elegirInstrumento(locale: AppLocale, ingles: VersionIngles | null): InstrumentoZarit {
  if (locale !== "en-US" || !ingles) return ESPANOL
  const perfil = ingles.perfil ?? (PERFILES.zarit_original ? "zarit_original" : PERFIL_ACTIVO)
  return { idioma: "en", items: ingles.items, opciones: ingles.opciones, perfil, traduccionPropia: ingles.traduccionPropia === true }
}
const INGLES = versionLicenciada(itemsEn)
export const instrumentoZarit = (locale: AppLocale) => elegirInstrumento(locale, INGLES)

const valida = (r: unknown): r is number[] => Array.isArray(r) && r.length === TOTAL_ITEMS && r.every((x) => Number.isInteger(x) && x >= 0 && x <= 4)
/** Total, nivel, color y clave de mensaje. Error si no son 22 respuestas enteras de 0 a 4. */
export function calcularZarit(respuestas: unknown, perfil: string = PERFIL_ACTIVO) {
  const p = PERFILES[perfil]
  if (!p) throw new Error(`No existe el perfil de corte «${perfil}».`) // i18n-ignore: error interno de configuración, no se muestra
  if (!valida(respuestas)) throw new Error("Se necesitan exactamente 22 respuestas enteras entre 0 y 4.") // i18n-ignore: error interno, la pantalla valida antes
  const total = respuestas.reduce((a, b) => a + b, 0)
  const b = p.bandas.find((x) => total >= x.desde && total <= x.hasta)
  if (!b) throw new Error(`El perfil «${perfil}» no cubre el puntaje ${total}.`) // i18n-ignore: error interno de configuración, no se muestra
  return { total, nivel: b.nivel, color: b.color, mensajeClave: b.mensaje }
}
export const banda = (perfil: string, nivel: string, locale: AppLocale = "es-AR") => perfilesZarit(locale)[perfil]?.bandas.find((b) => b.nivel === nivel) ?? null
export const textoCon = (t: string, valores: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_, k) => String(valores[k] ?? ""))

const respuestas = z.array(z.number().int().min(0).max(4)).length(TOTAL_ITEMS)
export const burdenWriteSchema = z.object({ id: z.string().uuid(), respuestas, perfil: z.enum(PERFIL_IDS), consentimiento: z.literal(true) }).strict()
export type BurdenWrite = z.infer<typeof burdenWriteSchema>
export const burdenItemSchema = z.object({ id: z.string().uuid(), takenAt: z.string(), answers: respuestas, total: z.number().int().min(0).max(88), level: z.string(), profile: z.string() }).strict()
export type BurdenItem = z.infer<typeof burdenItemSchema>
export const burdenListSchema = z.object({ status: z.literal(200), items: z.array(burdenItemSchema) }).strict()
// Código de la RPC → clave del mensaje; se traduce en careFailure con el idioma del pedido (ADR-042).
export const burdenMessages: Record<string, MessageKey> = {
  unavailable: "careWellbeing.errors.personalSpaceUnavailable",
  invalid: "careWellbeing.burden.errors.invalid",
  consent_required: "careWellbeing.errors.consentRequired",
  identity_used: "careWellbeing.burden.errors.identityUsed",
  volume_limit: "careWellbeing.burden.errors.volumeLimit",
}

/** Fecha (AAAA-MM-DD, en la zona indicada) en que toca repetir la escala, N meses después. */
export function proximaEvaluacion(takenAt: string, meses: number, zona: string) {
  const local = new Date(takenAt).toLocaleDateString("en-CA", { timeZone: zona })
  const [y, m, d] = local.split("-").map(Number)
  const destino = new Date(Date.UTC(y, m - 1 + meses, 1))
  const ultimo = new Date(Date.UTC(destino.getUTCFullYear(), destino.getUTCMonth() + 1, 0)).getUTCDate()
  destino.setUTCDate(Math.min(d, ultimo))
  return destino.toISOString().slice(0, 10)
}
