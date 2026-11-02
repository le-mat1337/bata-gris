import Link from "next/link"
import type { Viewport } from "next"
import { AuthCard, AuthHeading } from "@/components/auth/auth-card"
import { CareAccessFrame } from "@/components/care/access-frame"
import { APP_NAME } from "@/lib/brand"
import { RecoverForm } from "./recover-form"

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ care?: string }> }) {
  const { care } = await searchParams
  return { title: `Recuperar contraseña · ${care === "1" ? "Bata Gris" : APP_NAME}` }
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }

/** «¿Olvidaste tu contraseña?» (ADR-034): pública, como el resto de /login. */
export default async function RecoverPage({ searchParams }: { searchParams: Promise<{ care?: string }> }) {
  const { care } = await searchParams
  if (care === "1")
    return (
      <CareAccessFrame title="Recuperá tu contraseña" description="Te mandamos un enlace a tu mail para elegir una nueva." back="/login?care=1&modo=ingresar">
        <RecoverForm care />
      </CareAccessFrame>
    )
  return (
    <AuthCard>
      <div className="space-y-6">
        <AuthHeading title="Recuperá tu contraseña">Te mandamos un enlace a tu mail para elegir una nueva.</AuthHeading>
        <RecoverForm care={false} />
        <Link href="/login" className="inline-flex min-h-11 items-center text-body-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
          Volver a ingresar
        </Link>
      </div>
    </AuthCard>
  )
}
