import type { Viewport } from "next"
import { createAdminClient } from "@/lib/supabase/admin"
import { hashInviteToken } from "@/lib/admin/tokens"
import { careTokenSchema } from "@/lib/care/contracts"
import Link from "next/link"
import { CircleAlert, Link2Off } from "lucide-react"
import { CareAccessFrame, CareAccessPage } from "@/components/care/access-frame"
import { AccessNotice } from "@/components/care/frame/pieces"
import { CarePasswordForm } from "@/components/care/password-form"
import { resetCarePassword } from "./actions"
export const dynamic = "force-dynamic"
export const metadata = {
  title: "Recuperar acceso · Bata Gris",
  referrer: "no-referrer",
  icons: { icon: [{ url: "/care/brand/favicon.png", type: "image/png" }], apple: "/care/brand/apple-touch-icon.png" },
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }
export default async function CareResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const { data, error } = careTokenSchema.safeParse(token).success
    ? await createAdminClient().rpc("care_reset_info", {
        p_hash: hashInviteToken(token),
      })
    : { data: null, error: null }
  if (error)
    return (
      <CareAccessPage>
        <AccessNotice icon={<CircleAlert className="h-8 w-8" />} tone="danger" title="No pudimos comprobar el enlace" actions={<a className="cuidado-btn w-full" href={`/reset-password/care/${token}`}>Reintentar</a>}>
          <p className="text-care-muted">Reintentá en unos momentos.</p>
        </AccessNotice>
      </CareAccessPage>
    )
  if (!data)
    return (
      <CareAccessPage>
        <AccessNotice icon={<Link2Off className="h-8 w-8" />} tone="danger" title="Enlace no disponible" actions={<Link className="cuidado-btn-outline w-full" href="/login?care=1&modo=ingresar">Ir al ingreso</Link>}>
          <p className="text-care-muted">Pedí uno nuevo desde «¿Olvidaste tu contraseña?», en el ingreso.</p>
          <p className="text-[0.9375rem] text-care-muted">El enlace puede haber vencido, haberse usado o estar incompleto. Administración puede crearte uno nuevo.</p>
        </AccessNotice>
      </CareAccessPage>
    )
  return (
    <CareAccessFrame title="Recuperá tu acceso" description="Elegí una nueva contraseña.">
      <p className="rounded-2xl bg-care-bg2 p-4 text-[0.9375rem] text-care-muted">Cambia la contraseña de toda tu cuenta, incluido tu acceso de trabajo si lo tenés.</p>
      <CarePasswordForm mode="reset" action={resetCarePassword.bind(null, token)} />
    </CareAccessFrame>
  )
}
