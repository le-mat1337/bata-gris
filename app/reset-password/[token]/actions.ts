"use server"

import { PASSWORD_RULE_VALUES, passwordSchema } from "@/lib/auth/password-policy"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { z } from "zod"
import { isMessageKey, translateMessage } from "@/lib/i18n/server"
import type { LoginMessageCode } from "@/lib/auth/login-notice"
import { consumePasswordReset } from "@/lib/admin/password-resets"
import type { ResetPasswordFormState } from "./form-state"

/**
 * Consumo del reset de contraseña. Importa lib/admin/password-resets, que usa
 * el cliente service role SOLO para esta acción de user-management (cambiar la
 * contraseña vía Auth Admin). Errores siempre genéricos: no se revela si el
 * token existe, venció, fue revocado o ya se usó.
 */

// Contraseña de 8 a 72 caracteres (igual que el alta por invitación).
const resetSchema = z
  .object({
    token: z.string().min(1),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "auth.validation.passwordMismatch",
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
    // Los mensajes propios del esquema son claves (lib/auth/password-policy.ts) y se traducen con el idioma del
    // pedido; el mensaje por defecto de zod (en inglés, campo ausente) se reemplaza por el general.
    return {
      status: "error",
      message:
        passwordIssue && isMessageKey(passwordIssue.message)
          ? await translateMessage(passwordIssue.message, PASSWORD_RULE_VALUES)
          : (await getTranslations("auth.password"))("invalid", PASSWORD_RULE_VALUES),
    }
  }

  const result = await consumePasswordReset(parsed.data.token, parsed.data.password)
  if (!result.ok) {
    return { status: "error", message: (await getTranslations("auth.reset"))("error") }
  }

  // Código, no texto: la página de ingreso lo traduce (lib/auth/login-notice.ts).
  const done: LoginMessageCode = "password_updated"
  redirect(`/login?message=${done}`)
}
