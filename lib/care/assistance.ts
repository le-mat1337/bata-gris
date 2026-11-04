import { z } from "zod"
import { instructionContentSchema, instructionCommandSchema, validDate } from "./instructions"
import { newsCommandSchema } from "./news"
import { followCommandSchema, dayInZone, shiftDay } from "./follow-up"
import { CODIGOS_VOZ } from "./monedas"

export const ASSIST_CONTRACT = "care-assist.v1"
export const ASSIST_PROMPT = "care-assist.v1.2"
export const ASSIST_IMAGE_MODEL = "gpt-4.1-mini-2025-04-14"
export const ASSIST_AUDIO_MODEL = "gpt-4o-mini-transcribe-2025-12-15"
export const ASSIST_SECONDS = 60
export const ASSIST_AUDIO_BYTES = 44 + 16000 * 2 * ASSIST_SECONDS
export const ASSIST_TTL_SECONDS = 1800
export const careLocaleSchema = z.enum(["es-AR", "es-MX", "es-ES"])
export type CareLocale = z.infer<typeof careLocaleSchema>
export const assistContextSchema = z.object({
  // C3 (ADR-039): «expense» y «appointment» dictan un gasto o un turno; se guardan por la API de ítems del círculo.
  form: z.enum(["instruction", "news", "follow", "summary", "expense", "appointment"]),
  draftId: z.string().uuid(),
  revision: z.number().int().min(0).max(2147483646),
  field: z.string().regex(/^[a-zA-Z0-9_.-]{1,80}$/),
}).strict()
export type AssistContext = z.infer<typeof assistContextSchema>
export const assistRequestSchema = z.object({
  operationId: z.string().uuid(),
  context: assistContextSchema,
  kind: z.enum(["image", "transcribe", "structure"]),
  locale: careLocaleSchema,
  text: z.string().max(8000).nullable(),
  parentId: z.string().uuid().nullable(),
  consent: z.literal(true),
}).strict()
export type AssistRequest = z.infer<typeof assistRequestSchema>
export const extractedSchema = z.object({
  text: z.string().max(8000),
  items: z.array(z.object({
    content: instructionContentSchema,
    warnings: z.array(z.string().min(1).max(300)).max(12),
  }).strict()).max(12),
  warnings: z.array(z.string().min(1).max(300)).max(12),
  complete: z.boolean(),
}).strict()
// C3 (ADR-039): propuesta de un gasto o un turno dictado. Desconocido = null. El proveedor no convierte fechas
// relativas: las devuelve como palabra y el navegador las resuelve (lib/care/voz.ts).
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
// Revisión final: día y mes sin año («el 12 de noviembre»), como MM-DD; el año lo pone el navegador.
const diaMes = z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/)
// C4 (ADR-040): la moneda que se nombró, o null («pesos» solo o ninguna). Por defecto null: los resultados de C3 no la
// traen y se siguen leyendo.
const monedaDicha = z.enum(CODIGOS_VOZ).nullable().default(null)
export const DIAS_SEMANA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const
export const quickSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("gasto"),
    monto: z.number().nonnegative().max(1e10).nullable(),
    categoria: z.enum(["medicacion", "estudios", "traslados", "cuidado", "consulta", "tramites", "otro"]).nullable(),
    descripcion: z.string().max(300).nullable(),
    frecuencia: z.enum(["unico", "mensual", "trimestral"]).nullable(),
    fecha: dia.nullable(),
    diaRelativo: z.enum(["hoy", "ayer", "anteayer"]).nullable(),
    diaMes: diaMes.nullable(),
    moneda: monedaDicha,
  }).strict(),
  z.object({
    kind: z.literal("turno"),
    medico: z.string().max(200).nullable(),
    especialidad: z.string().max(120).nullable(),
    fecha: dia.nullable(),
    diaRelativo: z.enum(["hoy", "mañana", "pasado mañana"]).nullable(),
    diaSemana: z.enum(DIAS_SEMANA).nullable(),
    diaMes: diaMes.nullable(),
    hora: z.string().max(5).nullable(),
  }).strict(),
])
export type Quick = z.infer<typeof quickSchema>
export const assistResultSchema = z.object({
  contract: z.literal(ASSIST_CONTRACT),
  operationId: z.string().uuid(),
  context: assistContextSchema,
  channel: z.enum(["photo", "voice", "text"]),
  model: z.string(),
  prompt: z.string(),
  text: z.string().max(8000),
  items: extractedSchema.shape.items,
  warnings: extractedSchema.shape.warnings,
  targets: z.array(z.string().uuid()).max(12),
  original: z.literal("discarded"),
  quick: quickSchema.nullable().default(null),
}).strict()
export type AssistResult = z.infer<typeof assistResultSchema>
/** C3: lo que se guarda en la base, sin `quick` cuando es nulo: así lo acepta también el contrato anterior a C3 si el
 *  código se publica antes que la migración, y se puede revertir sin romper la asistencia de indicaciones. */
export function resultadoParaGuardar(r: AssistResult) {
  return r.quick ? r : Object.fromEntries(Object.entries(r).filter(([k]) => k !== "quick"))
}
export const assistReferenceSchema = z.object({
  operationId: z.string().uuid(),
  item: z.number().int().min(0).max(11).nullable(),
}).strict()
export type AssistReference = z.infer<typeof assistReferenceSchema>
const evidence = z.array(assistReferenceSchema).min(1).max(40)
export const assistedCommandSchema = z.discriminatedUnion("target", [
  z.object({ target: z.literal("instruction"), command: instructionCommandSchema, evidence }).strict(),
  z.object({ target: z.literal("news"), command: newsCommandSchema, evidence }).strict(),
  z.object({ target: z.literal("follow"), command: followCommandSchema, evidence }).strict(),
])
export type AssistedCommand = z.infer<typeof assistedCommandSchema>
export const assistReadSchema = z.object({
  status: z.literal(200),
  state: z.enum(["processing", "ready", "error", "cancelled", "expired"]),
  result: assistResultSchema.nullable(),
  expiresAt: z.string(),
}).strict()

export function careLocale(value: unknown): CareLocale {
  return careLocaleSchema.safeParse(value).success ? value as CareLocale : "es-AR"
}
// Only application-owned copy. Never pass received clinical text to this function.
const copy = {
  dictate: ["Dictar este campo", "Dictar este campo"],
  listen: ["Escuchar", "Escuchar"],
  apply: ["Aplicar al borrador", "Aplicar al borrador"],
  review: ["Revisá lo que entendimos antes de aplicar.", "Revisa lo que entendimos antes de aplicar."],
  choose: ["Elegí el campo que querés completar.", "Elige el campo que quieres completar."],
  start: ["Empezar a dictar", "Empezar a dictar"],
  send: ["Enviar audio a transcribir", "Enviar audio a transcribir"],
  unavailable: ["La asistencia no está disponible. Podés completar la carga manual.", "La asistencia no está disponible. Puedes completar la carga manual."],
  consent: ["Al enviar, compartís este audio, foto o texto con OpenAI para esta operación. Puede contener datos personales. No se envía la ficha ni el historial.", "Al enviar, compartes este audio, foto o texto con OpenAI para esta operación. Puede contener datos personales. No se envía la ficha ni el historial."],
  unknown: ["No lo sé / dejar vacío", "No lo sé / dejar vacío"],
  correction: ["Podés dictar solo este dato, sin repetir el resto.", "Puedes dictar solo este dato, sin repetir el resto."],
  date: ["Decí día, mes y año, o elegí una fecha. Revisá la fecha concreta antes de aplicar.", "Di día, mes y año, o elige una fecha. Revisa la fecha concreta antes de aplicar."],
} as const
export function assistCopy(key: keyof typeof copy, locale: CareLocale) {
  return copy[key][locale === "es-AR" ? 0 : 1]
}
export function spokenDay(day: string, locale: CareLocale) {
  if (!validDate(day)) return day
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"))
}
const numbers: Record<string, number> = { cero: 0, uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, "treinta y uno": 31 }
export const normalizedSpeech = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[.!?]+$/, "").trim()
export function spokenNumber(text: string): string | null {
  const value = normalizedSpeech(text)
  if (/^\d+(?:[,.]\d+)?$/.test(value)) return value.replace(",", ".")
  if (Object.hasOwn(numbers, value)) return String(numbers[value])
  const decimal = value.split(/ coma | punto /)
  if (decimal.length === 2 && Object.hasOwn(numbers, decimal[0]) && Object.hasOwn(numbers, decimal[1]))
    return `${numbers[decimal[0]]}.${numbers[decimal[1]]}`
  return null
}
// Deliberately bounded grammar, with no inference of missing years or browser clock.
export function spokenDate(text: string, reference: string, zone: string): string | null {
  const value = normalizedSpeech(text)
  if (validDate(value)) return value
  if (["hoy", "ayer", "anteayer"].includes(value)) {
    if (!reference || Number.isNaN(Date.parse(reference))) return null
    try { return shiftDay(dayInZone(zone, new Date(reference)), value === "hoy" ? 0 : value === "ayer" ? -1 : -2) } catch { return null }
  }
  const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
  const match = value.match(/^(.+?) (?:de )?([a-z]+) (?:de |del )?(\d{4})$/)
  if (!match) return null
  const day = spokenNumber(match[1]), month = months.indexOf(match[2]) + 1
  if (!day || !month) return null
  const date = `${match[3]}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`
  return validDate(date) ? date : null
}
export function speechParts(text: string, size = 220): string[] {
  const parts: string[] = []
  let remaining = text
  while (remaining.length > size) {
    let end = remaining.lastIndexOf(" ", size)
    if (end < size / 2) end = size
    // Preserve all characters; concatenating parts reconstructs the source exactly.
    parts.push(remaining.slice(0, end))
    remaining = remaining.slice(end)
  }
  if (remaining) parts.push(remaining)
  return parts
}
