"use client"

import { useActionState } from "react"
import { useTranslations } from "next-intl"
import { AuthAlert } from "@/components/auth/auth-card"
import { NewPasswordFields } from "@/components/auth/new-password-fields"
import { resetPasswordAction } from "./actions"
import { resetPasswordFormInitialState, type ResetPasswordFormState } from "./form-state"

/**
 * Formulario de nueva contraseña. El token viaja en un campo oculto; el server lo
 * re-valida y consume.
 */
export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations("auth.reset")
  const [state, formAction] = useActionState<ResetPasswordFormState, FormData>(
    resetPasswordAction,
    resetPasswordFormInitialState,
  )

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      {state.status === "error" && state.message && (
        <AuthAlert>
          <p>{state.message}</p>
        </AuthAlert>
      )}
      <NewPasswordFields submitLabel={t("submit")} pendingLabel={t("submitting")} />
    </form>
  )
}
