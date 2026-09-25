import { z } from "zod"
import { INTERCONSULTATION_DECISIONS, isValidFollowUpDate } from "@/lib/consultations/follow-up"

/**
 * Schema del body de PATCH /api/consultations/[id]/follow-up (Sesión 13).
 *
 * `.strict()` en todos los objetos: cualquier campo extra ⇒ rechazo total (400).
 *
 * El cliente SOLO manda decisiones:
 * - `followUp`: próxima consulta (decisión del médico). Si `required = true`,
 *   `date` es obligatoria, real y no anterior a hoy. Si `required = false`, el
 *   handler limpia la fecha (acá se tolera que venga null/omitida).
 * - `interconsultation`: decisión médica (+ especialidad/nota opcionales). El
 *   cliente NUNCA envía score/umbral/sugerencia: eso se deriva server-side del
 *   `ai_output` guardado.
 */

const MAX_NOTES = 2000
const MAX_SPECIALTY = 200

/** String opcional y nullable: lo persiste el handler tras normalizar `""`→null. */
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional()

export const followUpRequestSchema = z
  .object({
    followUp: z
      .object({
        required: z.boolean(),
        date: z.string().trim().nullable().optional(),
        notes: optionalText(MAX_NOTES),
      })
      .strict(),
    interconsultation: z
      .object({
        decision: z.enum(INTERCONSULTATION_DECISIONS),
        specialty: z.string().max(MAX_SPECIALTY).nullable().optional(),
        notes: optionalText(MAX_NOTES),
      })
      .strict(),
  })
  .strict()
  .superRefine((data, ctx) => {
    // Próxima consulta requerida ⇒ fecha válida y no anterior a hoy.
    if (data.followUp.required) {
      const date = data.followUp.date
      if (!date || date.trim() === "" || !isValidFollowUpDate(date)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["followUp", "date"],
          message: "La fecha de próxima consulta es obligatoria, debe ser válida y no anterior a hoy",
        })
      }
    }
    // required = false: NO se valida `date` (el handler la limpia a null).
  })

export type FollowUpRequest = z.infer<typeof followUpRequestSchema>
