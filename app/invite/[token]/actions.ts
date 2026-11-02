"use server"

import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordSchema } from "@/lib/auth/password-policy"
import { redirect } from "next/navigation"
import { z } from "zod"
import { acceptInvitation } from "@/lib/admin/invitations"
import type { AcceptFormState } from "./form-state"

/**
 * Aceptación de invitación. Importa lib/admin/invitations, que usa el cliente
 * service role SOLO para esta acción de user-management (crear el auth user + RPC
 * transaccional). El email/nombre/matrícula salen de la invitación, no del form.
 * Errores siempre genéricos: no se revela si el token existe, venció o el email ya
 * estaba registrado.
 */

const GENERIC_ERROR = "No se pudo aceptar la invitación. Contactá al administrador."

// Contraseña de 8 a 72 caracteres (lib/auth/password-policy.ts).
const acceptSchema = z
  .object({
    token: z.string().min(1),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Las contraseñas no coinciden.",
    path: ["confirmPassword"],
  })

export async function acceptInvitationAction(
  _prevState: AcceptFormState,
  formData: FormData,
): Promise<AcceptFormState> {
  const parsed = acceptSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  })

  if (!parsed.success) {
    const passwordIssue = parsed.error.issues.find(
      (i) => i.path[0] === "password" || i.path[0] === "confirmPassword",
    )
    return {
      status: "error",
      message:
        passwordIssue?.message ??
        `La contraseña debe tener de ${PASSWORD_MIN_LENGTH} a ${PASSWORD_MAX_BYTES} caracteres y coincidir con la confirmación.`,
    }
  }

  const result = await acceptInvitation(parsed.data.token, parsed.data.password)
  if (!result.ok) {
    return { status: "error", message: GENERIC_ERROR }
  }

  redirect("/login?message=" + encodeURIComponent("Cuenta creada. Ya podés iniciar sesión."))
}
