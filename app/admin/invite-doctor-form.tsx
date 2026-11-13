"use client"

import { useActionState, useState } from "react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { createInvitationAction } from "./actions"
import { inviteFormInitialState, type InviteFormState } from "./form-state"

/**
 * Formulario "Invitar doctor". El invite link vuelve en el estado de la action
 * (no en la URL) y se muestra UNA sola vez para copiar manualmente. El admin se
 * lo pasa al médico por fuera del sistema (sin SMTP en este MVP).
 */
export function InviteDoctorForm({ hospitals }: { hospitals: { id: string; name: string }[] }) {
  const t = useTranslations("admin")
  const [role, setRole] = useState("doctor")
  const [state, formAction, pending] = useActionState<InviteFormState, FormData>(
    createInvitationAction,
    inviteFormInitialState,
  )

  return (
    <form action={formAction} className="space-y-4">
      {state.status === "error" && state.message && (
        <Alert className="border-red-200 bg-red-50">
          <AlertDescription className="text-red-800">{state.message}</AlertDescription>
        </Alert>
      )}

      {state.status === "success" && (
        <Alert className="border-green-200 bg-green-50">
          <AlertDescription className="space-y-2 text-green-900">
            <p>{state.message}</p>
            {state.inviteLink && (
              <Input
                readOnly
                value={state.inviteLink}
                onFocus={(e) => e.currentTarget.select()}
                className="bg-white font-mono text-xs"
                aria-label={t("legacy.inviteLinkLabel")}
              />
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          {t("legacy.hospital")}
          <select className="min-h-11 w-full rounded-md border p-2" name="hospitalId" required>
            <option value="">{t("legacy.selectHospital")}</option>
            {hospitals.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("inviteForm.role")}
          <select className="min-h-11 w-full rounded-md border p-2" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="doctor">{t("common.doctor")}</option>
            <option value="secretary">{t("common.secretary")}</option>
          </select>
        </label>
        <div className="space-y-2">
          <Label htmlFor="email">{t("common.email")}</Label>
          <Input id="email" name="email" type="email" autoComplete="off" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="name">{t("common.fullName")}</Label>
          <Input id="name" name="name" minLength={2} maxLength={120} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="licenseNumber">{t("common.license")}</Label>
          <Input id="licenseNumber" name="licenseNumber" minLength={role === "doctor" ? 2 : undefined} maxLength={40} required={role === "doctor"} disabled={role === "secretary"} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="expiresInDays">{t("legacy.expiresInDays")}</Label>
          <Input
            id="expiresInDays"
            name="expiresInDays"
            type="number"
            min={1}
            max={90}
            placeholder="14"
          />
        </div>
      </div>

      <Button tone="account" type="submit" disabled={pending}>
        {pending ? t("common.creating") : t("common.createInvitation")}
      </Button>
    </form>
  )
}
