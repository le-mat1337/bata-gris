import { getTranslations } from "next-intl/server"
import { AuthCard, AuthHeading } from "@/components/auth/auth-card"
import { APP_NAME } from "@/lib/brand"
import { LoginForm } from "./login-form"
import { CareAccessFrame } from "@/components/care/access-frame"
import { careInviteReturn, careLoginReturn } from "@/lib/care/contracts"
import { redirect } from "next/navigation"
import type { Viewport } from "next"
import { CreateAccountToggle } from "@/components/care/proto/landing"
import { CareLoginForm, InviteReturnLink } from "@/components/care/access/login-form"
import { GoogleSignIn } from "@/components/auth/google-button"
import { LanguageSwitcher } from "@/components/i18n/language-switcher"
import { loginErrorKey, loginMessageKey } from "@/lib/auth/login-notice"

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ care?: string; next?: string }> }) {
  const { care, next } = await searchParams
  const t = await getTranslations("auth.login")
  return { title: { absolute: t("metaTitle", { brand: care === "1" || careLoginReturn(next) ? "Bata Gris" : APP_NAME }) } }
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string
    message?: string
    care?: string
    next?: string
    modo?: string
  }>
}) {
  const { error: errorCode, message: messageCode, care, next: rawNext, modo } = await searchParams
  const next = careLoginReturn(rawNext)
  const t = await getTranslations("auth")
  // Códigos de lib/auth/login-notice.ts: un valor desconocido no se muestra.
  const errorKey = loginErrorKey(errorCode)
  const messageKey = loginMessageKey(messageCode)
  const error = errorKey ? t(`login.notices.${errorKey}`) : undefined
  const message = messageKey ? t(`login.notices.${messageKey}`) : undefined
  // ADR-034: el botón aparece cuando Google está configurado en Supabase.
  const google = process.env.GOOGLE_AUTH_ENABLED === "1"
  // Como el prototipo, el cuidado empieza en la landing; «Ya tengo cuenta · ingresar» trae acá.
  if (care === "1" && !next && !error && !message && modo !== "ingresar") redirect("/login/cuidado")
  if (care === "1" || next)
    return (
      <CareAccessFrame title={t("login.careTitle")} description={t("login.careDescription")} back={next ?? "/login/cuidado"}>
        <CareLoginForm next={next} notice={{ error, message }} />
        {google && <GoogleSignIn care next={next} />}
        {careInviteReturn(next) ? <InviteReturnLink href={next!} /> : <CreateAccountToggle />}
        <p className="text-center text-[0.9375rem]">
          <a href="/login/recuperar?care=1" className="cuidado-link inline-flex min-h-11 items-center">
            {t("forgotPassword")}
          </a>
        </p>
        <p className="text-center text-[0.9375rem]">
          <a href="/privacidad" className="cuidado-link inline-flex min-h-11 items-center">
            {t("privacyPolicy")}
          </a>
        </p>
        <LanguageSwitcher signedIn={false} tone="care" className="flex justify-center" />
      </CareAccessFrame>
    )

  return (
    <AuthCard>
      <div className="space-y-6">
        <AuthHeading title={t("login.title", { brand: APP_NAME })}>{t("login.subtitle")}</AuthHeading>
        <LoginForm notice={{ error, message }} />
        {google && <GoogleSignIn />}
        <a href="/login/recuperar" className="inline-flex min-h-11 items-center self-start text-body-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
          {t("forgotPassword")}
        </a>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-muted px-4 py-3 text-body-sm">
          <span className="text-ink-muted">{t("login.careQuestion")}</span>
          <a href="/login?care=1" className="inline-flex min-h-11 items-center font-semibold text-brand-ink underline-offset-4 hover:underline">
            {t("login.careLink")}
          </a>
        </div>
        <p className="text-meta text-ink-subtle">
          {t("aiNotice")}{" "}
          <a href="/privacidad" className="underline underline-offset-4">
            {t("privacyPolicy")}
          </a>
        </p>
        <LanguageSwitcher signedIn={false} />
      </div>
    </AuthCard>
  )
}
