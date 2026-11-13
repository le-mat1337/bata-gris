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
    // Opcional: el médico la completa en /profile al entrar (el layout protegido lo manda ahí).
    licenseNumber: z.string().trim().max(40).default(""),
    // Un hospital existente o el nombre de un centro nuevo que se crea con la invitación.
    hospitalId: z.string().uuid().optional(),
    hospitalName: z.string().trim().min(2).max(160).optional(),
    role: z.enum(["doctor", "secretary"]).default("doctor"),
    // Días hasta el vencimiento. Opcional; default 14 (lo aplica el caller).
    expiresInDays: z.number().int().min(1).max(90).optional(),
  })
  .strict()
  // Mensajes como clave (ADR-042): se traducen donde se muestren, con translateMessage o t().
  .refine((v) => (v.hospitalId === undefined) !== (v.hospitalName === undefined), "admin.validation.hospitalChoice")
  .refine((v) => v.licenseNumber.length === 0 || v.licenseNumber.length >= 2, "admin.validation.licenseMin")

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
