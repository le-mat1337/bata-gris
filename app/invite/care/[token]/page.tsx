import type { Viewport } from "next"
import { createClient } from "@/lib/supabase/server"
import { careInvitation, maskCareEmail } from "@/lib/care/invitations"
import Link from "next/link"
import { CircleAlert, Link2Off, Mail } from "lucide-react"
import { CareAccessFrame, CareAccessPage } from "@/components/care/access-frame"
import { AccessNotice, CareAlert } from "@/components/care/frame/pieces"
import { CareAcceptForm, CarePasswordForm } from "@/components/care/password-form"
import { createCareAccount, acceptCareAccount } from "./actions"
import { PILOT_NOTICE } from "@/lib/brand"
export const dynamic = "force-dynamic"
export const metadata = {
  title: "Invitación · Bata Gris",
  referrer: "no-referrer",
  icons: { icon: [{ url: "/care/brand/favicon.png", type: "image/png" }], apple: "/care/brand/apple-touch-icon.png" },
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }
export default async function CareInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  let invitation
  try {
    invitation = await careInvitation(token)
  } catch {
    return (
      <CareAccessPage>
        <AccessNotice icon={<CircleAlert className="h-8 w-8" />} tone="danger" title="No pudimos comprobar el enlace" actions={<a className="cuidado-btn w-full" href={`/invite/care/${token}`}>Reintentar</a>}>
          <p className="text-care-muted">Reintentá en unos momentos.</p>
        </AccessNotice>
      </CareAccessPage>
    )
  }
  if (!invitation)
    return (
      <CareAccessPage>
        <AccessNotice icon={<Link2Off className="h-8 w-8" />} tone="danger" title="Enlace no disponible" actions={<Link className="cuidado-btn-outline w-full" href="/login?care=1&modo=ingresar">Ir al ingreso</Link>}>
          <p className="text-care-muted">Pedile a quien te invitó que la revise o que cree otra.</p>
          <p className="text-[0.9375rem] text-care-muted">El enlace puede haber vencido, haberse usado o estar incompleto. Administración puede crearte uno nuevo.</p>
        </AccessNotice>
      </CareAccessPage>
    )
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  const next = `/invite/care/${token}`
  const matching = user?.email?.trim().toLowerCase() === invitation.email
  const summary = (
    <div className="flex items-center gap-3 rounded-2xl bg-care-purple-soft p-4">
      <Mail className="h-5 w-5 shrink-0 text-care-purple-ink" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium">Invitación para {maskCareEmail(invitation.email)}</p>
        <p className="text-[0.9375rem] text-care-muted">{user ? `Sesión actual: ${user.email}` : "La cuenta se crea con el correo de la invitación."}</p>
      </div>
    </div>
  )
  return (
    <CareAccessFrame title={user ? "Tu invitación" : "Creá tu cuenta"} description="Así podés entrar de nuevo si cambiás de celular." back="/login/cuidado">
      {summary}
      {user ? (
        <>
          {matching ? <CareAcceptForm action={acceptCareAccount.bind(null, token)} /> : <CareAlert>Esta invitación corresponde a otra cuenta. Cerrá esta sesión e ingresá con el correo destinatario.</CareAlert>}
          <form action="/logout" method="post">
            <input type="hidden" name="next" value={next} />
            <button className="cuidado-btn-outline w-full">Cerrar sesión y volver al enlace</button>
          </form>
        </>
      ) : (
        <>
          {invitation.status === "pending" && <p className="text-[0.9375rem] text-care-muted">{PILOT_NOTICE}</p>}
          {invitation.status === "pending" && <CarePasswordForm mode="signup" action={createCareAccount.bind(null, token)} />}
          {invitation.status === "accepted" && <CareAlert tone="info" role="status">Esta invitación ya fue aceptada. Ingresá con tu cuenta para entrar a tu espacio de cuidado.</CareAlert>}
          <p className="text-center text-[0.9375rem]">
            ¿Ya tenés cuenta?{" "}
            <Link className="cuidado-link inline-flex min-h-11 items-center" href={`/login?care=1&next=${encodeURIComponent(next)}`}>
              Ingresá
            </Link>
          </p>
          <p className="text-center text-[0.9375rem]">
            <Link className="cuidado-link inline-flex min-h-11 items-center" href="/login/recuperar?care=1">
              ¿Olvidaste tu contraseña?
            </Link>
          </p>
        </>
      )}
    </CareAccessFrame>
  )
}
