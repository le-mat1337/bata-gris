import { z } from "zod"

/**
 * Feedback opcional del médico sobre el análisis IA (Sesión 18).
 * Rating binario + comentario libre opcional. `.strict()`: campo extra ⇒ rechazo.
 * El comentario puede contener texto clínico: se persiste en la consulta (RLS)
 * pero NUNCA viaja a OpenAI, ni a logs/audit, ni al analytics admin.
 */

export const AI_FEEDBACK_RATINGS = ["useful", "not_useful"] as const
export type AiFeedbackRating = (typeof AI_FEEDBACK_RATINGS)[number]

export const AI_FEEDBACK_COMMENT_MAX = 2000

export const aiFeedbackRequestSchema = z
  .object({
    rating: z.enum(AI_FEEDBACK_RATINGS),
    comment: z.string().trim().max(AI_FEEDBACK_COMMENT_MAX).optional(),
  })
  .strict()

export type AiFeedbackRequest = z.infer<typeof aiFeedbackRequestSchema>
