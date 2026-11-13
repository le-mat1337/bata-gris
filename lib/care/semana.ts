// C2 (minuta UX del 29/10, ADR-038): check-in semanal «¿Cómo fue tu semana?» de la cuidadora. Cinco respuestas de
// 20 puntos cada una dan un puntaje de bienestar de 0 a 100. Es orientativo: no mide la salud ni evalúa cómo cuida.
// El servidor lo calcula igual (public.care_weekly_score, comparado en scripts/check-care-semana-sql.mjs); acá se usa
// para la tendencia y el consejo. Privado de la cuenta, como el resto de Bienestar (CU-09).
import { z } from "zod"
import type { AppLocale } from "@/lib/i18n/config"
import { monthNames } from "@/lib/i18n/format"
import type { MessageKey } from "@/lib/i18n/server"
import type { Translator } from "@/lib/i18n/types"

type T = Translator<"careWellbeing">

export type Semana = { sueno: 0 | 1 | 2; cansancio: 1 | 2 | 3 | 4 | 5; animo: 1 | 2 | 3 | 4 | 5; tiempo: 0 | 1 | 2; ayuda: boolean }

/** sueño×10 + (5−cansancio)×5 + (ánimo−1)×5 + tiempo×10 + 20 si hubo ayuda. */
export const puntaje = (s: Semana) => s.sueno * 10 + (5 - s.cansancio) * 5 + (s.animo - 1) * 5 + s.tiempo * 10 + (s.ayuda ? 20 : 0)

/** Contra la semana anterior con check-in: 5 puntos o más de diferencia es un cambio. */
export function tendencia(actual: number, anterior: number | null): "subio" | "bajo" | "igual" | null {
  if (anterior === null) return null
  return actual - anterior >= 5 ? "subio" : actual - anterior <= -5 ? "bajo" : "igual"
}
// Los textos de la tendencia, el consejo, las preguntas y el aviso están en messages/*/careWellbeing.json (ADR-042):
// `weekly.trend.<tendencia>`, `weekly.advice.<clave>`, `weekly.questions.<campo>` y `weekly.notice`.

type ClaveConsejo = "apoyo" | "ayuda" | "tiempo" | "sueno" | "sosten"
type Consejo = { clave: ClaveConsejo; texto: string; enlace: { href: string; texto: string } | null; recursos: boolean }
const ENLACES: Partial<Record<ClaveConsejo, string>> = { apoyo: "/cuidado/bienestar/sobrecarga", ayuda: "/cuidado/agregar", tiempo: "/cuidado/para-vos" }
function claveConsejo(s: Semana, total: number): ClaveConsejo {
  if (s.animo === 1 || s.cansancio === 5 || total <= 30) return "apoyo"
  if (!s.ayuda) return "ayuda"
  if (s.tiempo === 0) return "tiempo"
  if (s.sueno === 0) return "sueno"
  return "sosten"
}
/** Un consejo corto, el primero que aplique. Una semana muy pesada suma los recursos de apoyo del país. */
export function consejo(s: Semana, total: number, t: T): Consejo {
  const clave = claveConsejo(s, total)
  const href = ENLACES[clave]
  return {
    clave,
    texto: t(`weekly.advice.${clave}.text`),
    enlace: href ? { href, texto: t(`weekly.advice.${clave}.link` as `weekly.advice.${"apoyo" | "ayuda" | "tiempo"}.link`) } : null,
    recursos: clave === "apoyo",
  }
}

type Opcion = { valor: number | boolean; etiqueta: string }
type Pregunta = { campo: keyof Semana; titulo: string; opciones: Opcion[]; extremos?: [string, string] }
const escala = [1, 2, 3, 4, 5].map((v) => ({ valor: v, etiqueta: String(v) }))
export function preguntas(t: T): Pregunta[] {
  return [
    { campo: "sueno", titulo: t("weekly.questions.sueno.title"), opciones: [{ valor: 0, etiqueta: t("weekly.questions.sueno.under5") }, { valor: 1, etiqueta: t("weekly.questions.sueno.from5to6") }, { valor: 2, etiqueta: t("weekly.questions.sueno.over7") }] },
    { campo: "cansancio", titulo: t("weekly.questions.cansancio.title"), opciones: escala, extremos: [t("weekly.questions.cansancio.low"), t("weekly.questions.cansancio.high")] },
    { campo: "animo", titulo: t("weekly.questions.animo.title"), opciones: escala, extremos: [t("weekly.questions.animo.low"), t("weekly.questions.animo.high")] },
    { campo: "tiempo", titulo: t("weekly.questions.tiempo.title"), opciones: [{ valor: 0, etiqueta: t("weekly.questions.tiempo.none") }, { valor: 1, etiqueta: t("weekly.questions.tiempo.little") }, { valor: 2, etiqueta: t("weekly.questions.tiempo.enough") }] },
    { campo: "ayuda", titulo: t("weekly.questions.ayuda.title"), opciones: [{ valor: true, etiqueta: t("answers.yes") }, { valor: false, etiqueta: t("answers.no") }] },
  ]
}

/** Día y nombre del mes del lunes de la semana (AAAA-MM-DD), para «Semana del 27 de octubre». */
export const partesSemana = (lunes: string, locale: AppLocale) => ({ day: Number(lunes.slice(8, 10)), month: monthNames(locale)[Number(lunes.slice(5, 7)) - 1] })
/** «Semana del 27 de octubre» · «Week of October 27». */
export const semanaDel = (lunes: string, t: T, locale: AppLocale) => t("weekly.weekOf", partesSemana(lunes, locale))

const zona = z.string().min(1).max(64).regex(/^[A-Za-z][A-Za-z0-9_+\-/]*$/)
const respuestas = { sueno: z.number().int().min(0).max(2), cansancio: z.number().int().min(1).max(5), animo: z.number().int().min(1).max(5), tiempo: z.number().int().min(0).max(2), ayuda: z.boolean() }
export const weeklyWriteSchema = z.object({ id: z.string().uuid(), zona, ...respuestas, consentimiento: z.literal(true) }).strict()
export const weeklyItemSchema = z.object({ id: z.string().uuid(), weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ...respuestas, score: z.number().int().min(0).max(100), savedAt: z.string() }).strict()
export type WeeklyItem = z.infer<typeof weeklyItemSchema>
export const weeklyListSchema = z.object({ status: z.literal(200), week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), zone: z.string(), items: z.array(weeklyItemSchema) }).strict()
// Código de la RPC → clave del mensaje; se traduce en careFailure con el idioma del pedido (ADR-042).
export const weeklyMessages: Record<string, MessageKey> = {
  unavailable: "careWellbeing.errors.personalSpaceUnavailable",
  invalid: "careWellbeing.weekly.errors.invalid",
  consent_required: "careWellbeing.errors.consentRequired",
  identity_used: "careWellbeing.weekly.errors.identityUsed",
  volume_limit: "careWellbeing.weekly.errors.volumeLimit",
}
