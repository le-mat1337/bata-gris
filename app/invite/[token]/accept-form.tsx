"use client"

import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { acceptInvitationAction } from "./actions"
import { acceptFormInitialState, type AcceptFormState } from "./form-state"

/**
 * Formulario para aceptar la invitación: el médico ve sus datos (solo lectura,
 * vienen de la invitación) y define su contraseña. El token viaja en un campo
 * oculto; el server lo re-valida y crea la cuenta.
 */
export function AcceptInvitationForm({
  token,
  email,
  name,
  licenseNumber,
}: {
  token: string
  email: string
  name: string
  licenseNumber: string
}) {
  const [state, formAction, pending] = useActionState<AcceptFormState, FormData>(
    acceptInvitationAction,
    acceptFormInitialState,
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
        <Label htmlFor="name">Nombre y apellido</Label>
        <Input id="name" value={name} disabled />
      </div>
      {licenseNumber && <div className="space-y-2">
        <Label htmlFor="licenseNumber">Matrícula</Label>
        <Input id="licenseNumber" value={licenseNumber} disabled />
      </div>}
      <div className="space-y-2">
        <Label htmlFor="password">Contraseña (mínimo 12 caracteres)</Label>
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
        {pending ? "Creando cuenta…" : "Aceptar invitación y crear cuenta"}
      </Button>
    </form>
  )
}
