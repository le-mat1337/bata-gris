"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { AuthAlert } from "@/components/auth/auth-card"
import { PasswordInput } from "@/components/auth/password-input"
import { SubmitButton } from "@/components/auth/new-password-fields"
import { signInStaff, type StaffSignInState } from "./actions"

const MESSAGES = {
  credentials: (
    <p>
      <strong className="font-semibold">No pudimos ingresar con esos datos.</strong> Revisá el email y la contraseña.
    </p>
  ),
  device: <p>No pudimos comprobar los avisos de este navegador. Reintentá con conexión.</p>,
}

/** Ingreso profesional (mockup 02): sin mínimo de longitud; el servidor valida. */
export function LoginForm({ notice }: { notice?: { error?: string; message?: string } }) {
  const [state, action] = useActionState<StaffSignInState, FormData>(signInStaff, {})
  // Controlado: React vacía los campos no controlados al terminar la acción; el email queda escrito.
  const [email, setEmail] = useState("")
  const password = useRef<HTMLInputElement>(null)

  // Tras un error la contraseña queda vacía y con el foco para reintentar.
  useEffect(() => {
    if (state.attempt) password.current?.focus()
  }, [state.attempt])

  return (
    <>
      {state.error ? (
        <AuthAlert>{MESSAGES[state.error]}</AuthAlert>
      ) : notice?.error ? (
        <AuthAlert>
          <p>{notice.error}</p>
        </AuthAlert>
      ) : notice?.message ? (
        <AuthAlert tone="info">{notice.message}</AuthAlert>
      ) : null}
      <form action={action} className="flex flex-col gap-4">
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-body-sm font-semibold">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            spellCheck={false}
            maxLength={320}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="field-input"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="password" className="block text-body-sm font-semibold">
            Contraseña
          </label>
          <PasswordInput ref={password} id="password" name="password" autoComplete="current-password" maxLength={128} required />
        </div>
        <SubmitButton label="Ingresar" pendingLabel="Ingresando…" />
      </form>
    </>
  )
}
