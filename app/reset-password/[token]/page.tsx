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

  if (!reset)
    return (
      <InvalidLink>
        Puede haber vencido o ya haberse usado. Pedile a administración un enlace nuevo para restablecer la contraseña.
      </InvalidLink>
    )

  return (
    <AuthCard>
      <div className="space-y-6">
        <AuthHeading title="Elegí una contraseña nueva">
          Para la cuenta <strong className="break-all font-semibold text-ink">{reset.email}</strong>.
        </AuthHeading>
        <ResetPasswordForm token={token} />
      </div>
    </AuthCard>
  )
}
