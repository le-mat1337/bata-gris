import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { BrandMark } from "@/components/layout/brand-mark"
import { signIn } from "./actions"

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>
}) {
  const { error, message } = await searchParams

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-white to-teal-50/40 p-4">
      <Card className="w-full max-w-md border-slate-200 shadow-xl shadow-slate-200/60">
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
            <Alert className="mb-4 border-teal-200 bg-teal-50">
              <AlertDescription className="text-teal-800">{message}</AlertDescription>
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
          <p className="mt-4 text-center text-xs text-slate-500">
            ¿No tenés cuenta? El registro es por invitación: pedile el enlace al administrador.
          </p>
          <p className="mt-2 text-center text-xs text-slate-500">
            Sistema de apoyo a la decisión clínica no autónomo. Toda salida de IA requiere
            validación médica.
          </p>
        </CardContent>
      </Card>
    </main>
  )
}
