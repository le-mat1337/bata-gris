"use server"
import { redirect } from "next/navigation"
import { getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { carePasswordSchema } from "@/lib/care/contracts"
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from "@/lib/auth/password-policy"
import { careInvitation, acceptCareInvitation } from "@/lib/care/invitations"
import { provisionCareAccount } from "@/lib/care/provisioning"
import type { CareFormState } from "@/components/care/password-form"

export async function createCareAccount(
  token: string,
  _state: CareFormState,
  form: FormData,
): Promise<CareFormState> {
  const t = await getTranslations("careAccess.invite")
  const parsed = carePasswordSchema.safeParse({
    password: form.get("password"),
    confirmation: form.get("confirmation"),
  })
  if (!parsed.success)
    return { message: t("passwordRules", { min: PASSWORD_MIN_LENGTH, max: PASSWORD_MAX_BYTES }) }
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (user)
    return { message: t("sessionOpen") }
  let accepted = false
  try {
    const invitation = await careInvitation(token)
    if (!invitation || invitation.status !== "pending")
      return { message: t("unavailableAskAdmin") }
    const result = await provisionCareAccount({
      create: async () => {
        const { data, error } = await createAdminClient().auth.admin.createUser({
          email: invitation.email,
          password: parsed.data.password,
          email_confirm: true,
        })
        return { id: data.user?.id ?? null, error }
      },
      accept: (id) => acceptCareInvitation(token, id),
    })
    if (result === "accepted") {
      const login = await client.auth.signInWithPassword({
        email: invitation.email,
        password: parsed.data.password,
      })
      accepted = !login.error
    }
  } catch {
    /* A lost response never authorizes deleting or replacing an account. */
  }
  if (accepted) redirect("/cuidado/perfil?nuevo=1")
  return { message: t("signupFailed") }
}
export async function acceptCareAccount(
  token: string,
  _state: CareFormState,
  _form: FormData,
): Promise<CareFormState> {
  void _state
  void _form
  const t = await getTranslations("careAccess.invite")
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) return { message: t("signInToAccept") }
  let accepted = false
  try {
    accepted = await acceptCareInvitation(token, user.id)
  } catch {
    return { message: t("acceptUnverified") }
  }
  if (accepted) {
    // A returning account (reinvited after a revocation) already did the profile onboarding.
    const { data } = await client.rpc("care_personal_profile_read")
    redirect((data as { version?: number } | null)?.version ? "/cuidado" : "/cuidado/perfil?nuevo=1")
  }
  return { message: t("acceptRejected") }
}
