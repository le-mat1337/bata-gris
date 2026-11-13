"use client"
import { forwardRef, useActionState, useState, type ComponentProps } from "react"
import Link from "next/link"
import { ArrowRight, Check, Circle, Eye, EyeOff } from "lucide-react"
import { useTranslations } from "next-intl"
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordBytes } from "@/lib/auth/password-policy"
import { CareAlert } from "./frame/pieces"
export type CareFormState = { message?: string; done?: boolean }

/** Contraseña con botón para mostrarla (objetivo de 44 px con nombre accesible). */
export const CarePasswordInput = forwardRef<HTMLInputElement, Omit<ComponentProps<"input">, "type">>(function CarePasswordInput(props, ref) {
  const t = useTranslations("careAccess.password")
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <input ref={ref} type={visible ? "text" : "password"} className="cuidado-field pr-14" {...props} />
      <button type="button" aria-label={t("show")} aria-pressed={visible} aria-controls={props.id} onClick={() => setVisible((v) => !v)} className="cuidado-btn-ghost absolute right-1 top-1/2 h-11 w-11 -translate-y-1/2 justify-center p-0 text-care-muted">
        {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
      </button>
    </div>
  )
})

/** Contraseña nueva + repetición con los requisitos tildados mientras se escribe; el servidor vuelve a validar. */
export function CarePasswordForm({ action, mode }: { action: (state: CareFormState, form: FormData) => Promise<CareFormState>; mode: "signup" | "reset" }) {
  const t = useTranslations("careAccess.password")
  const [state, submit, pending] = useActionState(action, {})
  const [password, setPassword] = useState("")
  const [repeat, setRepeat] = useState("")
  if (state.done)
    return (
      <>
        <CareAlert tone="ok" role="status">
          {state.message}
        </CareAlert>
        <Link className="cuidado-btn w-full" href="/login?care=1&modo=ingresar">
          {t("signIn")}
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </Link>
      </>
    )
  const tooLong = passwordBytes(password) > PASSWORD_MAX_BYTES
  const lengthOk = password.length >= PASSWORD_MIN_LENGTH && !tooLong
  const matchOk = repeat.length > 0 && password === repeat
  const rules = [
    { ok: lengthOk, label: t("ruleLength", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_BYTES }), detail: tooLong ? t("ruleLengthDetail") : undefined },
    { ok: matchOk, label: t("ruleMatch") },
  ]
  return (
    <form action={submit} className="space-y-4">
      {state.message && <CareAlert>{state.message}</CareAlert>}
      <div>
        <label className="cuidado-label" htmlFor="care-password">
          {mode === "reset" ? t("newPassword") : t("password")}
        </label>
        <CarePasswordInput id="care-password" name="password" autoComplete="new-password" required aria-describedby="care-password-rules" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div>
        <label className="cuidado-label" htmlFor="care-confirmation">
          {t("confirm")}
        </label>
        <CarePasswordInput id="care-confirmation" name="confirmation" autoComplete="new-password" required aria-describedby="care-password-rules" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
      </div>
      <ul id="care-password-rules" className="space-y-1 text-[0.9375rem]" aria-label={t("rules")} aria-live="polite">
        {rules.map((r) => (
          <li key={r.label} className={`flex items-start gap-2 ${r.ok ? "text-care-green-ink" : "text-care-muted"}`}>
            {r.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 p-0.5" aria-hidden="true" />}
            <span>
              {r.label}
              <span className="sr-only">{r.ok ? t("ruleMet") : t("rulePending")}</span>
              {r.detail && <span className="block">{r.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      <button type="submit" className="cuidado-btn w-full" disabled={pending || !lengthOk || !matchOk} aria-busy={pending || undefined}>
        {pending ? t("wait") : mode === "signup" ? t("createAccount") : t("savePassword")}
        {!pending && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
      </button>
    </form>
  )
}

export function CareAcceptForm({ action }: { action: (state: CareFormState, form: FormData) => Promise<CareFormState> }) {
  const t = useTranslations("careAccess.password")
  const [state, submit, pending] = useActionState(action, {})
  return (
    <form action={submit} className="space-y-3">
      {state.message && <CareAlert>{state.message}</CareAlert>}
      <button type="submit" className="cuidado-btn w-full" disabled={pending} aria-busy={pending || undefined}>
        {pending ? t("checking") : t("acceptInvitation")}
        {!pending && <ArrowRight className="h-5 w-5" aria-hidden="true" />}
      </button>
    </form>
  )
}
