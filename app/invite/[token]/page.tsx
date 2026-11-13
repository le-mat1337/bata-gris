import { AuthCard, AuthHeading, AI_NOTICE } from "@/components/auth/auth-card"
import { getTranslations } from "next-intl/server"
import { getInvitationByRawToken } from "@/lib/admin/invitations"
import { InvalidLink } from "@/components/auth/invalid-link"
import { AcceptInvitationForm } from "./accept-form"

/**
 * Ruta pública /invite/<token> (sin sesión; marcada pública en el proxy).
 * Valida el token server-side: si no es válido/vigente, muestra un error genérico
 * (no revela si no existe, venció, fue revocado o ya se usó). Si es válido, muestra
 * los datos de la invitación y el formulario para definir contraseña.
 */

// Depende del token y del estado de la invitación: nunca cachear.
export const dynamic = "force-dynamic"

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const invitation = await getInvitationByRawToken(token)
  const tBrand = await getTranslations("common.brand")

  if (!invitation)
    return (
      <InvalidLink>Puede haber vencido o ya haberse usado. Pedile a administración una invitación nueva.</InvalidLink>
    )

  return (
    <AuthCard wide>
      <div className="space-y-6">
        <AuthHeading title="Activá tu cuenta">Revisá tus datos y elegí una contraseña.</AuthHeading>
        <div className="space-y-3">
          <dl className="grid gap-3 rounded-control bg-surface-muted p-4 text-body-sm sm:grid-cols-[8.5rem_1fr]">
            <dt className="text-ink-muted">Email</dt>
            <dd className="break-all font-medium">{invitation.email}</dd>
            <dt className="text-ink-muted">Nombre y apellido</dt>
            <dd className="break-words font-medium">{invitation.name}</dd>
            {invitation.licenseNumber && (
              <>
                <dt className="text-ink-muted">Matrícula</dt>
                <dd className="font-medium [font-variant-numeric:tabular-nums]">{invitation.licenseNumber}</dd>
              </>
            )}
          </dl>
          <p className="text-body-sm text-ink-muted">Podés corregir nombre y matrícula después, en Mi perfil.</p>
          <p className="text-body-sm text-ink-muted">{tBrand("pilotNotice")}</p>
        </div>
        <AcceptInvitationForm token={token} />
        <p className="text-meta text-ink-subtle">{AI_NOTICE}</p>
      </div>
    </AuthCard>
  )
}
