"use client"

import { useActionState } from "react"
import { useTranslations } from "next-intl"
import { AuthAlert } from "@/components/auth/auth-card"
import { NewPasswordFields } from "@/components/auth/new-password-fields"
import { acceptInvitationAction } from "./actions"
import { acceptFormInitialState, type AcceptFormState } from "./form-state"

/**
 * Formulario para aceptar la invitación: los datos se muestran como resumen de solo
 * lectura (vienen de la invitación) y el médico define su contraseña. El token viaja
 * en un campo oculto; el server lo re-valida y crea la cuenta.
 */
export function AcceptInvitationForm({ token }: { token: string }) {
  const t = useTranslations("auth.invite")
  const [state, formAction] = useActionState<AcceptFormState, FormData>(acceptInvitationAction, acceptFormInitialState)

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
