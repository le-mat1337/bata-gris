import type { Viewport } from "next"
import { createClient } from "@/lib/supabase/server"
import { careInvitation, maskCareEmail } from "@/lib/care/invitations"
import { CareAccessFrame } from "@/components/care/access-frame"
import { CareAcceptForm, CarePasswordForm } from "@/components/care/password-form"
import { createCareAccount, acceptCareAccount } from "./actions"
export const dynamic = "force-dynamic"
export const metadata = {
  title: "Bata Gris",
  referrer: "no-referrer",
  icons: { icon: [{ url: "/care/brand/favicon.png", type: "image/png" }], apple: "/care/brand/apple-touch-icon.png" },
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FBFAFD" }
export default async function CareInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  let invitation
  try {
    invitation = await careInvitation(token)
  } catch {
    return (
      <CareAccessFrame title="No pudimos comprobar el enlace">
        <p className="care-alert" role="alert">
          Reintentá en unos momentos.
        </p>
        <a className="care-btn" href={`/invite/care/${token}`}>
          Reintentar
        </a>
      </CareAccessFrame>
    )
  }
  if (!invitation)
    return (
      <CareAccessFrame title="Enlace no disponible">
        <p className="care-sub">Contactá a administración para revisar tu invitación.</p>
      </CareAccessFrame>
    )
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  const next = `/invite/care/${token}`
  const matching = user?.email?.trim().toLowerCase() === invitation.email
  return (
    <CareAccessFrame
      title={user ? "Tu invitación" : "Creá tu cuenta"}
      description="Así podés entrar de nuevo si cambiás de celular."
    >
      <div className="care-field">
        <label htmlFor="auth-codigo">Código de invitación</label>
        <input className="care-input" id="auth-codigo" type="password" value={token} readOnly aria-describedby="auth-codigo-help" />
        <span id="auth-codigo-help" className="proto-sr">Es el código de tu enlace de invitación.</span>
      </div>
      <div className="care-field">
        <label htmlFor="auth-email">Tu email</label>
        <input className="care-input" id="auth-email" value={maskCareEmail(invitation.email)} readOnly />
      </div>
      {user ? (
        <>
          <p className="care-note">Sesión actual: {user.email}</p>
          {matching ? (
            <CareAcceptForm action={acceptCareAccount.bind(null, token)} />
          ) : (
            <p className="care-alert" role="alert">
              Esta invitación corresponde a otra cuenta. Cerrá esta sesión e ingresá con el correo
              destinatario.
            </p>
          )}
          <form action="/logout" method="post">
            <input type="hidden" name="next" value={next} />
            <button className="care-btn care-btn-secondary">
              Cerrar sesión y volver al enlace
            </button>
          </form>
        </>
      ) : (
        <>
          {invitation.status === "pending" && (
            <CarePasswordForm mode="signup" action={createCareAccount.bind(null, token)} />
          )}
          {invitation.status === "accepted" && (
            <p className="care-alert" role="status">
              Esta invitación ya fue aceptada. Ingresá con tu cuenta para entrar a tu espacio de cuidado.
            </p>
          )}
          <p className="care-toggle">
            ¿Ya tenés cuenta?<a href={`/login?care=1&next=${encodeURIComponent(next)}`}>Ingresá</a>
          </p>
          <p className="care-note">
            La cuenta se crea con el correo de la invitación. Si necesitás recuperar tu contraseña,
            contactá a administración.
          </p>
        </>
      )}
    </CareAccessFrame>
  )
}
