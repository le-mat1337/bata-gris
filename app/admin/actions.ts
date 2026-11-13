"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getLocale, getTranslations } from "next-intl/server"
import { accountLocaleOf } from "@/lib/auth/account-locale"
import { getCurrentUser, isCurrentUserAdmin } from "@/lib/admin/auth"
import { createInvitationSchema, updateDoctorProfileSchema } from "@/lib/schemas/admin"
import { createInvitation, renewInvitation, revokeInvitation } from "@/lib/admin/invitations"
import { createPasswordReset, revokePasswordReset } from "@/lib/admin/password-resets"
import { deactivateDoctor, reactivateDoctor, updateDoctorProfile } from "@/lib/admin/doctors"
import { appUrl } from "@/lib/auth/app-url"
import { sendMail, type MailResult } from "@/lib/mail/send"
import { staffInviteMail, staffResetMail } from "@/lib/mail/templates"
import type { EditDoctorFormState, InviteFormState, ResetFormState } from "./form-state"
import type { Translator } from "@/lib/i18n/types"

/**
 * Server actions del panel /admin. Cada una vuelve a verificar admin (defensa en
 * profundidad sobre el guard de la page). Errores genéricos al usuario; el invite
 * link se devuelve en el RESULTADO de la action (no en la URL) para no filtrar el
 * token en logs/historial del navegador — se muestra una sola vez.
 * Los textos salen en el idioma del pedido (getTranslations, ADR-042). Los correos (lib/mail/templates, tramo
 * web-auth) todavía no reciben idioma: cuando lo reciban, hay que pasarles el de quien recibe la invitación.
 */

/** Texto del resultado según haya salido el mail: el enlace se muestra siempre, una sola vez. */
function sentMessage(t: Translator<"admin">, mail: MailResult, email: string, what: "invitation" | "reset") {
  if (mail.ok) return t("common.sent", { what, email })
  if (mail.reason === "error") return t("actions.mailFailed")
  return t("actions.shareNow")
}

export async function createInvitationAction(
  _prevState: InviteFormState,
  formData: FormData,
): Promise<InviteFormState> {
  const t = await getTranslations("admin")
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return { status: "error", message: t("actions.genericError") }
  }

  const expiresRaw = formData.get("expiresInDays")
  // «Nuevo centro…» llega como hospitalId = "new" junto con el nombre del centro.
  const hospitalChoice = formData.get("hospitalId")
  const parsed = createInvitationSchema.safeParse({
    email: formData.get("email"),
    name: formData.get("name"),
    licenseNumber: formData.get("licenseNumber") || "",
    hospitalId: hospitalChoice && hospitalChoice !== "new" ? hospitalChoice : undefined,
    hospitalName: hospitalChoice === "new" ? formData.get("hospitalName") : undefined,
    role: formData.get("role"),
    expiresInDays: expiresRaw ? Number(expiresRaw) : undefined,
  })

  if (!parsed.success) {
    return {
      status: "error",
      message: t("actions.invalidInvitation"),
    }
  }

  const result = await createInvitation(parsed.data, user.id)
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "duplicate_pending" ? t("actions.duplicateInvitation") : t("actions.genericError"),
    }
  }

  revalidatePath("/admin")
  return invitationCreated(t, result.rawToken, result.invitation)
}

async function invitationCreated(
  t: Translator<"admin">,
  rawToken: string,
  invitation: { name: string; email: string; expires_at: string },
): Promise<InviteFormState> {
  const inviteLink = await appUrl(`/invite/${rawToken}`)
  const mail = await sendMail(invitation.email, staffInviteMail({ name: invitation.name, link: inviteLink, expiresAt: invitation.expires_at, locale: await getLocale() }))
  return {
    status: "success",
    message: sentMessage(t, mail, invitation.email, "invitation"),
    inviteLink,
    name: invitation.name,
    email: invitation.email,
    expiresAt: invitation.expires_at,
    mailSent: mail.ok,
  }
}

/** «Reenviar»: enlace nuevo con los mismos datos; el anterior deja de servir. */
export async function renewInvitationAction(
  _prevState: InviteFormState,
  formData: FormData,
): Promise<InviteFormState> {
  const t = await getTranslations("admin")
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return { status: "error", message: t("actions.genericError") }
  }
  const invitationId = formData.get("invitationId")
  if (!z.string().uuid().safeParse(invitationId).success) {
    return { status: "error", message: t("actions.genericError") }
  }
  const result = await renewInvitation(invitationId as string, user.id)
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "duplicate_pending" ? t("actions.duplicateOtherInvitation") : t("actions.renewFailed"),
    }
  }
  revalidatePath("/admin")
  return invitationCreated(t, result.rawToken, result.invitation)
}

export async function revokeInvitationAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return
  }

  const invitationId = formData.get("invitationId")
  if (typeof invitationId !== "string" || invitationId.length === 0) {
    return
  }

  await revokeInvitation(invitationId, user.id)
  revalidatePath("/admin")
}

export async function createPasswordResetAction(
  _prevState: ResetFormState,
  formData: FormData,
): Promise<ResetFormState> {
  const t = await getTranslations("admin")
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return { status: "error", message: t("actions.genericError") }
  }

  const doctorId = formData.get("doctorId")
  if (!z.string().uuid().safeParse(doctorId).success) {
    return { status: "error", message: t("actions.genericError") }
  }

  const result = await createPasswordReset(doctorId as string, user.id)
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "duplicate_pending"
          ? t("actions.resetDuplicate")
          : result.reason === "doctor_deactivated"
            ? t("actions.resetDeactivated")
            : t("actions.genericError"),
    }
  }

  revalidatePath("/admin")
  const resetLink = await appUrl(`/reset-password/${result.rawToken}`)
  const mail = await sendMail(result.doctor.email, staffResetMail({ name: result.doctor.name, link: resetLink, expiresAt: result.reset.expires_at, locale: await accountLocaleOf(doctorId as string) }))
  return {
    status: "success",
    message: sentMessage(t, mail, result.doctor.email, "reset"),
    resetLink,
    expiresAt: result.reset.expires_at,
    mailSent: mail.ok,
  }
}

export async function revokePasswordResetAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) return

  const resetId = formData.get("resetId")
  if (typeof resetId !== "string" || resetId.length === 0) return

  await revokePasswordReset(resetId, user.id)
  revalidatePath("/admin")
}

export async function deactivateDoctorAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) return

  const doctorId = formData.get("doctorId")
  if (!z.string().uuid().safeParse(doctorId).success) return

  await deactivateDoctor(doctorId as string, user.id)
  revalidatePath("/admin")
}

export async function reactivateDoctorAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) return

  const doctorId = formData.get("doctorId")
  if (!z.string().uuid().safeParse(doctorId).success) return

  await reactivateDoctor(doctorId as string, user.id)
  revalidatePath("/admin")
}

export async function updateDoctorProfileAction(
  _prevState: EditDoctorFormState,
  formData: FormData,
): Promise<EditDoctorFormState> {
  const t = await getTranslations("admin")
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return { status: "error", message: t("actions.genericError") }
  }

  const parsed = updateDoctorProfileSchema.safeParse({
    doctorId: formData.get("doctorId"),
    name: formData.get("name"),
    licenseNumber: formData.get("licenseNumber"),
  })
  if (!parsed.success) {
    return { status: "error", message: t("actions.invalidProfile") }
  }

  const ok = await updateDoctorProfile(parsed.data, user.id)
  if (!ok) {
    return { status: "error", message: t("actions.genericError") }
  }

  revalidatePath("/admin")
  return { status: "success", message: t("actions.profileUpdated") }
}
