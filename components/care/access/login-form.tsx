"use client"
import { useActionState, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { signInCare, type StaffSignInState } from "@/app/(auth)/login/actions"
import { CarePasswordInput } from "../password-form"
import { CareAlert } from "../frame/pieces"

const MESSAGES = {
  credentials: (
    <p>
      <strong className="font-medium">No pudimos ingresar con esos datos.</strong> Revisá el email y la contraseña.
    </p>
  ),
  device: <p>No pudimos comprobar los avisos de este navegador. Reintentá con conexión.</p>,
}

/** Ingreso del cuidado (mockup 15): el error queda en la pantalla y el email escrito. */
export function CareLoginForm({ next, notice }: { next: string | null; notice?: { error?: string; message?: string } }) {
  const [state, action, pending] = useActionState<StaffSignInState, FormData>(signInCare, {})
  const [email, setEmail] = useState("")
  const password = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (state.attempt) password.current?.focus()
  }, [state.attempt])
  return (
    <>
      {state.error ? (
        <CareAlert>{MESSAGES[state.error]}</CareAlert>
      ) : notice?.error ? (
        <CareAlert>
          <p>{notice.error}</p>
        </CareAlert>
      ) : notice?.message ? (
        <CareAlert tone="info" role="status">
          <p>{notice.message}</p>
        </CareAlert>
      ) : null}
      <form action={action} className="space-y-4">
        <input type="hidden" name="care" value="1" />
        {next && <input type="hidden" name="next" value={next} />}
        <div>
          <label className="cuidado-label" htmlFor="email">
            Tu email
          </label>
          <input id="email" name="email" type="email" className="cuidado-field" autoComplete="email" placeholder="tu@mail.com" spellCheck={false} maxLength={320} required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="cuidado-label" htmlFor="password">
            Contraseña
          </label>
          <CarePasswordInput ref={password} id="password" name="password" autoComplete="current-password" maxLength={128} required />
        </div>
        <button type="submit" className="cuidado-btn w-full" disabled={pending} aria-busy={pending || undefined}>
          {pending ? "Ingresando…" : "Ingresar"}
          {!pending && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
        </button>
      </form>
    </>
  )
}

export function InviteReturnLink({ href }: { href: string }) {
  return (
    <p className="text-center text-[0.9375rem]">
      ¿Todavía no tenés cuenta?{" "}
      <Link className="cuidado-link inline-flex min-h-11 items-center" href={href}>
        Creala
      </Link>
    </p>
  )
}
