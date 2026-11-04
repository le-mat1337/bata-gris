// C2 (minuta UX del 29/10, ADR-038): check-in semanal «¿Cómo fue tu semana?» de la cuidadora. Cinco respuestas de
// 20 puntos cada una dan un puntaje de bienestar de 0 a 100. Es orientativo: no mide la salud ni evalúa cómo cuida.
// El servidor lo calcula igual (public.care_weekly_score, comparado en scripts/check-care-semana-sql.mjs); acá se usa
// para la tendencia y el consejo. Privado de la cuenta, como el resto de Bienestar (CU-09).
import { z } from "zod"

export type Semana = { sueno: 0 | 1 | 2; cansancio: 1 | 2 | 3 | 4 | 5; animo: 1 | 2 | 3 | 4 | 5; tiempo: 0 | 1 | 2; ayuda: boolean }

/** sueño×10 + (5−cansancio)×5 + (ánimo−1)×5 + tiempo×10 + 20 si hubo ayuda. */
export const puntaje = (s: Semana) => s.sueno * 10 + (5 - s.cansancio) * 5 + (s.animo - 1) * 5 + s.tiempo * 10 + (s.ayuda ? 20 : 0)

/** Contra la semana anterior con check-in: 5 puntos o más de diferencia es un cambio. */
export function tendencia(actual: number, anterior: number | null): "subio" | "bajo" | "igual" | null {
  if (anterior === null) return null
  return actual - anterior >= 5 ? "subio" : actual - anterior <= -5 ? "bajo" : "igual"
}
export const TENDENCIA = { subio: "Tu bienestar subió esta semana.", bajo: "Tu bienestar bajó esta semana.", igual: "Tu bienestar se mantuvo esta semana." } as const

type Consejo = { clave: "apoyo" | "ayuda" | "tiempo" | "sueno" | "sosten"; texto: string; enlace: { href: string; texto: string } | null; recursos: boolean }
/** Un consejo corto, el primero que aplique. Una semana muy pesada suma los recursos de apoyo del país. */
export function consejo(s: Semana, total: number): Consejo {
  if (s.animo === 1 || s.cansancio === 5 || total <= 30)
    return {
      clave: "apoyo",
      texto: "Fue una semana pesada. Si sentís que no das más, hablalo con alguien de confianza o con tu médico de cabecera.",
      enlace: { href: "/cuidado/bienestar/sobrecarga", texto: "Hacer la escala de sobrecarga" },
      recursos: true,
    }
  if (!s.ayuda)
    return { clave: "ayuda", texto: "Pedir ayuda no es fallar. ¿Hay alguien de tu familia que pueda ocuparse de una tarea esta semana?", enlace: { href: "/cuidado/agregar", texto: "Sumar a un familiar" }, recursos: false }
  if (s.tiempo === 0)
    return { clave: "tiempo", texto: "Buscá 10 minutos para vos esta semana: una caminata corta, una llamada o un mate tranquilo.", enlace: { href: "/cuidado/para-vos", texto: "Ideas en «Para vos»" }, recursos: false }
  if (s.sueno === 0) return { clave: "sueno", texto: "Dormir poco desgasta. Si podés, pedí que alguien te releve una noche esta semana.", enlace: null, recursos: false }
  return { clave: "sosten", texto: "Dentro de todo, fue una semana que pudiste sostener. Seguí guardándote un rato para vos.", enlace: null, recursos: false }
}

type Opcion = { valor: number | boolean; etiqueta: string }
export const PREGUNTAS: { campo: keyof Semana; titulo: string; opciones: Opcion[]; extremos?: [string, string] }[] = [
  { campo: "sueno", titulo: "¿Cuánto dormiste en promedio?", opciones: [{ valor: 0, etiqueta: "Menos de 5 h" }, { valor: 1, etiqueta: "5 a 6 h" }, { valor: 2, etiqueta: "7 h o más" }] },
  { campo: "cansancio", titulo: "¿Cuánto cansancio sentiste?", opciones: [1, 2, 3, 4, 5].map((v) => ({ valor: v, etiqueta: String(v) })), extremos: ["1 es nada", "5 es muchísimo"] },
  { campo: "animo", titulo: "¿Cómo estuvo tu ánimo?", opciones: [1, 2, 3, 4, 5].map((v) => ({ valor: v, etiqueta: String(v) })), extremos: ["1 es muy bajo", "5 es muy bueno"] },
  { campo: "tiempo", titulo: "¿Tuviste tiempo para vos?", opciones: [{ valor: 0, etiqueta: "Nada" }, { valor: 1, etiqueta: "Poco" }, { valor: 2, etiqueta: "Suficiente" }] },
  { campo: "ayuda", titulo: "¿Alguien te ayudó con el cuidado?", opciones: [{ valor: true, etiqueta: "Sí" }, { valor: false, etiqueta: "No" }] },
]
export const AVISO = "Es orientativo: no mide tu salud ni reemplaza una consulta. Solo vos lo ves."

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
/** «Semana del 27 de octubre» (el lunes de la semana, AAAA-MM-DD). */
export const semanaDel = (lunes: string) => `Semana del ${Number(lunes.slice(8, 10))} de ${MESES[Number(lunes.slice(5, 7)) - 1]}`

const zona = z.string().min(1).max(64).regex(/^[A-Za-z][A-Za-z0-9_+\-/]*$/)
const respuestas = { sueno: z.number().int().min(0).max(2), cansancio: z.number().int().min(1).max(5), animo: z.number().int().min(1).max(5), tiempo: z.number().int().min(0).max(2), ayuda: z.boolean() }
export const weeklyWriteSchema = z.object({ id: z.string().uuid(), zona, ...respuestas, consentimiento: z.literal(true) }).strict()
export const weeklyItemSchema = z.object({ id: z.string().uuid(), weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), ...respuestas, score: z.number().int().min(0).max(100), savedAt: z.string() }).strict()
export type WeeklyItem = z.infer<typeof weeklyItemSchema>
export const weeklyListSchema = z.object({ status: z.literal(200), week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), zone: z.string(), items: z.array(weeklyItemSchema) }).strict()
export const weeklyMessages: Record<string, string> = {
  unavailable: "Tu espacio personal no está disponible para esta cuenta.",
  invalid: "Revisá las respuestas: falta alguna o no es válida.",
  consent_required: "Para guardar tus respuestas necesitamos tu consentimiento.",
  identity_used: "Este check-in ya se guardó con otras respuestas. Volvé a consultar tu semana.",
  volume_limit: "Llegaste al máximo de check-ins guardados. Borrá tu historial para seguir.",
}
