import { z } from "zod"

/**
 * Contrato de creación de invitación de médico (panel /admin).
 * `.strict()`: cualquier campo extra ⇒ rechazo total (coherente con el resto
 * de los schemas del repo). El email se normaliza a lowercase + trim.
 */
export const createInvitationSchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email()
      .max(320),
    name: z.string().trim().min(2).max(120),
    licenseNumber: z.string().trim().max(40).default(""),
    hospitalId: z.string().uuid(),
    role: z.enum(["doctor", "secretary"]).default("doctor"),
    // Días hasta el vencimiento. Opcional; default 14 (lo aplica el caller).
    expiresInDays: z.number().int().min(1).max(90).optional(),
  })
  .strict().refine(v => v.role === "secretary" || v.licenseNumber.length >= 2, "La matrícula es obligatoria para médicos")

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>

/** Días de validez por defecto de una invitación si el admin no especifica otro. */
export const DEFAULT_INVITATION_DAYS = 14

/** Días de validez por defecto de un reset de contraseña (más corto que invitación). */
export const DEFAULT_PASSWORD_RESET_DAYS = 3

/**
 * Edición del perfil profesional de un médico desde /admin (Sesión 17).
 * Solo nombre + matrícula; el email de login NO se toca.
 */
export const updateDoctorProfileSchema = z
  .object({
    doctorId: z.string().uuid(),
    name: z.string().trim().min(2).max(120),
    licenseNumber: z.string().trim().min(2).max(40),
  })
  .strict()

export type UpdateDoctorProfileInput = z.infer<typeof updateDoctorProfileSchema>
