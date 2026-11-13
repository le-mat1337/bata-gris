import { z } from "zod"
import type { Translator } from "@/lib/i18n/types"
import esDeliveries from "@/messages/es-AR/careDeliveries.json"

const id = z.string().uuid()
const author = z.object({ id, name: z.string(), at: z.string() }).strict()
export const deliveryFields = ["doctorTreatment", "recommendations", "alarms", "followUp"] as const
export type DeliveryField = (typeof deliveryFields)[number]
export const deliveryFieldSchema = z.enum(deliveryFields)
// Rótulo del campo entregado en el portal de cuidado, en el idioma de quien mira (ADR-042).
export const deliveryLabel = (t: Translator<"careDeliveries">, field: DeliveryField) => t(`fields.${field}`)
/**
 * @deprecated Usar deliveryLabel(t, field). Transición (ADR-042): solo español, tomado de messages/es-AR para
 * los tramos que todavía lo leen (instruction-summary, habits, today, instructions); se borra al integrar.
 */
export const deliveryLabels: Record<DeliveryField, string> = esDeliveries.fields
export const professionalSourceSchema = z.object({
  contract: z.literal("care-delivery.v1"), publicationId: id, itemId: id,
  consultationId: id, revision: z.number().int().positive(), field: deliveryFieldSchema,
  patientId: id, hospitalId: id, circleId: id, professional: author,
  encounterAt: z.string(), confirmedAt: z.string(), publishedAt: z.string(),
  incorporatedBy: author, membershipId: id,
}).strict()
export type ProfessionalSource = z.infer<typeof professionalSourceSchema>
export const deliveryStateSchema = z.object({
  state: z.enum(["available", "withdrawn", "replaced"]), at: z.string().nullable(),
  reason: z.string().nullable(), replacementId: id.nullable(),
}).strict()
export const medicalDeliveryCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish"), operationId: id, revision: z.number().int().positive(),
    sessionVersion: z.number().int().nonnegative(), reviewed: z.literal(true),
    selection: z.array(z.object({ field: deliveryFieldSchema, replacesItemId: id.nullable() }).strict()).min(1).max(4),
  }).strict(),
  z.object({ action: z.literal("withdraw"), operationId: id, publicationId: id,
    reason: z.string().min(1).max(1000), reviewed: z.literal(true),
  }).strict(),
])
export const careDeliveryCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("incorporate"), operationId: id, items: z.array(id).min(1).max(4), reviewed: z.literal(true) }).strict(),
  z.object({ action: z.literal("annotate"), operationId: id, instructionId: id,
    expectedVersion: z.number().int().positive(), text: z.string().max(2000).nullable(), reviewed: z.literal(true),
  }).strict(),
])
export type MedicalDeliveryCommand = z.infer<typeof medicalDeliveryCommandSchema>
export type CareDeliveryCommand = z.infer<typeof careDeliveryCommandSchema>
export const deliveryItemSchema = z.object({
  id, field: deliveryFieldSchema, text: z.string().max(12000).nullable(), replacesItemId: id.nullable(),
  status: deliveryStateSchema, incorporation: z.object({ instructionId: id, author }).strict().nullable(),
}).strict()
export const deliverySchema = z.object({
  id, consultationId: id, revision: z.number().int().positive(), circleId: id,
  professional: author, encounterAt: z.string(), confirmedAt: z.string(), publishedAt: z.string(),
  items: z.array(deliveryItemSchema),
}).strict()
export type Delivery = z.infer<typeof deliverySchema>
export const careDeliveriesSchema = z.object({ deliveries: z.array(deliverySchema) }).strict()
export const medicalDeliveriesSchema = z.object({
  actorId: id, patient: z.object({ id, name: z.string(), hospitalId: id, hospitalName: z.string() }).strict(),
  circleId: id.nullable(), destination: z.boolean(), sessionVersion: z.number().int(),
  revision: z.number().int().nullable(), confirmedAt: z.string().nullable(), encounterAt: z.string(),
  closed: z.boolean(), fields: z.array(z.object({ field: deliveryFieldSchema, text: z.string().max(12000) }).strict()),
  deliveries: z.array(deliverySchema),
}).strict()
export type MedicalDeliveries = z.infer<typeof medicalDeliveriesSchema>
export const deliveryReceiptSchema = z.object({ status: z.literal(200), operationId: id,
  publicationId: id.nullable(), instructionIds: z.array(id), replayed: z.boolean(), already: z.boolean(),
}).strict()
