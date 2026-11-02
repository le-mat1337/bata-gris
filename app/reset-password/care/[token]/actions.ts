"use server"
import { createAdminClient } from "@/lib/supabase/admin"
import { hashInviteToken } from "@/lib/admin/tokens"
import { carePasswordSchema, careTokenSchema } from "@/lib/care/contracts"
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from "@/lib/auth/password-policy"
import { consumeCareReset } from "@/lib/care/provisioning"
import type { CareFormState } from "@/components/care/password-form"
export async function resetCarePassword(
  token: string,
  _state: CareFormState,
  form: FormData,
): Promise<CareFormState> {
  const parsed = carePasswordSchema.safeParse({
    password: form.get("password"),
    confirmation: form.get("confirmation"),
  })
  if (!parsed.success)
    return {
      message: `Usá de ${PASSWORD_MIN_LENGTH} a ${PASSWORD_MAX_BYTES} caracteres (los acentos, la ñ y los emojis ocupan más) y confirmá la misma contraseña.`,
    }
  if (!careTokenSchema.safeParse(token).success) return { message: "Enlace no disponible." }
  const client = createAdminClient(),
    hash = hashInviteToken(token)
  async function lookup(fn: "care_reset_info" | "care_claim_reset") {
    const { data, error } = await client.rpc(fn, { p_hash: hash })
    if (error) throw Error("Uncertain reset")
    return data as { id: string; userId: string } | null
  }
  const result = await consumeCareReset({
    info: () => lookup("care_reset_info"),
    claim: () => lookup("care_claim_reset"),
    enabled: async (id) => {
      const { data, error } = await client.auth.admin.getUserById(id)
      if (error) throw Error("Cannot verify account")
      const banned = (data.user as { banned_until?: string } | null)?.banned_until
      return Boolean(data.user) && (!banned || Date.parse(banned) <= Date.now())
    },
    update: (id) => client.auth.admin.updateUserById(id, { password: parsed.data.password }),
    finish: async (id, outcome) => {
      const { data, error } = await client.rpc("care_finish_reset", {
        p_id: id,
        p_outcome: outcome,
      })
      if (error) throw Error("Uncertain reset completion")
      return data === true
    },
  })
  if (result === "used")
    return {
      done: true,
      message: "Contraseña guardada. Usala para ingresar a tu cuenta.",
    }
  return {
    message:
      result === "uncertain"
        ? "No pudimos confirmar el cambio. La contraseña puede haber cambiado. Probá ingresar; si no podés, pedí a administración que revoque este enlace y cree otro."
        : "Enlace no disponible o cambio rechazado. Pedí uno nuevo desde «¿Olvidaste tu contraseña?», en el ingreso.",
  }
}
