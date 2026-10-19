import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { BrandMark } from "@/components/layout/brand-mark"
import { signIn } from "./actions"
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
    <main className="flex min-h-screen items-center justify-center auth-surface p-4">
      <Card className="auth-card w-full max-w-md border-slate-200 shadow-xl shadow-slate-200/60">
        <CardHeader className="items-center text-center">
          <BrandMark size="lg" className="mb-2" />
          <CardTitle className="text-2xl tracking-tight">Acceso para profesionales</CardTitle>
          <CardDescription className="text-balance">
            Acceso para profesionales invitados. Consulta médica asistida por IA con validación
            profesional obligatoria.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <Alert className="mb-4 border-red-200 bg-red-50">
              <AlertDescription className="text-red-800">{error}</AlertDescription>
            </Alert>
          )}
          {message && (
            <Alert className="mb-4 status-info">
              <AlertDescription className="text-brand-ink">{message}</AlertDescription>
            </Alert>
          )}
          <form className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Contraseña</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                minLength={8}
                required
              />
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <Button formAction={signIn} className="w-full">
                Iniciar sesión
              </Button>
            </div>
          </form>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            <a href="/login?care=1" className="underline">
              Acceso de pacientes y cuidadores
            </a>
          </p>
          <p className="mt-4 text-center text-xs text-muted-foreground">
            ¿No tenés cuenta? El registro es por invitación: pedile el enlace al administrador.
          </p>
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Sistema de apoyo a la decisión clínica no autónomo. Toda salida de IA requiere
            validación médica.
          </p>
        </CardContent>
      </Card>
    </main>
  )
}
