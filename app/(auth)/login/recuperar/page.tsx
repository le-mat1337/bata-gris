import Link from "next/link"
import type { Viewport } from "next"
import { getTranslations } from "next-intl/server"
import { AuthAlert, AuthCard, AuthHeading } from "@/components/auth/auth-card"
import { CareAccessFrame } from "@/components/care/access-frame"
import { APP_NAME } from "@/lib/brand"
import { mailEnabled } from "@/lib/mail/send"
import { CareAlert } from "@/components/care/frame/pieces"
import { RecoverForm } from "./recover-form"

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ care?: string }> }) {
  const { care } = await searchParams
  const t = await getTranslations("auth.recover")
  return { title: { absolute: t("metaTitle", { brand: care === "1" ? "Bata Gris" : APP_NAME }) } }
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }

/** «¿Olvidaste tu contraseña?» (ADR-034): pública, como el resto de /login. */
export default async function RecoverPage({ searchParams }: { searchParams: Promise<{ care?: string }> }) {
  const { care } = await searchParams
  const mail = mailEnabled()
  const t = await getTranslations("auth.recover")
  // Mientras el envío no está configurado, la recuperación sigue siendo por administración.
  const noMail = t("noMail")
  if (care === "1")
    return (
      <CareAccessFrame title={t("title")} description={t("description")} back="/login?care=1&modo=ingresar">
        {mail ? (
          <RecoverForm care />
        ) : (
          <CareAlert tone="info" role="status">
            <p>{noMail}</p>
          </CareAlert>
        )}
      </CareAccessFrame>
    )
  return (
    <AuthCard>
      <div className="space-y-6">
        <AuthHeading title={t("title")}>{t("description")}</AuthHeading>
        {mail ? (
          <RecoverForm care={false} />
        ) : (
          <AuthAlert tone="info">
            <p>{noMail}</p>
          </AuthAlert>
        )}
        <Link href="/login" className="inline-flex min-h-11 items-center text-body-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
          {t("back")}
        </Link>
      </div>
    </AuthCard>
  )
}
