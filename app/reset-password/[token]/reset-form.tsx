"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { resetPasswordAction } from "./actions"
import { resetPasswordFormInitialState, type ResetPasswordFormState } from "./form-state"

/**
 * Formulario de nueva contraseña: el médico ve el email de la cuenta (solo
 * lectura) y define la contraseña nueva. El token viaja en un campo oculto;
 * el server lo re-valida y consume.
 */
export function ResetPasswordForm({ token, email }: { token: string; email: string }) {
  const [state, formAction, pending] = useActionState<ResetPasswordFormState, FormData>(
    resetPasswordAction,
    resetPasswordFormInitialState,
  )

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />

      {state.status === "error" && state.message && (
        <Alert className="border-red-200 bg-red-50">
          <AlertDescription className="text-red-800">{state.message}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" value={email} disabled />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Nueva contraseña (mínimo 12 caracteres)</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirmPassword">Repetir contraseña</Label>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={12}
          required
        />
      </div>

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Actualizando…" : "Actualizar contraseña"}
      </Button>
    </form>
  )
}
