import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AuthCard, AuthHeading, AI_NOTICE } from "@/components/auth/auth-card"
import { APP_NAME } from "@/lib/brand"
import { signIn } from "./actions"
import { LoginForm } from "./login-form"
import { CareAccessFrame } from "@/components/care/access-frame"
import { careInviteReturn, careLoginReturn } from "@/lib/care/contracts"
import { redirect } from "next/navigation"
import type { Viewport } from "next"
import { CreateAccountToggle } from "@/components/care/proto/landing"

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
      <CareAccessFrame
        title="Ingresá"
        description="Así podés entrar de nuevo si cambiás de celular."
        back={next ?? "/login/cuidado"}
      >
        <form action={signIn}>
          <input type="hidden" name="care" value="1" />
          {next && <input type="hidden" name="next" value={next} />}
          <div className="care-field">
            <label htmlFor="email">Tu email</label>
            <Input
              className="care-input"
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="tu@mail.com"
              spellCheck={false}
              maxLength={320}
              required
            />
          </div>
          <div className="care-field">
            <label htmlFor="password">Contraseña</label>
            <Input
              className="care-input"
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Tu contraseña"
              minLength={8}
              maxLength={128}
              required
            />
          </div>
          <Button className="care-btn">Ingresar →</Button>
          {error && (
            <p className="care-alert" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="care-alert" role="status">
              {message}
            </p>
          )}
        </form>
        {careInviteReturn(next) ? (
          <p className="care-toggle">
            ¿Todavía no tenés cuenta?<a href={next!}>Creála</a>
          </p>
        ) : (
          <CreateAccountToggle />
        )}
        <p className="care-note">
          Si olvidaste tu contraseña, pedile a administración un enlace de recuperación.
        </p>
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
