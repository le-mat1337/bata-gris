"use client"

import { useState } from "react"
import { Check, Circle } from "lucide-react"
import { useFormStatus } from "react-dom"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH, passwordBytes } from "@/lib/auth/password-policy"
import { cn } from "@/lib/utils"
import { PasswordInput } from "./password-input"

/**
 * Contraseña nueva + repetición con los requisitos verificados mientras se escribe
 * (mockup 02). El botón se habilita al cumplirlos; la validación real sigue en el servidor.
 */
export function NewPasswordFields({ submitLabel, pendingLabel }: { submitLabel: string; pendingLabel: string }) {
  const t = useTranslations("auth.password")
  const [password, setPassword] = useState("")
  const [repeat, setRepeat] = useState("")
  const tooLong = passwordBytes(password) > PASSWORD_MAX_BYTES
  const lengthOk = password.length >= PASSWORD_MIN_LENGTH && !tooLong
  const matchOk = repeat.length > 0 && password === repeat
  const rules = [
    {
      ok: lengthOk,
      label: t("lengthRule", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_BYTES }),
      detail: tooLong ? t("tooLongDetail") : undefined,
    },
    { ok: matchOk, label: t("matchRule") },
  ]
  return (
    <>
      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-body-sm font-semibold">
          {t("newLabel")}
        </label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          aria-describedby="password-rules"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirmPassword" className="block text-body-sm font-semibold">
          {t("repeatLabel")}
        </label>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          aria-describedby="password-rules"
          value={repeat}
          onChange={(event) => setRepeat(event.target.value)}
        />
      </div>
      <ul id="password-rules" className="space-y-1.5 text-body-sm" aria-live="polite" aria-label={t("rulesLabel")}>
        {rules.map((rule) => (
          <li key={rule.label} className={cn("flex items-start gap-2", rule.ok ? "text-ok-ink" : "text-ink-muted")}>
            {rule.ok ? (
              <Check className="mt-0.5 size-[1.125rem] shrink-0" aria-hidden="true" />
            ) : (
              <Circle className="mt-0.5 size-[1.125rem] shrink-0 p-1" aria-hidden="true" />
            )}
            <span>
              {rule.label}
              <span className="sr-only">
                {" "}
                {rule.ok ? t("met") : t("pending")}
              </span>
              {rule.detail && <span className="block">{rule.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      <SubmitButton disabled={!lengthOk || !matchOk} label={submitLabel} pendingLabel={pendingLabel} />
    </>
  )
}

export function SubmitButton({ label, pendingLabel, disabled }: { label: string; pendingLabel: string; disabled?: boolean }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" size="lg" className="w-full px-4 text-body" disabled={disabled || pending} aria-busy={pending || undefined}>
      {pending ? pendingLabel : label}
    </Button>
  )
}
