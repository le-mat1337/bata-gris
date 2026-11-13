import { getTranslations } from "next-intl/server"
import { AuthCard, AuthHeading } from "@/components/auth/auth-card"
import { getPasswordResetByRawToken } from "@/lib/admin/password-resets"
import { InvalidLink } from "@/components/auth/invalid-link"
import { ResetPasswordForm } from "./reset-form"

/**
 * Ruta pública /reset-password/<token> (sin sesión; marcada pública en el proxy).
 * Valida el token server-side: si no es válido/vigente (o el médico está
 * desactivado), error genérico que no revela el motivo. Si es válido, muestra el
 * email de la cuenta y el formulario de contraseña nueva.
 */

// Depende del token y del estado del reset: nunca cachear.
export const dynamic = "force-dynamic"

export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const reset = await getPasswordResetByRawToken(token)
  const t = await getTranslations("auth")

  if (!reset) return <InvalidLink>{t("invalidLink.reset")}</InvalidLink>

  return (
    <AuthCard>
      <div className="space-y-6">
        <AuthHeading title={t("reset.title")}>
          {t.rich("reset.forAccount", {
            email: reset.email,
            b: (chunks) => <strong className="break-all font-semibold text-ink">{chunks}</strong>,
          })}
        </AuthHeading>
        <ResetPasswordForm token={token} />
      </div>
    </AuthCard>
  )
}
