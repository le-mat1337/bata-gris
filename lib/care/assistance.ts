import { z } from "zod"
import { createTranslator } from "use-intl/core"
import type { Messages } from "@/messages"
import type { Translator } from "@/lib/i18n/types"
import { DEFAULT_TIME_ZONE, intlFallback, onIntlError } from "@/lib/i18n/messages-core"
import spanishAssist from "@/messages/es-AR/careAssist.json"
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
// ADR-042: el idioma efectivo de la voz y la asistencia. Con la interfaz en inglés es en-US; en español es la variante
// regional elegida (es-AR con vos, es-MX y es-ES con tú). La variante se guarda aparte (care_assist_preferences.variant)
// y es lo único que la persona elige: la RPC care_assist_preference no acepta en-US.
export const careLocaleSchema = z.enum(["es-AR", "es-MX", "es-ES", "en-US"])
export type CareLocale = z.infer<typeof careLocaleSchema>
export const careVariantSchema = z.enum(["es-AR", "es-MX", "es-ES"])
export type CareVariant = z.infer<typeof careVariantSchema>
/** Forma de tratamiento de los mensajes con variante (`{variant, select, vos {…} other {…}}`, solo en es-AR). */
export type CareVoice = "vos" | "tu"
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
// Tokens internos del contrato (`diaSemana`), no texto visible: se muestran con weekdayNames.
export const DIAS_SEMANA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const // i18n-ignore: tokens internos del contrato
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
    diaRelativo: z.enum(["hoy", "mañana", "pasado mañana"]).nullable(), // i18n-ignore: tokens internos del contrato (se resuelven en lib/care/voz.ts)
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
export function careVariantOf(value: unknown): CareVariant {
  return careVariantSchema.safeParse(value).success ? value as CareVariant : "es-AR"
}
// es-AR (y en-US, que no usa la variante) con vos; es-MX y es-ES con tú. Nunca decidir «es-AR ? vos : tú»: el inglés
// recibiría el español con tú.
export const careVariant = (locale: CareLocale | null | undefined): CareVoice =>
  locale === "es-MX" || locale === "es-ES" ? "tu" : "vos"
/** Idioma efectivo en el navegador: el de la interfaz si es inglés; si no, la variante elegida. */
export const effectiveCareLocale = (uiLocale: string, variant: CareVariant): CareLocale =>
  uiLocale === "en-US" ? "en-US" : variant

export type AssistT = Translator<"careAssist">
// Migración (ADR-042): las pantallas de otros tramos que todavía llaman sin `t` reciben el español del mismo archivo de
// mensajes (no hay una segunda copia). Quitar el valor por defecto cuando todas las llamadas pasen su traductor.
export const assistSpanish: AssistT = createTranslator({
  locale: "es-AR",
  messages: { careAssist: spanishAssist } as unknown as Messages,
  namespace: "careAssist",
  timeZone: DEFAULT_TIME_ZONE,
  onError: onIntlError,
  getMessageFallback: intlFallback,
})
// Only application-owned copy. Never pass received clinical text to this function.
export type AssistCopyKey = keyof typeof spanishAssist.copy
export function assistCopy(key: AssistCopyKey, locale: CareLocale, t: AssistT = assistSpanish) {
  return t(`copy.${key}`, { variant: careVariant(locale) })
}
export function spokenDay(day: string, locale: CareLocale) {
  if (!validDate(day)) return day
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(day + "T12:00:00Z"))
}
// Dictado sin proveedor (ADR-042): gramática acotada en español y en inglés, según el idioma efectivo. El español no cambia.
type SpeechLanguage = "es" | "en"
const speechLanguage = (locale: CareLocale): SpeechLanguage => (locale === "en-US" ? "en" : "es")
const numbers: Record<string, number> = { cero: 0, uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, "treinta y uno": 31 }
// English cardinals and ordinals 0–31 («twenty-one» y «twenty one» se leen igual); los ordinales solo cuentan como día.
const EN_UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"]
const EN_ORDINALS = ["zeroth", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth", "thirteenth", "fourteenth", "fifteenth", "sixteenth", "seventeenth", "eighteenth", "nineteenth"]
const englishNumbers: Record<string, number> = Object.fromEntries([
  ...EN_UNITS.map((word, n) => [word, n] as const),
  ["twenty", 20] as const, ...EN_UNITS.slice(1, 10).map((word, i) => [`twenty ${word}`, 21 + i] as const),
  ["thirty", 30] as const, ["thirty one", 31] as const,
])
const englishOrdinals: Record<string, number> = Object.fromEntries([
  ...EN_ORDINALS.slice(1).map((word, i) => [word, i + 1] as const),
  ["twentieth", 20] as const, ...EN_ORDINALS.slice(1, 10).map((word, i) => [`twenty ${word}`, 21 + i] as const),
  ["thirtieth", 30] as const, ["thirty first", 31] as const,
])
const EN_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"]
const EN_MONTHS_SHORT = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
const EN_WEEKDAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
export const normalizedSpeech = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[.!?]+$/, "").trim()
// En inglés el guion y la coma no separan sentido: «twenty-one», «October 14, 2026».
const englishWords = (value: string) => value.replace(/[-,]/g, " ").replace(/\s+/g, " ").trim()
export function spokenNumber(text: string, locale: CareLocale = "es-AR"): string | null {
  const value = normalizedSpeech(text)
  if (speechLanguage(locale) === "en") {
    // In English a comma groups thousands, so only a point is a decimal separator.
    if (/^\d+(?:\.\d+)?$/.test(value)) return value
    const words = englishWords(value)
    if (Object.hasOwn(englishNumbers, words)) return String(englishNumbers[words])
    const decimal = words.split(" point ")
    if (decimal.length === 2 && Object.hasOwn(englishNumbers, decimal[0]) && Object.hasOwn(englishNumbers, decimal[1]))
      return `${englishNumbers[decimal[0]]}.${englishNumbers[decimal[1]]}`
    return null
  }
  if (/^\d+(?:[,.]\d+)?$/.test(value)) return value.replace(",", ".")
  if (Object.hasOwn(numbers, value)) return String(numbers[value])
  const decimal = value.split(/ coma | punto /)
  if (decimal.length === 2 && Object.hasOwn(numbers, decimal[0]) && Object.hasOwn(numbers, decimal[1]))
    return `${numbers[decimal[0]]}.${numbers[decimal[1]]}`
  return null
}
/** Hora dictada («ocho dos puntos treinta», «8:30», «eight colon thirty», «ten o'clock») como HH:MM, o null. */
export function spokenTime(text: string, locale: CareLocale = "es-AR"): string | null {
  const value = normalizedSpeech(text), en = speechLanguage(locale) === "en"
  const clock = en ? value.match(/^(.+?) o ?'?clock$/) : null
  const match = clock ? [value, clock[1], "0"] : value.match(en ? /^(.+?)(?: colon |:)(.+)$/ : /^(.+?)(?: dos puntos |:)(.+)$/)
  const hours = match && spokenNumber(match[1], locale), minutes = match && spokenNumber(match[2], locale)
  return hours !== null && minutes !== null && Number.isInteger(Number(hours)) && Number.isInteger(Number(minutes)) && Number(hours) < 24 && Number(minutes) < 60 ? `${hours!.padStart(2,"0")}:${minutes!.padStart(2,"0")}` : null
}
// Día relativo a la referencia del servidor, en la zona explícita (0 hoy, -1 ayer, -2 anteayer).
export function relativeDay(reference: string, zone: string, offset: number): string | null {
  if (!reference || Number.isNaN(Date.parse(reference))) return null
  try { return shiftDay(dayInZone(zone, new Date(reference)), offset) } catch { return null }
}
const SPANISH_RELATIVE: Record<string, number> = { hoy: 0, ayer: -1, anteayer: -2 }
const ENGLISH_RELATIVE: Record<string, number> = { today: 0, yesterday: -1, "day before yesterday": -2, "the day before yesterday": -2 }
function englishDay(words: string): number | null {
  const digits = words.match(/^(\d{1,2})(?:st|nd|rd|th)?$/)
  if (digits) return Number(digits[1])
  if (Object.hasOwn(englishNumbers, words)) return englishNumbers[words]
  if (Object.hasOwn(englishOrdinals, words)) return englishOrdinals[words]
  return null
}
// «October 14, 2026», «14 October 2026», «the fourteenth of October 2026»: el año es obligatorio, como en español.
function englishDate(value: string): string | null {
  const words = englishWords(value).split(" ").filter(w => w !== "the" && w !== "of")
  const year = words.pop()
  if (!year || !/^\d{4}$/.test(year)) return null
  const at = words.findIndex(w => EN_MONTHS.includes(w) || EN_MONTHS_SHORT.includes(w))
  if (at < 0 || (at !== 0 && at !== words.length - 1)) return null
  const month = (EN_MONTHS.includes(words[at]) ? EN_MONTHS.indexOf(words[at]) : EN_MONTHS_SHORT.indexOf(words[at])) + 1
  const day = englishDay(words.filter((_, i) => i !== at).join(" "))
  if (!day) return null
  const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  return validDate(date) ? date : null
}
// Deliberately bounded grammar, with no inference of missing years or browser clock.
export function spokenDate(text: string, reference: string, zone: string, locale: CareLocale = "es-AR"): string | null {
  const value = normalizedSpeech(text)
  if (validDate(value)) return value
  if (speechLanguage(locale) === "en") {
    const words = englishWords(value)
    if (Object.hasOwn(ENGLISH_RELATIVE, words)) return relativeDay(reference, zone, ENGLISH_RELATIVE[words])
    return englishDate(value)
  }
  if (Object.hasOwn(SPANISH_RELATIVE, value)) return relativeDay(reference, zone, SPANISH_RELATIVE[value])
  const months = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
  const match = value.match(/^(.+?) (?:de )?([a-z]+) (?:de |del )?(\d{4})$/)
  if (!match) return null
  const day = spokenNumber(match[1]), month = months.indexOf(match[2]) + 1
  if (!day || !month) return null
  const date = `${match[3]}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`
  return validDate(date) ? date : null
}
// Día de la semana dicho en español o en inglés, como el token interno de `diaSemana` («miércoles»), o null.
const WEEKDAY_WORDS: Record<string, (typeof DIAS_SEMANA)[number]> = Object.fromEntries(
  DIAS_SEMANA.flatMap((token, i) => [[normalizedSpeech(token), token], [EN_WEEKDAYS[i], token]] as const),
)
export function spokenWeekday(text: string): (typeof DIAS_SEMANA)[number] | null {
  const value = normalizedSpeech(text)
  return Object.hasOwn(WEEKDAY_WORDS, value) ? WEEKDAY_WORDS[value] : null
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
