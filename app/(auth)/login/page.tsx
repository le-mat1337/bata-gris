import { AuthCard, AuthHeading, AI_NOTICE } from "@/components/auth/auth-card"
import { APP_NAME } from "@/lib/brand"
import { LoginForm } from "./login-form"
import { CareAccessFrame } from "@/components/care/access-frame"
import { careInviteReturn, careLoginReturn } from "@/lib/care/contracts"
import { redirect } from "next/navigation"
import type { Viewport } from "next"
import { CreateAccountToggle } from "@/components/care/proto/landing"
import { CareLoginForm, InviteReturnLink } from "@/components/care/access/login-form"
import { GoogleSignIn } from "@/components/auth/google-button"

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ care?: string; next?: string }> }) {
  const { care, next } = await searchParams
  return { title: { absolute: care === "1" || careLoginReturn(next) ? "Ingresar · Bata Gris" : `Ingresar · ${APP_NAME}` } }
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
  const { error, message, care, next: rawNext, modo } = await searchParams
  const next = careLoginReturn(rawNext)
  // ADR-034: el botón aparece cuando Google está configurado en Supabase.
  const google = process.env.GOOGLE_AUTH_ENABLED === "1"
  // Como el prototipo, el cuidado empieza en la landing; «Ya tengo cuenta · ingresar» trae acá.
  if (care === "1" && !next && !error && !message && modo !== "ingresar") redirect("/login/cuidado")
  if (care === "1" || next)
    return (
      <CareAccessFrame title="Ingresá" description="Así podés entrar de nuevo si cambiás de celular." back={next ?? "/login/cuidado"}>
        <CareLoginForm next={next} notice={{ error, message }} />
        {google && <GoogleSignIn care next={next} />}
        {careInviteReturn(next) ? <InviteReturnLink href={next!} /> : <CreateAccountToggle />}
        <p className="text-center text-[0.9375rem]">
          <a href="/login/recuperar?care=1" className="cuidado-link inline-flex min-h-11 items-center">
            ¿Olvidaste tu contraseña?
          </a>
        </p>
        <p className="text-center text-[0.9375rem]">
          <a href="/privacidad" className="cuidado-link inline-flex min-h-11 items-center">
            Política de privacidad
          </a>
        </p>
      </CareAccessFrame>
    )

  return (
    <AuthCard>
      <div className="space-y-6">
        <AuthHeading title={`Ingresá a ${APP_NAME}`}>Para profesionales invitados.</AuthHeading>
        <LoginForm notice={{ error, message }} />
        {google && <GoogleSignIn />}
        <a href="/login/recuperar" className="inline-flex min-h-11 items-center self-start text-body-sm font-semibold text-brand-ink underline-offset-4 hover:underline">
          ¿Olvidaste tu contraseña?
        </a>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-muted px-4 py-3 text-body-sm">
          <span className="text-ink-muted">¿Sos paciente o cuidador?</span>
          <a href="/login?care=1" className="inline-flex min-h-11 items-center font-semibold text-brand-ink underline-offset-4 hover:underline">
            Ingresá al portal de cuidado
          </a>
        </div>
        <p className="text-meta text-ink-subtle">
          {AI_NOTICE}{" "}
          <a href="/privacidad" className="underline underline-offset-4">
            Política de privacidad
          </a>
        </p>
      </div>
    </AuthCard>
  )
}
