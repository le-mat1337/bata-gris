import { z } from "zod"

/**
 * Tipos y contrato de la capa de métricas de uso (Sesión 14).
 *
 * Principio innegociable (ver docs/SECURITY_AND_PRIVACY.md): las métricas son
 * AGREGADAS y NO clínicas. Este módulo define el dominio cerrado de eventos, la
 * metadata PERMITIDA (todo lo demás se descarta) y los límites técnicos. No hay
 * lugar en estos tipos para contenido clínico ni PII: lo que el schema no
 * permite, no se persiste.
 */

/** Tope defensivo de duración técnica (8 horas), en segundos. Espeja la constraint SQL. */
export const MAX_RECORDING_SECONDS = 28800

/** Modalidad de carga de la consulta (métrica técnica, no dato clínico). */
export const INPUT_MODES = ["unknown", "audio", "manual", "mixed"] as const
export type InputMode = (typeof INPUT_MODES)[number]

/** Dominio cerrado de eventos de uso. Espeja la constraint SQL de la migración 0008. */
export const USAGE_EVENT_TYPES = [
  "consultation_created",
  "clinical_summary_confirmed",
  "clinical_analysis_generated",
  "clinical_analysis_validated",
  "followup_updated",
  "final_report_downloaded",
  "recording_used",
  "manual_input_used",
  "ai_feedback_submitted",
] as const
export type UsageEventType = (typeof USAGE_EVENT_TYPES)[number]

/**
 * Metadata PERMITIDA en un evento de uso. `.strict()`: cualquier clave fuera de
 * esta lista se rechaza (la metadata se descarta entera y se loguea el código,
 * sin romper el flujo clínico). Todas las claves son técnicas/agregables; NINGUNA
 * admite texto libre clínico, nombres ni identificadores.
 *
 * Prohibido por diseño (no tiene clave acá): resumen clínico, transcripción,
 * output IA, prompts, nombres, DNI, email, teléfono, dirección, notas
 * médicas/seguimiento, especialidad de interconsulta.
 */
export const usageEventMetadataSchema = z
  .object({
    status: z.string().max(40).optional(),
    inputMode: z.enum(INPUT_MODES).optional(),
    hasRecordingDuration: z.boolean().optional(),
    validationActionCounts: z
      .object({
        accepted: z.number().int().min(0),
        edited: z.number().int().min(0),
        rejected: z.number().int().min(0),
      })
      .strict()
      .optional(),
    format: z.literal("pdf").optional(),
    promptVersion: z.string().max(80).optional(),
    modelUsed: z.string().max(80).optional(),
    interconsultationSuggestedByScore: z.boolean().optional(),
    interconsultationScore: z.number().int().min(1).max(4).nullable().optional(),
    followUpRequired: z.boolean().optional(),
    hasFollowUpDate: z.boolean().optional(),
    hasFollowUpNotes: z.boolean().optional(),
    interconsultationDecision: z.enum(["pending", "accepted", "dismissed", "not_applicable"]).optional(),
    hasInterconsultationNotes: z.boolean().optional(),
    // Feedback IA (Sesión 18): el rating es agregable y no clínico; el
    // comentario JAMÁS tiene clave acá (prohibido por diseño).
    aiFeedbackRating: z.enum(["useful", "not_useful"]).optional(),
    hasAiFeedbackComment: z.boolean().optional(),
  })
  .strict()

export type UsageEventMetadata = z.infer<typeof usageEventMetadataSchema>

/** Resumen agregado de uso del médico (no clínico). Base para dashboards futuros. */
export interface DoctorUsageSummary {
  totalConsultations: number
  summarizedConsultations: number
  aiGeneratedConsultations: number
  validatedConsultations: number
  totalRecordingDurationSeconds: number
  totalRecordingHours: number
  averageRecordingDurationSeconds: number
  lastActivityAt: string | null
  pdfDownloads: number
  manualInputConsultations: number
  audioInputConsultations: number
}

/** Punto de la serie diaria de consultas creadas (no clínico). */
export interface DoctorUsageDailyPoint {
  /** Fecha `YYYY-MM-DD` (UTC). */
  date: string
  consultationsCreated: number
}
