import { AuthCard, AuthHeading, AI_NOTICE } from "@/components/auth/auth-card"
import { APP_NAME } from "@/lib/brand"
import { LoginForm } from "./login-form"
import { CareAccessFrame } from "@/components/care/access-frame"
import { careInviteReturn, careLoginReturn } from "@/lib/care/contracts"
import { redirect } from "next/navigation"
import type { Viewport } from "next"
import { CreateAccountToggle } from "@/components/care/proto/landing"
import { CareLoginForm, InviteReturnLink } from "@/components/care/access/login-form"

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ care?: string; next?: string }> }) {
  const { care, next } = await searchParams
  return { title: care === "1" || careLoginReturn(next) ? "Ingresar · Bata Gris" : `Ingresar · ${APP_NAME}` }
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#FBFAFD" }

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
  // Como el prototipo, el cuidado empieza en la landing; «Ya tengo cuenta · ingresar» trae acá.
  if (care === "1" && !next && !error && !message && modo !== "ingresar") redirect("/login/cuidado")
  if (care === "1" || next)
    return (
      <CareAccessFrame title="Ingresá" description="Así podés entrar de nuevo si cambiás de celular." back={next ?? "/login/cuidado"}>
        <CareLoginForm next={next} notice={{ error, message }} />
        {careInviteReturn(next) ? <InviteReturnLink href={next!} /> : <CreateAccountToggle />}
        <p className="rounded-2xl bg-care-bg2 p-4 text-center text-[0.9375rem] text-care-muted">¿Olvidaste tu contraseña? Pedile a administración un enlace de recuperación.</p>
      </CareAccessFrame>
    )

  return (
    <AuthCard>
      <div className="space-y-6">
        <AuthHeading title={`Ingresá a ${APP_NAME}`}>Para profesionales invitados.</AuthHeading>
        <LoginForm notice={{ error, message }} />
        <p className="text-body-sm text-ink-muted">¿Olvidaste tu contraseña? Pedile a administración un enlace para restablecerla.</p>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-muted px-4 py-3 text-body-sm">
          <span className="text-ink-muted">¿Sos paciente o cuidador?</span>
          <a href="/login?care=1" className="inline-flex min-h-11 items-center font-semibold text-brand-ink underline-offset-4 hover:underline">
            Ingresá al portal de cuidado
          </a>
        </div>
        <p className="text-meta text-ink-subtle">{AI_NOTICE}</p>
      </div>
    </AuthCard>
  )
}
