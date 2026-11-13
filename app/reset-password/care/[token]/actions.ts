"use server"
import { getTranslations } from "next-intl/server"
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
  const t = await getTranslations("careAccess.reset")
  const parsed = carePasswordSchema.safeParse({
    password: form.get("password"),
    confirmation: form.get("confirmation"),
  })
  if (!parsed.success)
    return { message: t("passwordRules", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_BYTES }) }
  if (!careTokenSchema.safeParse(token).success) return { message: t("linkUnavailable") }
  const client = createAdminClient(),
    hash = hashInviteToken(token)
  async function lookup(fn: "care_reset_info" | "care_claim_reset") {
    const { data, error } = await client.rpc(fn, { p_hash: hash })
    // i18n-ignore: error interno; consumeCareReset lo convierte en «uncertain»
    if (error) throw Error("Uncertain reset")
    return data as { id: string; userId: string } | null
  }
  const result = await consumeCareReset({
    info: () => lookup("care_reset_info"),
    claim: () => lookup("care_claim_reset"),
    enabled: async (id) => {
      const { data, error } = await client.auth.admin.getUserById(id)
      // i18n-ignore: error interno; consumeCareReset lo convierte en «uncertain»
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
      // i18n-ignore: error interno; consumeCareReset lo convierte en «uncertain»
      if (error) throw Error("Uncertain reset completion")
      return data === true
    },
  })
  if (result === "used")
    return { done: true, message: t("saved") }
  return { message: result === "uncertain" ? t("uncertain") : t("rejected") }
}
