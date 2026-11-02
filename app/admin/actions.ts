"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getCurrentUser, isCurrentUserAdmin } from "@/lib/admin/auth"
import { createInvitationSchema, updateDoctorProfileSchema } from "@/lib/schemas/admin"
import { createInvitation, renewInvitation, revokeInvitation } from "@/lib/admin/invitations"
import { createPasswordReset, revokePasswordReset } from "@/lib/admin/password-resets"
import { deactivateDoctor, reactivateDoctor, updateDoctorProfile } from "@/lib/admin/doctors"
import { appUrl } from "@/lib/auth/app-url"
import { sendMail, type MailResult } from "@/lib/mail/send"
import { staffInviteMail, staffResetMail } from "@/lib/mail/templates"
import type { EditDoctorFormState, InviteFormState, ResetFormState } from "./form-state"

/**
 * Server actions del panel /admin. Cada una vuelve a verificar admin (defensa en
 * profundidad sobre el guard de la page). Errores genéricos al usuario; el invite
 * link se devuelve en el RESULTADO de la action (no en la URL) para no filtrar el
 * token en logs/historial del navegador — se muestra una sola vez.
 */

const GENERIC_ERROR = "No se pudo completar la acción. Intentá de nuevo."

/** Texto del resultado según haya salido el mail: el enlace se muestra siempre, una sola vez. */
function sentMessage(mail: MailResult, email: string, what: string) {
  if (mail.ok) return `Le mandamos ${what} por mail a ${email}. Si no le llega, compartile el enlace:`
  if (mail.reason === "error") return `No pudimos mandar el mail. Compartile el enlace ahora: se muestra una sola vez.`
  return `Listo. Mandale el enlace ahora: se muestra una sola vez.`
}

export async function createInvitationAction(
  _prevState: InviteFormState,
  formData: FormData,
): Promise<InviteFormState> {
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return { status: "error", message: GENERIC_ERROR }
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
      message: "Datos inválidos. Revisá hospital, nombre, email y (opcional) matrícula y días de vencimiento.",
    }
  }

  const result = await createInvitation(parsed.data, user.id)
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "duplicate_pending"
          ? "Ya existe una invitación pendiente para ese email."
          : GENERIC_ERROR,
    }
  }

  revalidatePath("/admin")
  return invitationCreated(result.rawToken, result.invitation)
}

async function invitationCreated(
  rawToken: string,
  invitation: { name: string; email: string; expires_at: string },
): Promise<InviteFormState> {
  const inviteLink = await appUrl(`/invite/${rawToken}`)
  const mail = await sendMail(invitation.email, staffInviteMail({ name: invitation.name, link: inviteLink, expiresAt: invitation.expires_at }))
  return {
    status: "success",
    message: sentMessage(mail, invitation.email, "la invitación"),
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
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return { status: "error", message: GENERIC_ERROR }
  }
  const invitationId = formData.get("invitationId")
  if (!z.string().uuid().safeParse(invitationId).success) {
    return { status: "error", message: GENERIC_ERROR }
  }
  const result = await renewInvitation(invitationId as string, user.id)
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "duplicate_pending"
          ? "Ya existe otra invitación pendiente para ese email."
          : "No se pudo crear el enlace nuevo. La invitación puede haberse aceptado o el hospital estar inactivo.",
    }
  }
  revalidatePath("/admin")
  return invitationCreated(result.rawToken, result.invitation)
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
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return { status: "error", message: GENERIC_ERROR }
  }

  const doctorId = formData.get("doctorId")
  if (!z.string().uuid().safeParse(doctorId).success) {
    return { status: "error", message: GENERIC_ERROR }
  }

  const result = await createPasswordReset(doctorId as string, user.id)
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "duplicate_pending"
          ? "Ya existe un reset pendiente para este médico. Revocalo antes de crear otro."
          : result.reason === "doctor_deactivated"
            ? "La cuenta está desactivada: reactivala antes de resetear la contraseña."
            : GENERIC_ERROR,
    }
  }

  revalidatePath("/admin")
  const resetLink = await appUrl(`/reset-password/${result.rawToken}`)
  const mail = await sendMail(result.doctor.email, staffResetMail({ name: result.doctor.name, link: resetLink, expiresAt: result.reset.expires_at }))
  return {
    status: "success",
    message: sentMessage(mail, result.doctor.email, "el enlace de recuperación"),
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
  const user = await getCurrentUser()
  if (!user || !(await isCurrentUserAdmin())) {
    return { status: "error", message: GENERIC_ERROR }
  }

  const parsed = updateDoctorProfileSchema.safeParse({
    doctorId: formData.get("doctorId"),
    name: formData.get("name"),
    licenseNumber: formData.get("licenseNumber"),
  })
  if (!parsed.success) {
    return { status: "error", message: "Datos inválidos. Revisá nombre y matrícula." }
  }

  const ok = await updateDoctorProfile(parsed.data, user.id)
  if (!ok) {
    return { status: "error", message: GENERIC_ERROR }
  }

  revalidatePath("/admin")
  return { status: "success", message: "Perfil actualizado." }
}
