import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { BrandMark } from "@/components/layout/brand-mark"
import { getPasswordResetByRawToken } from "@/lib/admin/password-resets"
import { ResetPasswordForm } from "./reset-form"

/**
 * Ruta pública /reset-password/<token> (sin sesión; marcada pública en el proxy).
 * Valida el token server-side: si no es válido/vigente (o el médico está
 * desactivado), error genérico que no revela el motivo. Si es válido, muestra el
 * email de la cuenta y el formulario de contraseña nueva.
 */

// Depende del token y del estado del reset: nunca cachear.
export const dynamic = "force-dynamic"

export default async function ResetPasswordPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const reset = await getPasswordResetByRawToken(token)

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-white to-teal-50/40 p-4">
      <Card className="w-full max-w-md border-slate-200 shadow-xl shadow-slate-200/60">
        <CardHeader className="items-center text-center">
          <BrandMark size="lg" className="mb-2" />
          <CardTitle className="text-2xl tracking-tight">
            {reset ? "Definí tu nueva contraseña" : "Enlace no disponible"}
          </CardTitle>
          <CardDescription className="text-balance">
            {reset
              ? `Hola, ${reset.name}. Elegí una contraseña nueva para tu cuenta.`
              : "Este enlace ya no está disponible."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {reset ? (
            <ResetPasswordForm token={token} email={reset.email} />
          ) : (
            <div className="space-y-4 text-center">
              <p className="text-sm text-slate-600">
                Este enlace de reset no es válido o ya no está disponible. Si creés que es un error,
                contactá al administrador para que genere uno nuevo.
              </p>
              <Button asChild variant="outline" className="w-full">
                <Link href="/login">Ir a iniciar sesión</Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
