import "server-only"
import { createAdminClient } from "@/lib/supabase/admin"
import { hashInviteToken } from "@/lib/admin/tokens"
import { careTokenSchema } from "./contracts"
import { CareError } from "./server"

export function maskCareEmail(email: string) {
  const [local, domain] = email.split("@")
  return `${local.slice(0, 1)}•••@${domain.slice(0, 1)}•••.${domain.split(".").at(-1)}`
}
export async function careInvitation(
  token: string,
): Promise<{ email: string; status: string } | null> {
  if (!careTokenSchema.safeParse(token).success) return null
  const { data, error } = await createAdminClient().rpc("care_invitation_info", {
    p_hash: hashInviteToken(token),
  })
  if (error) throw new CareError(503, "No pudimos comprobar el enlace. Reintentá.")
  return data
}
export async function acceptCareInvitation(token: string, verifiedUserId: string) {
  if (!careTokenSchema.safeParse(token).success) return false
  const { data, error } = await createAdminClient().rpc("care_accept", {
    p_hash: hashInviteToken(token),
    p_user: verifiedUserId,
  })
  if (error)
    throw new CareError(
      503,
      "No pudimos confirmar la aceptación. Ingresá y volvé a intentarlo con este enlace.",
    )
  return data?.status === 200
}
