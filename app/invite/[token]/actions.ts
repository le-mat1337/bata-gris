"use server"

import { PASSWORD_RULE_VALUES, passwordSchema } from "@/lib/auth/password-policy"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { z } from "zod"
import { isMessageKey, translateMessage } from "@/lib/i18n/server"
import type { LoginMessageCode } from "@/lib/auth/login-notice"
import { initAccountLocale } from "@/lib/auth/account-locale"
import { acceptInvitation } from "@/lib/admin/invitations"
import type { AcceptFormState } from "./form-state"

/**
 * Aceptación de invitación. Importa lib/admin/invitations, que usa el cliente
 * service role SOLO para esta acción de user-management (crear el auth user + RPC
 * transaccional). El email/nombre/matrícula salen de la invitación, no del form.
 * Errores siempre genéricos: no se revela si el token existe, venció o el email ya
 * estaba registrado.
 */

// Contraseña de 8 a 72 caracteres (lib/auth/password-policy.ts).
const acceptSchema = z
  .object({
    token: z.string().min(1),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "auth.validation.passwordMismatch",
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

  const result = await acceptInvitation(parsed.data.token, parsed.data.password)
  if (!result.ok) {
    return { status: "error", message: (await getTranslations("auth.invite"))("error") }
  }
  // La cuenta nueva toma el idioma con que se aceptó la invitación (ADR-042). acceptInvitation todavía no devuelve
  // el id (lib/admin/invitations.ts): cuando lo haga, se usa; mientras tanto, el idioma queda en la cookie.
  const userId = "userId" in result && typeof result.userId === "string" ? result.userId : null
  if (userId) await initAccountLocale(userId)

  // Código, no texto: la página de ingreso lo traduce (lib/auth/login-notice.ts).
  const done: LoginMessageCode = "account_created"
  redirect(`/login?message=${done}`)
}
