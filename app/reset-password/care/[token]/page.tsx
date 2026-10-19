import type { Viewport } from "next"
import { createAdminClient } from "@/lib/supabase/admin"
import { hashInviteToken } from "@/lib/admin/tokens"
import { careTokenSchema } from "@/lib/care/contracts"
import { CareAccessFrame } from "@/components/care/access-frame"
import { CarePasswordForm } from "@/components/care/password-form"
import { resetCarePassword } from "./actions"
export const dynamic = "force-dynamic"
export const metadata = {
  title: "Bata Gris",
  referrer: "no-referrer",
  icons: { icon: [{ url: "/care/brand/favicon.png", type: "image/png" }], apple: "/care/brand/apple-touch-icon.png" },
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FBFAFD" }
export default async function CareResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const { data, error } = careTokenSchema.safeParse(token).success
    ? await createAdminClient().rpc("care_reset_info", {
        p_hash: hashInviteToken(token),
      })
    : { data: null, error: null }
  if (error)
    return (
      <CareAccessFrame title="No pudimos comprobar el enlace">
        <p role="alert" className="care-alert">
          Reintentá en unos momentos.
        </p>
        <a className="care-btn" href={`/reset-password/care/${token}`}>
          Reintentar
        </a>
      </CareAccessFrame>
    )
  if (!data)
    return (
      <CareAccessFrame title="Enlace no disponible">
        <p className="care-sub">Contactá a administración para recuperar tu acceso.</p>
      </CareAccessFrame>
    )
  return (
    <CareAccessFrame title="Recuperá tu acceso" description="Elegí una nueva contraseña.">
      <p className="care-note">
        Cambia la contraseña de toda tu cuenta, incluido tu acceso de trabajo si lo tenés.
      </p>
      <CarePasswordForm mode="reset" action={resetCarePassword.bind(null, token)} />
    </CareAccessFrame>
  )
}
