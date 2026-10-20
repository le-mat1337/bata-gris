import { z } from "zod"
import { professionalSourceSchema, deliveryStateSchema } from "./deliveries"

export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024
export const attachmentTypes = ["image/jpeg", "image/png", "application/pdf"] as const
export const frequencies = {
  once_daily: "1 vez por día",
  every_8h: "cada 8 horas",
  every_12h: "cada 12 horas",
  twice_daily: "2 veces por día",
  three_daily: "3 veces por día",
  custom: "Personalizar",
} as const
export const frequencyKeys = [
  "once_daily",
  "every_8h",
  "every_12h",
  "twice_daily",
  "three_daily",
  "custom",
] as const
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

export function contentProblem(c: InstructionContent): string | null {
  if (c.indicationDate && !validDate(c.indicationDate))
    return "Revisá la fecha de la indicación (1900–2199)."
  if (c.kind === "general")
    return !c.receivedText?.trim() || c.medication !== null || c.note !== null
      ? "Escribí el texto recibido de la indicación."
      : null
  const m = c.medication
  if (!m || !m.name.trim()) return "Escribí el nombre del medicamento."
  if (m.frequency === "custom" ? !m.customFrequency?.trim() : m.customFrequency !== null)
    return "Revisá la frecuencia personalizada."
  if ([m.startDate, m.endDate].some((d) => d && !validDate(d)))
    return "Revisá las fechas del tratamiento (1900–2199)."
  if (m.startDate && m.endDate && m.endDate < m.startDate)
    return "El fin no puede ser anterior al inicio."
  if (m.startDate && m.durationDays && m.endDate !== endFromDays(m.startDate, m.durationDays))
    return "El inicio, los días y la fecha de fin no coinciden."
  if (m.startDate && m.endDate && m.durationDays !== daysBetween(m.startDate, m.endDate))
    return "Revisá la cantidad de días del tratamiento."
  if (
    (m.durationDays !== null || m.endDate !== null) !== (m.durationBasis !== null) ||
    (m.durationBasis === "days" && m.durationDays === null) ||
    (m.durationBasis === "end" && !m.endDate)
  )
    return "Revisá cómo ingresaste la duración."
  return null
}
export function commandProblem(c: InstructionCommand): string | null {
  if (c.action === "create" || c.action === "correct") {
    if ((c.action === "create") !== (c.expectedVersion === 0) || !c.content || c.reason !== null)
      return "Revisá los datos de la carga."
    return contentProblem(c.content)
  }
  return c.expectedVersion < 1 || c.content !== null || c.attachmentId !== null || !c.reason?.trim()
    ? "Contá el cambio informado antes de confirmarlo."
    : null
}
export function missingInformation(c: InstructionContent): string[] {
  const m = c.medication
  return [
    !c.receivedText && "texto recibido",
    !c.source && "fuente",
    !c.indicationDate && "fecha de indicación",
    !c.professional && "profesional",
    m && !m.dose && "dosis/cantidad",
    m && !m.unit && "unidad",
    m && !m.frequency && "frecuencia",
    m && !m.moment && "momento/condiciones",
    m && !m.startDate && "inicio",
    m && !m.durationDays && !m.endDate && "duración/fin",
  ].filter(Boolean) as string[]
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
export function regimen(c: InstructionContent): string {
  const m = c.medication
  return m
    ? [
        [m.dose, m.unit].filter(Boolean).join(" "),
        m.frequency === "custom"
          ? m.customFrequency
          : m.frequency
            ? frequencies[m.frequency]
            : null,
        m.moment,
      ]
        .filter(Boolean)
        .join(" · ") || "Pauta no informada"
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
