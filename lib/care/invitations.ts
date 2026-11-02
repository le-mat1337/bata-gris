import "server-only"
import { createAdminClient } from "@/lib/supabase/admin"
import { hashInviteToken } from "@/lib/admin/tokens"
import { careTokenSchema } from "./contracts"
import { CareError } from "./server"

export function maskCareEmail(email: string) {
  const [local, domain] = email.split("@")
  return `${local.slice(0, 1)}•••@${domain.slice(0, 1)}•••.${domain.split(".").at(-1)}`
}
// El mismo enlace /invite/care/<token> sirve para dos invitaciones: a un círculo (CU-01, CU-10) o,
// desde ADR-034, a una cuenta de cuidado sin ficha. Los tokens son únicos: se prueba una y después la otra.
export async function careInvitation(
  token: string,
): Promise<{ email: string; status: string } | null> {
  if (!careTokenSchema.safeParse(token).success) return null
  const client = createAdminClient(),
    p_hash = hashInviteToken(token)
  for (const fn of ["care_invitation_info", "care_account_invitation_info"] as const) {
    const { data, error } = await client.rpc(fn, { p_hash })
    if (error) throw new CareError(503, "No pudimos comprobar el enlace. Reintentá.")
    if (data) return data
  }
  return null
}
export async function acceptCareInvitation(token: string, verifiedUserId: string) {
  if (!careTokenSchema.safeParse(token).success) return false
  const client = createAdminClient(),
    p_hash = hashInviteToken(token)
  for (const fn of ["care_accept", "care_account_accept"] as const) {
    const { data, error } = await client.rpc(fn, { p_hash, p_user: verifiedUserId })
    if (error)
      throw new CareError(
        503,
        "No pudimos confirmar la aceptación. Ingresá y volvé a intentarlo con este enlace.",
      )
    if (data?.status === 200) return true
    // Solo «no existe» pasa a la otra clase de invitación; otra cuenta o un vínculo activo cortan acá.
    if (data?.code !== "unavailable") return false
  }
  return false
}
