import "server-only"

import { getLocale } from "next-intl/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { DEFAULT_LOCALE, toLocale, type AppLocale } from "@/lib/i18n/config"

/**
 * Idioma inicial de una cuenta nueva (ADR-042): el del pedido en que se crea o entra por primera vez (aceptar la
 * invitación, primer ingreso con Google). La RPC `account_locale_init` (solo service role) no cambia nada si la cuenta
 * ya eligió un idioma. Nunca bloquea el ingreso: si falla, se registra sin datos personales y el proxy sigue usando
 * la cookie.
 */
export async function initAccountLocale(userId: string) {
  try {
    const { error } = await createAdminClient().rpc("account_locale_init", { p_user: userId, p_locale: await getLocale() })
    if (error) console.error("[auth] account locale init failed", { code: error.code })
  } catch {
    console.error("[auth] account locale init failed", { code: "exception" })
  }
}

/**
 * Idioma de una cuenta existente para un correo que inicia otra persona (recuperación desde administración):
 * la preferencia guardada; sin preferencia, español. Un error de lectura no frena el correo.
 */
export async function accountLocaleOf(userId: string): Promise<AppLocale> {
  try {
    const { data } = await createAdminClient().from("account_preferences").select("ui_locale").eq("user_id", userId).maybeSingle()
    return toLocale(data?.ui_locale) ?? DEFAULT_LOCALE
  } catch {
    return DEFAULT_LOCALE
  }
}
