"use server"

import { passwordSchema } from "@/lib/auth/password-policy"
import { redirect } from "next/navigation"
import { z } from "zod"
import { consumePasswordReset } from "@/lib/admin/password-resets"
import type { ResetPasswordFormState } from "./form-state"

/**
 * Consumo del reset de contraseña. Importa lib/admin/password-resets, que usa
 * el cliente service role SOLO para esta acción de user-management (cambiar la
 * contraseña vía Auth Admin). Errores siempre genéricos: no se revela si el
 * token existe, venció, fue revocado o ya se usó.
 */

const GENERIC_ERROR = "No se pudo actualizar la contraseña. Contactá al administrador."

// Contraseña mínima de 12 caracteres (igual que el alta por invitación).
const resetSchema = z
  .object({
    token: z.string().min(1),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Las contraseñas no coinciden.",
    path: ["confirmPassword"],
  })

export async function resetPasswordAction(
  _prevState: ResetPasswordFormState,
  formData: FormData,
): Promise<ResetPasswordFormState> {
  const parsed = resetSchema.safeParse({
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
        "La contraseña debe tener de 12 a 72 caracteres y coincidir con la confirmación.",
    }
  }

  const result = await consumePasswordReset(parsed.data.token, parsed.data.password)
  if (!result.ok) {
    return { status: "error", message: GENERIC_ERROR }
  }

  redirect("/login?message=" + encodeURIComponent("Contraseña actualizada. Ya podés iniciar sesión."))
}
