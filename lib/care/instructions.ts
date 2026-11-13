import { z } from "zod"
import { createTranslator } from "use-intl/core"
import type { Messages } from "@/messages"
import type { Translator } from "@/lib/i18n/types"
import { DEFAULT_TIME_ZONE, intlFallback, onIntlError } from "@/lib/i18n/messages-core"
import spanishCopy from "@/messages/es-AR/careInstructions.json"
import { professionalSourceSchema, deliveryStateSchema } from "./deliveries"

// Textos de indicaciones (ADR-042). careInstructions llega a las dos áreas (cuidado y médico): acá viven también
// los rótulos que usan otros tramos (pauta, faltantes, estados de ocasión, cierres, zonas).
export type InstructionsT = Translator<"careInstructions">
// Migración: los tramos que todavía llaman sin `t` reciben el español del mismo archivo de mensajes (no hay una
// segunda copia). Quitar el valor por defecto de cada función cuando todas las llamadas pasen el traductor.
export const legacySpanish: InstructionsT = createTranslator({
  locale: "es-AR",
  messages: { careInstructions: spanishCopy } as unknown as Messages,
  namespace: "careInstructions",
  timeZone: DEFAULT_TIME_ZONE,
  onError: onIntlError,
  getMessageFallback: intlFallback,
})

export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024
export const attachmentTypes = ["image/jpeg", "image/png", "application/pdf"] as const
export const frequencyKeys = [
  "once_daily",
  "every_8h",
  "every_12h",
  "twice_daily",
  "three_daily",
  "custom",
] as const
export type FrequencyKey = (typeof frequencyKeys)[number]
// Rótulo de la frecuencia guardada («2 veces por día» nunca es «cada 12 horas», C-09).
export const frequencyLabel = (key: FrequencyKey, t: InstructionsT = legacySpanish) => t(`frequencies.${key}`)
// Mapa en español para lib/care/assistance-presentation.ts mientras no reciba `t`; usar frequencyLabel().
export const frequencies: Record<FrequencyKey, string> = spanishCopy.frequencies
// Momentos que ofrece el formulario: se guardan en español y se muestran con momentText(). Un momento escrito a
// mano se muestra tal cual.
export const MOMENT_KEYS = {
  "mañana": "morning",
  "mediodía": "midday",
  tarde: "afternoon",
  noche: "night",
  "con comida": "withMeals",
  "en ayunas": "fasting",
} as const
export function momentText(value: string | null, t: InstructionsT = legacySpanish) {
  return value && Object.hasOwn(MOMENT_KEYS, value) ? t(`momentText.${MOMENT_KEYS[value as keyof typeof MOMENT_KEYS]}`) : value
}
// UTC is used only for arithmetic on calendar components, never local timestamps.
export function validDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= "1900-01-01" &&
    value <= "2199-12-31" &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value
  )
}
export function endFromDays(start: string, days: number): string {
  return new Date(Date.parse(start + "T00:00:00Z") + (days - 1) * 86400000)
    .toISOString()
    .slice(0, 10)
}
export function daysBetween(start: string, end: string): number {
  return (Date.parse(end + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / 86400000 + 1
}
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
const text = (max: number) => z.string().max(max).nullable()
export const medicationSchema = z
  .object({
    name: z.string().min(1).max(200),
    dose: text(200),
    unit: text(100),
    frequency: z.enum(frequencyKeys).nullable(),
    customFrequency: text(500),
    moment: text(500),
    startDate: date,
    durationDays: z.number().int().min(1).max(36500).nullable(),
    endDate: date,
    durationBasis: z.enum(["days", "end"]).nullable(),
  })
  .strict()
export const instructionContentSchema = z
  .object({
    kind: z.enum(["medication", "general"]),
    receivedText: text(8000),
    source: text(500),
    indicationDate: date,
    professional: text(200),
    medication: medicationSchema.nullable(),
    note: text(2000),
  })
  .strict()
export type InstructionContent = z.infer<typeof instructionContentSchema>
export const instructionStateSchema = z.enum(["active", "suspended", "archived"])
export type InstructionState = z.infer<typeof instructionStateSchema>
export const instructionCommandSchema = z
  .object({
    operationId: z.string().uuid(),
    instructionId: z.string().uuid(),
    expectedVersion: z.number().int().min(0).max(2147483646),
    action: z.enum(["create", "correct", "suspend", "resume", "archive"]),
    reviewed: z.literal(true),
    content: instructionContentSchema.nullable(),
    attachmentId: z.string().uuid().nullable(),
    reason: text(1000),
  })
  .strict()
export type InstructionCommand = z.infer<typeof instructionCommandSchema>

// Problemas como códigos: la pantalla elige el campo por el código y traduce `careInstructions.problems.<código>`;
// el servidor responde con la misma clave (CareError).
export type InstructionProblem =
  | "indicationDate"
  | "receivedText"
  | "medicationName"
  | "customFrequency"
  | "treatmentDates"
  | "endBeforeStart"
  | "durationMismatch"
  | "durationDays"
  | "durationBasis"
  | "commandData"
  | "changeReason"
export function contentProblem(c: InstructionContent): InstructionProblem | null {
  if (c.indicationDate && !validDate(c.indicationDate)) return "indicationDate"
  if (c.kind === "general")
    return !c.receivedText?.trim() || c.medication !== null || c.note !== null ? "receivedText" : null
  const m = c.medication
  if (!m || !m.name.trim()) return "medicationName"
  if (m.frequency === "custom" ? !m.customFrequency?.trim() : m.customFrequency !== null)
    return "customFrequency"
  if ([m.startDate, m.endDate].some((d) => d && !validDate(d))) return "treatmentDates"
  if (m.startDate && m.endDate && m.endDate < m.startDate) return "endBeforeStart"
  if (m.startDate && m.durationDays && m.endDate !== endFromDays(m.startDate, m.durationDays))
    return "durationMismatch"
  if (m.startDate && m.endDate && m.durationDays !== daysBetween(m.startDate, m.endDate))
    return "durationDays"
  if (
    (m.durationDays !== null || m.endDate !== null) !== (m.durationBasis !== null) ||
    (m.durationBasis === "days" && m.durationDays === null) ||
    (m.durationBasis === "end" && !m.endDate)
  )
    return "durationBasis"
  return null
}
export function commandProblem(c: InstructionCommand): InstructionProblem | null {
  if (c.action === "create" || c.action === "correct") {
    if ((c.action === "create") !== (c.expectedVersion === 0) || !c.content || c.reason !== null)
      return "commandData"
    return contentProblem(c.content)
  }
  return c.expectedVersion < 1 || c.content !== null || c.attachmentId !== null || !c.reason?.trim()
    ? "changeReason"
    : null
}
export type MissingField =
  | "receivedText"
  | "source"
  | "indicationDate"
  | "professional"
  | "dose"
  | "unit"
  | "frequency"
  | "moment"
  | "start"
  | "duration"
export function missingFields(c: InstructionContent): MissingField[] {
  const m = c.medication
  return (
    [
      !c.receivedText && "receivedText",
      !c.source && "source",
      !c.indicationDate && "indicationDate",
      !c.professional && "professional",
      m && !m.dose && "dose",
      m && !m.unit && "unit",
      m && !m.frequency && "frequency",
      m && !m.moment && "moment",
      m && !m.startDate && "start",
      m && !m.durationDays && !m.endDate && "duration",
    ] as const
  ).filter((k): k is MissingField => Boolean(k))
}
// Nombres de los datos sin informar, en minúscula para unirlos en una oración.
export function missingInformation(c: InstructionContent, t: InstructionsT = legacySpanish): string[] {
  return missingFields(c).map((k) => t(`missing.${k}`))
}
export function emptyContent(kind: InstructionContent["kind"]): InstructionContent {
  return {
    kind,
    receivedText: null,
    source: null,
    indicationDate: null,
    professional: null,
    note: null,
    medication:
      kind === "medication"
        ? {
            name: "",
            dose: null,
            unit: null,
            frequency: null,
            customFrequency: null,
            moment: null,
            startDate: null,
            durationDays: null,
            endDate: null,
            durationBasis: null,
          }
        : null,
  }
}
export function regimen(c: InstructionContent, t: InstructionsT = legacySpanish): string {
  const m = c.medication
  return m
    ? [
        [m.dose, m.unit].filter(Boolean).join(" "),
        m.frequency === "custom"
          ? m.customFrequency
          : m.frequency
            ? frequencyLabel(m.frequency, t)
            : null,
        momentText(m.moment, t),
      ]
        .filter(Boolean)
        .join(" · ") || t("regimenUnknown")
    : (c.receivedText ?? "")
}
const authorSchema = z.object({ id: z.string().uuid(), name: z.string(), at: z.string() }).strict()
export const attachmentSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    mime: z.enum(attachmentTypes),
    size: z.number(),
  })
  .strict()
export const familyInstructionRevisionSchema = z
  .object({
    version: z.number().int(),
    content: instructionContentSchema,
    state: instructionStateSchema,
    action: instructionCommandSchema.shape.action,
    reason: z.string().nullable(),
    reviewer: authorSchema,
    noteAuthor: authorSchema.nullable(),
    attachment: attachmentSchema.nullable(),
  })
  .strict()
// Commands retain CU-02's 8,000-character limit. Only persisted professional
// projections admit voice.v1's complete 12,000-character fields.
export const instructionRevisionSchema = familyInstructionRevisionSchema.extend({
  content: instructionContentSchema.extend({ receivedText: z.string().max(12000).nullable() }).strict(),
  professionalSource: professionalSourceSchema.optional(),
  familyNote: z.object({ text: z.string().max(2000), author: authorSchema }).strict().nullable().optional(),
}).strict()
export const instructionSchema = z
  .object({
    id: z.string().uuid(),
    circleId: z.string().uuid(),
    origin: z.enum(["manual_family", "professional_delivery"]),
    creator: authorSchema,
    deliveryStatus: deliveryStateSchema.optional(),
    current: instructionRevisionSchema,
  })
  .strict()
export type CareInstruction = z.infer<typeof instructionSchema>
export type InstructionRevision = z.infer<typeof instructionRevisionSchema>
export const instructionListSchema = z.object({ instructions: z.array(instructionSchema) }).strict()
export const instructionDetailSchema = instructionSchema
  .extend({ revisions: z.array(instructionRevisionSchema) })
  .strict()
export type InstructionDetail = z.infer<typeof instructionDetailSchema>
export const instructionReceiptSchema = z
  .object({
    status: z.literal(200),
    instructionId: z.string().uuid(),
    version: z.number().int().positive(),
    replayed: z.boolean(),
  })
  .strict()
export const attachmentReservationSchema = z
  .object({
    instructionId: z.string().uuid(),
    id: z.string().uuid(),
    name: z.string().min(1).max(180),
    mime: z.enum(attachmentTypes),
    size: z.number().int().min(1).max(MAX_ATTACHMENT_BYTES),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict()
