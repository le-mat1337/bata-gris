"use client"

import { useActionState, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { CircleAlert } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Field } from "@/components/ui/field"
import { saveProfile } from "./actions"
import { profileInitialState, type ProfileFormState, type ProfileValues } from "./form-state"

const same = (a: ProfileValues, b: ProfileValues) =>
  a.name.trim() === b.name.trim() && a.license_number.trim() === b.license_number.trim()

/**
 * Datos editables del perfil (mockup 03). `first`: primer ingreso, la matrícula se pide para
 * entrar y al guardar continúa a Inicio. En edición se queda en la página con «Perfil guardado».
 */
export function ProfileForm({
  mode,
  initial,
  email,
}: {
  mode: "doctor" | "secretary" | "first"
  initial: ProfileValues
  email?: string
}) {
  const t = useTranslations("profile.form")
  const router = useRouter()
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(saveProfile, profileInitialState)
  const [values, setValues] = useState(initial)
  const baseline = state.status === "saved" && state.values ? state.values : initial
  const changed = !same(values, baseline)
  const first = mode === "first"

  useEffect(() => {
    if (state.status !== "saved") return
    toast.success(t("saved"))
    router.refresh()
    // Solo un guardado nuevo dispara el aviso; `t` no cambia mientras la pantalla está abierta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status, state.savedAt, router])

  const set = (key: keyof ProfileValues) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((current) => ({ ...current, [key]: event.target.value }))

  return (
    <form
      action={action}
      noValidate
      aria-labelledby={first ? undefined : "perfil-datos"}
      className={
        first
          ? "flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-card sm:p-6"
          : "flex flex-col gap-4 rounded-card border border-line bg-surface p-5 sm:p-6"
      }
    >
      {!first && (
        <h2 id="perfil-datos" className="text-block">
          {mode === "doctor" ? t("professionalTitle") : t("yourTitle")}
        </h2>
      )}
      {first && email && (
        <dl className="grid gap-2 rounded-control bg-surface-muted p-3 text-body-sm sm:grid-cols-[5rem_1fr]">
          <dt className="text-ink-muted">{t("email")}</dt>
          <dd className="break-all font-medium">{email}</dd>
        </dl>
      )}
      {state.status === "error" && state.message && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-control border border-danger-border bg-danger-soft p-3 text-body-sm text-danger-ink"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{state.message}</p>
        </div>
      )}
      <Field id="name" label={t("name")} error={state.status === "error" ? state.fieldErrors?.name : undefined}>
        <input
          name="name"
          className="field-input"
          autoComplete="name"
          maxLength={120}
          value={values.name}
          onChange={set("name")}
        />
      </Field>
      {mode !== "secretary" && (
        <Field
          id="license_number"
          label={t("license")}
          hint={first ? undefined : t("licenseHint")}
          error={state.status === "error" ? state.fieldErrors?.license_number : undefined}
        >
          <input
            name="license_number"
            className="field-input"
            maxLength={40}
            value={values.license_number}
            onChange={set("license_number")}
          />
        </Field>
      )}
      {first ? (
        <Button type="submit" size="lg" className="w-full px-4 text-body" disabled={pending} aria-busy={pending || undefined}>
          {pending ? t("saving") : t("saveAndContinue")}
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button type="submit" className="px-5 text-body-sm" disabled={!changed || pending} aria-busy={pending || undefined}>
            {pending ? t("saving") : t("saveChanges")}
          </Button>
          {!changed && !pending && <span className="text-body-sm text-ink-muted">{t("enabledOnChange")}</span>}
        </div>
      )}
    </form>
  )
}
