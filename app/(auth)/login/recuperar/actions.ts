"use server"

import { getLocale } from "next-intl/server"
import { emailSchema } from "@/lib/care/contracts"
import { createAdminClient } from "@/lib/supabase/admin"
import { generateInviteToken, hashInviteToken } from "@/lib/admin/tokens"
import { appUrl } from "@/lib/auth/app-url"
import { mailEnabled, sendMail } from "@/lib/mail/send"
import { careResetMail, staffResetMail } from "@/lib/mail/templates"

export type RecoverState = { status: "idle" | "sent" | "limited" | "error"; attempt?: number }

/**
 * «¿Olvidaste tu contraseña?» (ADR-034). Crea el mismo enlace de un solo uso que genera
 * administración y lo manda por mail. La respuesta es igual exista o no la cuenta: la RPC
 * `self_password_reset` solo la puede llamar el service role y su resultado no sale de acá. El mail sale en el
 * idioma del pedido (ADR-042): la persona no tiene sesión y pidió el enlace desde esta pantalla.
 */
export async function requestPasswordReset(prev: RecoverState, formData: FormData): Promise<RecoverState> {
  const email = emailSchema.safeParse(formData.get("email"))
  if (!email.success || !mailEnabled()) return { status: "error", attempt: (prev.attempt ?? 0) + 1 }
  const token = generateInviteToken()
  const { data, error } = await createAdminClient().rpc("self_password_reset", {
    p_mail: email.data,
    p_token_hash: hashInviteToken(token),
  })
  if (error || !data) return { status: "error", attempt: (prev.attempt ?? 0) + 1 }
  if (data.status === 429) return { status: "limited" }
  if (data.status === 200 && (data.kind === "staff" || data.kind === "care")) {
    const link = await appUrl(data.kind === "staff" ? `/reset-password/${token}` : `/reset-password/care/${token}`)
    const mail = (data.kind === "staff" ? staffResetMail : careResetMail)({ name: data.name, link, expiresAt: data.expiresAt, locale: await getLocale() })
    await sendMail(email.data, mail)
  }
  return { status: "sent" }
}
