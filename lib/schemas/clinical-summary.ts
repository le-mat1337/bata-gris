import { z } from "zod"
import { INPUT_MODES, MAX_RECORDING_SECONDS } from "@/lib/metrics/types"

/**
 * Schemas del resumen clínico (Sesión 8 — minimización legal).
 *
 * La transcripción literal de la consulta NO se persiste. La unidad que se
 * guarda es un RESUMEN CLÍNICO redactado/editado por el médico: no literal,
 * sin citas textuales, sin log conversacional, pero suficiente para alimentar
 * el análisis clínico orientativo.
 *
 * - `clinicalSummaryConfirmSchema`: body de PATCH /api/consultations/[id]/summary
 *   (lo que el médico confirma para persistir).
 * - `transcriptToSummarizeSchema`: body de POST /api/clinical-summary (la
 *   transcripción EFÍMERA que se manda a la IA para que sugiera un resumen;
 *   no se persiste ni se loguea).
 * - `clinicalSummaryGenerationSchema`: shape que devuelve la IA en la
 *   generación asistida (validado con Zod estricto).
 *
 * `.strict()` en todos: cualquier campo extra ⇒ rechazo total.
 */

/** Límites compartidos del resumen clínico persistible. */
const MIN_SUMMARY = 20
const MAX_SUMMARY = 20000

/**
 * Body de confirmación del resumen clínico (lo que se persiste).
 *
 * `clinicalSummary` es el ÚNICO contenido clínico. Los dos campos opcionales son
 * MÉTRICA TÉCNICA de uso (Sesión 14), no dato clínico ni transcripción:
 * - `recordingDurationSeconds`: duración aproximada de la grabación. Validada
 *   defensivamente: negativa o > 8 h ⇒ 400. Default 0 si se omite (carga manual).
 * - `inputMode`: modalidad de carga (audio/manual/mixed/unknown).
 * Ninguno se envía a OpenAI ni se loguea con su valor crudo.
 */
export const clinicalSummaryConfirmSchema = z
  .object({
    clinicalSummary: z
      .string()
      .trim()
      .min(MIN_SUMMARY, "El resumen clínico es demasiado breve")
      .max(MAX_SUMMARY, "El resumen clínico es demasiado largo"),
    recordingDurationSeconds: z
      .number()
      .int("La duración debe ser un entero de segundos")
      .min(0, "La duración no puede ser negativa")
      .max(MAX_RECORDING_SECONDS, "La duración supera el máximo permitido")
      .optional(),
    inputMode: z.enum(INPUT_MODES).optional(),
    expectedSummaryAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict()

export type ClinicalSummaryConfirm = z.infer<typeof clinicalSummaryConfirmSchema>

/**
 * Body del endpoint de resumen asistido por IA. La transcripción es EFÍMERA:
 * viaja al servidor solo para generar el resumen y NO se persiste ni se
 * loguea. Mínimo 1 (puede ser un texto breve); máximo amplio.
 */
export const transcriptToSummarizeSchema = z
  .object({
    transcript: z.string().trim().min(1, "Falta la transcripción a resumir").max(200000),
  })
  .strict()

export type TranscriptToSummarize = z.infer<typeof transcriptToSummarizeSchema>

/** Lo que la IA debe devolver en la generación asistida del resumen. */
export const clinicalSummaryGenerationSchema = z
  .object({
    clinicalSummary: z.string().min(MIN_SUMMARY).max(MAX_SUMMARY),
  })
  .strict()

export type ClinicalSummaryGeneration = z.infer<typeof clinicalSummaryGenerationSchema>
