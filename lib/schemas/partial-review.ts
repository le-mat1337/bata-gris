import { guidedReviewSchema } from "./guided-review"
import { z } from "zod"
import { medicalFieldSchema, medicalResultSchema } from "./medical-result"
import { REQUIRED_SECTION_KEYS, validationActionSchema } from "./clinical-validation"

// No contiene originales: una precarga intacta se representa por referencia.
export const partialTextSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("original") }).strict(),
  z.object({ kind: z.literal("text"), value: z.string().max(20000) }).strict(),
])
const partialReviewV1Schema = z
  .object({
    schemaVersion: z.literal("partial-review.v1"),
    sections: z
      .array(
        z
          .object({
            sectionKey: z.enum(REQUIRED_SECTION_KEYS),
            action: validationActionSchema.nullable(),
            editedText: partialTextSchema,
            note: z.string().max(2000),
          })
          .strict(),
      )
      .max(9)
      .superRefine((sections, ctx) => {
        if (new Set(sections.map((s) => s.sectionKey)).size !== sections.length)
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Secciones duplicadas" })
      }),
    validationNotes: z.string().max(5000),
  })
  .strict()
// Un resultado pendiente puede estar incompleto; la firma exige el contrato completo.
const pendingField = z.union([
  medicalFieldSchema,
  z.object({ estado: z.literal("informado"), valor: z.literal("") }).strict(),
])
export const partialMedicalResultSchema = medicalResultSchema.extend({
  observaciones: z
    .array(medicalResultSchema.shape.observaciones.element.extend({ texto: z.string().max(2000) }))
    .max(100),
  motivo: pendingField,
  antecedentes: pendingField,
  hallazgos: pendingField,
  indicaciones: pendingField,
  pautasAlarma: pendingField,
  seguimiento: pendingField,
  diagnosticos: z
    .array(medicalResultSchema.shape.diagnosticos.element.extend({ descripcion: z.string().max(2000) }))
    .max(100),
  triage: z.union([
    medicalResultSchema.shape.triage,
    z.object({ origen: z.literal("sin_clasificacion"), fundamento: z.literal("") }).strict(),
    z
      .object({
        origen: z.enum(["medico", "ia_aceptada"]),
        nivel: z.enum(["bajo", "moderado", "alto", "emergencia"]),
        fundamento: z.literal(""),
      })
      .strict(),
  ]),
})
export const partialReviewV3Schema = partialReviewV1Schema
  .extend({
    schemaVersion: z.literal("partial-review.v3"),
    medicalResult: partialMedicalResultSchema.nullable().optional(),
    sections: z
      .array(
        partialReviewV1Schema.shape.sections
          .innerType()
          .element.extend({
            guided: guidedReviewSchema.optional(),
            draft: guidedReviewSchema.optional(),
            rejectionDraft: z.string().max(2000).optional(),
          })
          .strict(),
      )
      .max(9),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (
      new Set(v.sections.map((s) => s.sectionKey)).size !== v.sections.length ||
      v.sections.some(
        (s) =>
          (s.guided && s.guided.sectionKey !== s.sectionKey) ||
          (s.draft && s.draft.sectionKey !== s.sectionKey),
      )
    )
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Secciones inválidas" })
  })
export const partialReviewSchema = z.union([
  partialReviewV3Schema,
  partialReviewV1Schema,
  partialReviewV1Schema
    .extend({
      schemaVersion: z.literal("partial-review.v2"),
      medicalResult: partialMedicalResultSchema.nullable(),
    })
    .strict(),
])
export const reviewTokenSchema = z
  .object({
    generation: z.string().uuid(),
    version: z.number().int().positive(),
    originalRef: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict()
const operation = { operationId: z.string().uuid() }
export const partialReviewOperationSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("create"),
      ...operation,
      previousGeneration: z.string().uuid().nullable(),
      originalRef: reviewTokenSchema.shape.originalRef,
      content: partialReviewSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("save"),
      ...operation,
      ...reviewTokenSchema.shape,
      content: partialReviewSchema,
    })
    .strict(),
  z.object({ kind: z.literal("discard"), ...operation, ...reviewTokenSchema.shape }).strict(),
])
export const partialReviewResponseSchema = z
  .object({
    status: z.literal(200),
    state: z.enum(["empty", "active", "discarded", "expired", "validated"]),
    generation: z.string().uuid().nullable(),
    version: z.number().int().nonnegative(),
    originalRef: reviewTokenSchema.shape.originalRef,
    operationId: z.string().uuid().nullable(),
    expiresAt: z.string().datetime({ offset: true }).nullable(),
    savedAt: z.string().datetime({ offset: true }).nullable(),
    serverNow: z.string().datetime({ offset: true }),
    content: partialReviewSchema.nullable(),
    originalTexts: z.record(z.enum(REQUIRED_SECTION_KEYS), z.string()).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.state === "active" &&
      (!value.content ||
        !value.generation ||
        value.version < 1 ||
        !value.operationId ||
        !value.expiresAt ||
        !value.savedAt)
    )
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Acuse incompleto" })
    if (value.state !== "active" && value.content !== null)
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Contenido de ciclo cerrado" })
    for (const section of value.content?.sections ?? [])
      if (
        section.editedText.kind === "original" &&
        typeof value.originalTexts?.[section.sectionKey] !== "string"
      )
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Precarga incompleta" })
  })
export type PartialReview = z.infer<typeof partialReviewSchema>
export type PartialReviewOperation = z.infer<typeof partialReviewOperationSchema>
export type PartialReviewResponse = z.infer<typeof partialReviewResponseSchema>
export type ReviewToken = z.infer<typeof reviewTokenSchema>
