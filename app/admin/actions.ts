"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { getCurrentUser, isCurrentUserAdmin } from "@/lib/admin/auth"
import { createInvitationSchema } from "@/lib/schemas/admin"
import { createInvitation, revokeInvitation } from "@/lib/admin/invitations"
import type { InviteFormState } from "./form-state"

/**
 * Server actions del panel /admin. Cada una vuelve a verificar admin (defensa en
 * profundidad sobre el guard de la page). Errores genéricos al usuario; el invite
 * link se devuelve en el RESULTADO de la action (no en la URL) para no filtrar el
 * token en logs/historial del navegador — se muestra una sola vez.
 */

const GENERIC_ERROR = "No se pudo completar la acción. Intentá de nuevo."

async function buildInviteLink(rawToken: string): Promise<string> {
  const h = await headers()
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000"
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")
  return `${proto}://${host}/invite/${rawToken}`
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
    licenseNumber: formData.get("licenseNumber"),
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
  const inviteLink = await buildInviteLink(result.rawToken)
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
