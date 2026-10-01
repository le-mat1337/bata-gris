"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { getCurrentUser, isCurrentUserAdmin } from "@/lib/admin/auth"
import { createInvitationSchema, updateDoctorProfileSchema } from "@/lib/schemas/admin"
import { createInvitation, revokeInvitation } from "@/lib/admin/invitations"
import { createPasswordReset, revokePasswordReset } from "@/lib/admin/password-resets"
import { deactivateDoctor, reactivateDoctor, updateDoctorProfile } from "@/lib/admin/doctors"
import type { EditDoctorFormState, InviteFormState, ResetFormState } from "./form-state"

/**
 * Server actions del panel /admin. Cada una vuelve a verificar admin (defensa en
 * profundidad sobre el guard de la page). Errores genéricos al usuario; el invite
 * link se devuelve en el RESULTADO de la action (no en la URL) para no filtrar el
 * token en logs/historial del navegador — se muestra una sola vez.
 */

const GENERIC_ERROR = "No se pudo completar la acción. Intentá de nuevo."

async function buildAppUrl(path: string): Promise<string> {
  const h = await headers()
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")
  return `${proto}://${host}${path}`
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
  const parsed = createInvitationSchema.safeParse({
    email: formData.get("email"),
    name: formData.get("name"),
    licenseNumber: formData.get("licenseNumber") || "",
    hospitalId: formData.get("hospitalId"),
    role: formData.get("role"),
    expiresInDays: expiresRaw ? Number(expiresRaw) : undefined,
  })

  if (!parsed.success) {
    return {
      status: "error",
      message: "Datos inválidos. Revisá email, nombre, matrícula y (opcional) días de expiración.",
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
  const inviteLink = await buildAppUrl(`/invite/${result.rawToken}`)
  return {
    status: "success",
    message: "Invitación creada. Copiá el enlace ahora: se muestra una sola vez.",
    inviteLink,
  }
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
  const resetLink = await buildAppUrl(`/reset-password/${result.rawToken}`)
  return {
    status: "success",
    message: "Reset creado. Copiá el enlace ahora: se muestra una sola vez.",
    resetLink,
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
