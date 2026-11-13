"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { useTranslations } from "next-intl"
import { AuthAlert } from "@/components/auth/auth-card"
import { PasswordInput } from "@/components/auth/password-input"
import { SubmitButton } from "@/components/auth/new-password-fields"
import { signInStaff, type StaffSignInState } from "./actions"

/** Ingreso profesional (mockup 02): sin mínimo de longitud; el servidor valida. `notice` llega ya traducido. */
export function LoginForm({ notice }: { notice?: { error?: string; message?: string } }) {
  const t = useTranslations("auth")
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
        <AuthAlert>
          <p>
            {state.error === "credentials"
              ? t.rich("login.errors.credentials", { b: (chunks) => <strong className="font-semibold">{chunks}</strong> })
              : t("login.errors.device")}
          </p>
        </AuthAlert>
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
            {t("emailLabel")}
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
            {t("login.passwordLabel")}
          </label>
          <PasswordInput ref={password} id="password" name="password" autoComplete="current-password" maxLength={128} required />
        </div>
        <SubmitButton label={t("login.submit")} pendingLabel={t("login.submitting")} />
      </form>
    </>
  )
}
