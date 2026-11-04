import Link from "next/link"
import type { Viewport } from "next"
import { AuthAlert, AuthCard, AuthHeading } from "@/components/auth/auth-card"
import { CareAccessFrame } from "@/components/care/access-frame"
import { APP_NAME } from "@/lib/brand"
import { mailEnabled } from "@/lib/mail/send"
import { CareAlert } from "@/components/care/frame/pieces"
import { RecoverForm } from "./recover-form"

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ care?: string }> }) {
  const { care } = await searchParams
  return { title: { absolute: `Recuperar contraseña · ${care === "1" ? "Bata Gris" : APP_NAME}` } }
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }

// Mientras el envío no está configurado, la recuperación sigue siendo por administración.
const NO_MAIL = "Por ahora pedile a administración un enlace para elegir una contraseña nueva."

/** «¿Olvidaste tu contraseña?» (ADR-034): pública, como el resto de /login. */
export default async function RecoverPage({ searchParams }: { searchParams: Promise<{ care?: string }> }) {
  const { care } = await searchParams
  const mail = mailEnabled()
  if (care === "1")
    return (
      <CareAccessFrame title="Recuperá tu contraseña" description="Te mandamos un enlace a tu mail para elegir una nueva." back="/login?care=1&modo=ingresar">
        {mail ? (
          <RecoverForm care />
        ) : (
          <CareAlert tone="info" role="status">
            <p>{NO_MAIL}</p>
          </CareAlert>
        )}
      </CareAccessFrame>
    )
  return (
    <AuthCard>
      <div className="space-y-6">
        <AuthHeading title="Recuperá tu contraseña">Te mandamos un enlace a tu mail para elegir una nueva.</AuthHeading>
        {mail ? (
          <RecoverForm care={false} />
        ) : (
          <AuthAlert tone="info">
            <p>{NO_MAIL}</p>
          </AuthAlert>
        )}
        <Link href="/login" className="inline-flex min-h-11 items-center text-body-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
          Volver a ingresar
        </Link>
      </div>
    </AuthCard>
  )
}
