"use client"
import { useActionState, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowRight } from "lucide-react"
import { useTranslations } from "next-intl"
import { signInCare, type StaffSignInState } from "@/app/(auth)/login/actions"
import { CarePasswordInput } from "../password-form"
import { CareAlert } from "../frame/pieces"

/** Ingreso del cuidado (mockup 15): el error queda en la pantalla y el email escrito. */
export function CareLoginForm({ next, notice }: { next: string | null; notice?: { error?: string; message?: string } }) {
  const t = useTranslations("careAccess.login")
  const [state, action, pending] = useActionState<StaffSignInState, FormData>(signInCare, {})
  const [email, setEmail] = useState("")
  const password = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (state.attempt) password.current?.focus()
  }, [state.attempt])
  return (
    <>
      {state.error ? (
        <CareAlert>
          <p>{state.error === "credentials" ? t.rich("credentialsError", { b: (c) => <strong className="font-medium">{c}</strong> }) : t("deviceError")}</p>
        </CareAlert>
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
            {t("email")}
          </label>
          <input id="email" name="email" type="email" className="cuidado-field" autoComplete="email" placeholder={t("emailPlaceholder")} spellCheck={false} maxLength={320} required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="cuidado-label" htmlFor="password">
            {t("password")}
          </label>
          <CarePasswordInput ref={password} id="password" name="password" autoComplete="current-password" maxLength={128} required />
        </div>
        <button type="submit" className="cuidado-btn w-full" disabled={pending} aria-busy={pending || undefined}>
          {pending ? t("submitting") : t("submit")}
          {!pending && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
        </button>
      </form>
    </>
  )
}

export function InviteReturnLink({ href }: { href: string }) {
  const t = useTranslations("careAccess.login")
  return (
    <p className="text-center text-[0.9375rem]">
      {t("noAccount")}{" "}
      <Link className="cuidado-link inline-flex min-h-11 items-center" href={href}>
        {t("createIt")}
      </Link>
    </p>
  )
}
