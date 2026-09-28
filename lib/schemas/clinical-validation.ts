import { guidedReviewSchema } from "./guided-review"
import { guidedIssue } from "@/lib/consultations/guided-review"
import { carePlanComplete } from "./care-plan"
import { z } from "zod"
import { medicalResultSchema } from "./medical-result"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"

/**
 * Schema de la validación médica por sección (Sesión 7): ai_generated → validated.
 *
 * Principios:
 * - `doctor_validated_output` es la fuente de la versión final firmada por el
 *   médico; `ai_output` NUNCA se modifica. Juntos permiten reconstruir qué
 *   generó la IA, qué aceptó/editó/rechazó el médico y cuándo.
 * - Cada sección obligatoria debe resolverse explícitamente: aceptar tal cual,
 *   editar (el texto editado reemplaza a la sección) o rechazar con motivo.
 * - El `original` de cada sección lo reconstruye SIEMPRE el servidor desde el
 *   ai_output guardado: el cliente solo manda decisiones, nunca la fuente de verdad.
 * - `.strict()` en todos los objetos: un payload con campos extra se rechaza entero.
 */

export const CLINICAL_VALIDATION_VERSION = "clinical-validation.v1" as const

/** Secciones del análisis IA que el médico debe resolver para poder validar. */
export const REQUIRED_SECTION_KEYS = [
  "resumenClinico",
  "datosClinicosEstructurados",
  "triage",
  "diagnosticosDiferenciales",
  "pautasAlarma",
  "preguntasFaltantes",
  "sugerenciasMedicas",
  "limitaciones",
  "disclaimer",
] as const

export type SectionKey = (typeof REQUIRED_SECTION_KEYS)[number]

/** Labels canónicos (el servidor los fija; no se confía en el label del cliente). */
export const SECTION_LABELS: Record<SectionKey, string> = {
  resumenClinico: "Resumen clínico",
  datosClinicosEstructurados: "Datos clínicos estructurados",
  triage: "Triage orientativo",
  diagnosticosDiferenciales: "Diagnósticos diferenciales sugeridos",
  pautasAlarma: "Pautas de alarma",
  preguntasFaltantes: "Preguntas faltantes",
  sugerenciasMedicas: "Sugerencias médicas a considerar",
  limitaciones: "Limitaciones",
  disclaimer: "Disclaimer",
}

/**
 * Contenido original de cada sección, extraído del ai_output YA validado con
 * clinicalAnalysisSchema. Única fuente de verdad del "original" persistido.
 */
export function buildSectionOriginals(analysis: ClinicalAnalysis): Record<SectionKey, unknown> {
  return {
    resumenClinico: analysis.analysis.resumenClinico,
    datosClinicosEstructurados: analysis.structuredData,
    triage: analysis.analysis.triage,
    diagnosticosDiferenciales: analysis.analysis.diagnosticosDiferenciales,
    pautasAlarma: analysis.analysis.pautasAlarma,
    preguntasFaltantes: analysis.analysis.preguntasFaltantes,
    sugerenciasMedicas: analysis.analysis.sugerenciasMedicas,
    limitaciones: analysis.analysis.limitaciones,
    disclaimer: analysis.analysis.disclaimer,
  }
}

export const validationActionSchema = z.enum(["accepted", "edited", "rejected"])
export type ValidationAction = z.infer<typeof validationActionSchema>

/**
 * Versión editada por el médico: SIEMPRE texto plano no vacío. La edición
 * reemplaza el contenido de la sección con lo que el médico escribió; el shape
 * estructurado original queda intacto en `original` (y en ai_output).
 */
export const editedTextSchema = z.string().trim().min(1, "La versión editada no puede estar vacía").max(20000)

/** Motivo/nota de rechazo: obligatoria cuando action = rejected. */
export const rejectionNoteSchema = z
  .string()
  .trim()
  .min(1, "El rechazo requiere un motivo o nota breve")
  .max(2000)

const sourceAiMetadataSchema = z
  .object({
    promptVersion: z.string().min(1),
    modelUsed: z.string().min(1),
  })
  .strict()

/**
 * Coherencia acción ↔ contenido final. Compartida entre el schema persistido y
 * el request: las combinaciones inválidas se rechazan con 400, nunca se guardan.
 * En el request, una sección `accepted` puede venir sin `final` (el servidor
 * copia el original); en el payload persistido `final` es obligatorio.
 */
function refineActionFinal(
  section: { action: ValidationAction; final?: unknown; note?: string },
  ctx: z.RefinementCtx,
  options: { requireAcceptedFinal: boolean } = { requireAcceptedFinal: true },
) {
  if (section.action === "rejected") {
    if (section.final !== null && section.final !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["final"],
        message: "Una sección rechazada no puede tener contenido final",
      })
    }
    if (!rejectionNoteSchema.safeParse(section.note ?? "").success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["note"],
        message: "Una sección rechazada requiere motivo o nota breve",
      })
    }
  }
  if (section.action === "edited" && !editedTextSchema.safeParse(section.final).success) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["final"],
      message: "Una sección editada requiere la versión editada (texto no vacío)",
    })
  }
  if (
    options.requireAcceptedFinal &&
    section.action === "accepted" &&
    (section.final === null || section.final === undefined)
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["final"],
      message: "Una sección aceptada debe conservar el contenido original como final",
    })
  }
}

/** Sección tal como se PERSISTE dentro de doctor_validated_output. */
export const sectionValidationSchema = z
  .object({
    sectionKey: z.enum(REQUIRED_SECTION_KEYS),
    label: z.string().min(1),
    action: validationActionSchema,
    original: z.unknown(),
    final: z.unknown().nullable(),
    note: z.string().max(2000).optional(),
  })
  .strict()
  .superRefine(refineActionFinal)

/** Exigir exactamente las secciones requeridas, sin duplicados ni faltantes. */
function refineRequiredSections(sections: Array<{ sectionKey: SectionKey }>, ctx: z.RefinementCtx) {
  const seen = new Set<SectionKey>()
  for (const section of sections) {
    if (seen.has(section.sectionKey)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sections"],
        message: `Sección duplicada: ${section.sectionKey}`,
      })
    }
    seen.add(section.sectionKey)
  }
  for (const key of REQUIRED_SECTION_KEYS) {
    if (!seen.has(key)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sections"],
        message: `Falta resolver la sección obligatoria: ${key}`,
      })
    }
  }
}

/**
 * Payload completo que se guarda en consultations.doctor_validated_output.
 * Permite reconstruir: qué generó la IA (original + sourceAiMetadata), qué
 * aceptó/editó/rechazó el médico (action/final/note por sección) y cuándo
 * (validatedByDoctorAt, espejo de validated_at).
 */
const clinicalValidationV1Schema = z
  .object({
    sourceAiMetadata: sourceAiMetadataSchema,
    sections: z.array(sectionValidationSchema).min(1),
    finalSummary: z.string().optional(),
    validationNotes: z.string().max(5000).optional(),
    // Next escribe UTC con Z; el cierre transaccional de PostgreSQL serializa
    // timestamptz con offset (+00:00). Ambos identifican un instante ISO válido.
    validatedByDoctorAt: z.string().datetime({ offset: true }),
    validationVersion: z.literal(CLINICAL_VALIDATION_VERSION),
  })
  .strict()
  .superRefine((value, ctx) => refineRequiredSections(value.sections, ctx))

/**
 * Body que acepta PATCH /api/consultations/[id]/validate. Sin `original`: el
 * servidor lo reconstruye desde el ai_output guardado (el cliente nunca es
 * fuente de verdad del análisis). `label` se acepta pero se ignora (el server
 * usa SECTION_LABELS). `final` solo se usa en `edited`; en `accepted` el server
 * copia el original; en `rejected` debe venir null/ausente.
 */
const clinicalValidationV1RequestSchema = z
  .object({
    sourceAiMetadata: sourceAiMetadataSchema,
    sections: z
      .array(
        z
          .object({
            sectionKey: z.enum(REQUIRED_SECTION_KEYS),
            label: z.string().min(1).optional(),
            action: validationActionSchema,
            final: z.unknown().nullable().optional(),
            note: z.string().trim().max(2000).optional(),
          })
          .strict()
          .superRefine((section, ctx) => refineActionFinal(section, ctx, { requireAcceptedFinal: false })),
      )
      .min(1),
    validationNotes: z.string().trim().max(5000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => refineRequiredSections(value.sections, ctx))

function refineMedicalReferences(result: z.infer<typeof medicalResultSchema>, ctx: z.RefinementCtx) {
  if (result.carePlan && !carePlanComplete(result.carePlan))
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Completá seguimiento y derivación",
      path: ["medicalResult", "carePlan"],
    })
  if (
    new Set(result.diagnosticos.map((d) => d.id)).size !== result.diagnosticos.length ||
    new Set(result.observaciones.map((o) => o.id)).size !== result.observaciones.length
  )
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Identificadores clínicos duplicados" })
  for (const observation of result.observaciones) {
    if (
      observation.evolucion === "nuevo"
        ? observation.referenciaConsulta !== null || observation.referenciaObservacion !== null
        : !observation.referenciaConsulta || !observation.referenciaObservacion
    )
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "La evolución requiere una referencia coherente" })
  }
}

function refinePersistedTriage(
  value: {
    sections: { sectionKey: SectionKey; action: ValidationAction; final?: unknown }[]
    medicalResult: z.infer<typeof medicalResultSchema>
  },
  ctx: z.RefinementCtx,
) {
  const triage = value.sections.find((s) => s.sectionKey === "triage")
  if (
    value.medicalResult.triage.origen === "ia_aceptada" &&
    (triage?.action !== "accepted" ||
      JSON.stringify(triage.final && (triage.final as { nivel?: unknown }).nivel) !==
        JSON.stringify(value.medicalResult.triage.nivel) ||
      (triage.final as { fundamento?: unknown })?.fundamento !== value.medicalResult.triage.fundamento)
  )
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "El triage IA debe coincidir con la sección aceptada",
    })
}

export const clinicalValidationV2Schema = clinicalValidationV1Schema
  .innerType()
  .extend({
    validationVersion: z.literal("clinical-validation.v2"),
    medicalResult: medicalResultSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    refineRequiredSections(value.sections, ctx)
    refineMedicalReferences(value.medicalResult, ctx)
    refinePersistedTriage(value, ctx)
  })

export const clinicalValidationV2RequestSchema = clinicalValidationV1RequestSchema
  .innerType()
  .extend({
    validationVersion: z.literal("clinical-validation.v2"),
    medicalResult: medicalResultSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    refineRequiredSections(value.sections, ctx)
    refineMedicalReferences(value.medicalResult, ctx)
  })
const guidedSectionSchema = sectionValidationSchema
  .innerType()
  .extend({ guided: guidedReviewSchema.optional() })
  .strict()
  .superRefine((s, ctx) => {
    refineActionFinal(s, ctx)
    if (s.guided && (s.guided.sectionKey !== s.sectionKey || s.action !== "edited" || guidedIssue(s.guided)))
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Edición guiada inválida" })
  })
const guidedRequestSectionSchema = clinicalValidationV1RequestSchema
  .innerType()
  .shape.sections.element.innerType()
  .extend({ guided: guidedReviewSchema.optional() })
  .strict()
  .superRefine((s, ctx) => {
    refineActionFinal(s, ctx, { requireAcceptedFinal: false })
    if (s.guided && (s.guided.sectionKey !== s.sectionKey || s.action !== "edited" || guidedIssue(s.guided)))
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Edición guiada inválida" })
  })
const v3base = clinicalValidationV1Schema
  .innerType()
  .extend({ validationVersion: z.literal("clinical-validation.v3"), sections: z.array(guidedSectionSchema) })
const v3request = clinicalValidationV1RequestSchema.innerType().extend({
  validationVersion: z.literal("clinical-validation.v3"),
  sections: z.array(guidedRequestSectionSchema),
})
const required = (v: { sections: { sectionKey: SectionKey }[] }, ctx: z.RefinementCtx) =>
  refineRequiredSections(v.sections, ctx)
export const clinicalValidationSchema = z.union([
  clinicalValidationV1Schema,
  clinicalValidationV2Schema,
  v3base.strict().superRefine(required),
  v3base
    .extend({ medicalResult: medicalResultSchema })
    .strict()
    .superRefine((v, ctx) => {
      required(v, ctx)
      refineMedicalReferences(v.medicalResult, ctx)
      refinePersistedTriage(v, ctx)
    }),
])
export const clinicalValidationRequestSchema = z.union([
  clinicalValidationV1RequestSchema,
  clinicalValidationV2RequestSchema,
  v3request.strict().superRefine(required),
  v3request
    .extend({ medicalResult: medicalResultSchema })
    .strict()
    .superRefine((v, ctx) => {
      required(v, ctx)
      refineMedicalReferences(v.medicalResult, ctx)
    }),
])
export type SectionValidation = z.infer<typeof sectionValidationSchema> | z.infer<typeof guidedSectionSchema>
export type ClinicalValidation = z.infer<typeof clinicalValidationSchema>
export type ClinicalValidationRequest = z.infer<typeof clinicalValidationRequestSchema>
export type ClinicalValidationRequestSection = ClinicalValidationRequest["sections"][number]
