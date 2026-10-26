// CU-10: Escala de sobrecarga del cuidador (Zarit Burden Interview, 22 ítems de 0 a 4; total 0–88).
// Ítems, cortes y textos viven en lib/care/content/ para cambiarlos sin tocar código (ver su README).
// Es orientativa: no diagnostica ni reemplaza una evaluación profesional.
import { z } from "zod"
import scoring from "./content/zarit_scoring.json"
import items from "./content/zarit_items.es.json"
import textos from "./content/zarit.es.json"

export type Banda = { desde: number; hasta: number; nivel: string; etiqueta: string; color: "verde" | "amarillo" | "naranja" | "rojo"; mensaje: "sin_sobrecarga" | "leve" | "intensa"; repetirMeses: number }
type Perfil = { nombre: string; cita: string; bandas: Banda[] }
export const PERFILES = scoring.perfiles as Record<string, Perfil>
export const PERFIL_IDS = Object.keys(PERFILES) as [string, ...string[]]
export const PERFIL_ACTIVO: string = scoring.activo
export const ITEMS = items.items
export const TEXTOS = textos
export const TOTAL_ITEMS = 22

const valida = (r: unknown): r is number[] => Array.isArray(r) && r.length === TOTAL_ITEMS && r.every((x) => Number.isInteger(x) && x >= 0 && x <= 4)
/** Total, nivel, color y clave de mensaje. Error si no son 22 respuestas enteras de 0 a 4. */
export function calcularZarit(respuestas: unknown, perfil: string = PERFIL_ACTIVO) {
  const p = PERFILES[perfil]
  if (!p) throw new Error(`No existe el perfil de corte «${perfil}».`)
  if (!valida(respuestas)) throw new Error("Se necesitan exactamente 22 respuestas enteras entre 0 y 4.")
  const total = respuestas.reduce((a, b) => a + b, 0)
  const b = p.bandas.find((x) => total >= x.desde && total <= x.hasta)
  if (!b) throw new Error(`El perfil «${perfil}» no cubre el puntaje ${total}.`)
  return { total, nivel: b.nivel, color: b.color, mensajeClave: b.mensaje }
}
export const banda = (perfil: string, nivel: string) => PERFILES[perfil]?.bandas.find((b) => b.nivel === nivel) ?? null
export const textoCon = (t: string, valores: Record<string, string | number>) => t.replace(/\{(\w+)\}/g, (_, k) => String(valores[k] ?? ""))

const respuestas = z.array(z.number().int().min(0).max(4)).length(TOTAL_ITEMS)
export const burdenWriteSchema = z.object({ id: z.string().uuid(), respuestas, perfil: z.enum(PERFIL_IDS), consentimiento: z.literal(true) }).strict()
export type BurdenWrite = z.infer<typeof burdenWriteSchema>
export const burdenItemSchema = z.object({ id: z.string().uuid(), takenAt: z.string(), answers: respuestas, total: z.number().int().min(0).max(88), level: z.string(), profile: z.string() }).strict()
export type BurdenItem = z.infer<typeof burdenItemSchema>
export const burdenListSchema = z.object({ status: z.literal(200), items: z.array(burdenItemSchema) }).strict()
export const burdenMessages: Record<string, string> = {
  unavailable: "Tu espacio personal no está disponible para esta cuenta.",
  invalid: "Revisá las respuestas: son 22, cada una de 0 a 4.",
  consent_required: "Para guardar tus respuestas necesitamos tu consentimiento.",
  identity_used: "Esta evaluación ya se guardó con otras respuestas. Volvé a consultar tu historial.",
  volume_limit: "Llegaste al máximo de evaluaciones guardadas. Borrá tu historial para seguir.",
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
