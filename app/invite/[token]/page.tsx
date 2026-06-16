import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { BrandMark } from "@/components/layout/brand-mark"
import { getInvitationByRawToken } from "@/lib/admin/invitations"
import { AcceptInvitationForm } from "./accept-form"

/**
 * Ruta pública /invite/<token> (sin sesión; marcada pública en el proxy).
 * Valida el token server-side: si no es válido/vigente, muestra un error genérico
 * (no revela si no existe, venció, fue revocado o ya se usó). Si es válido, muestra
 * los datos de la invitación y el formulario para definir contraseña.
 */

// Depende del token y del estado de la invitación: nunca cachear.
export const dynamic = "force-dynamic"

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const invitation = await getInvitationByRawToken(token)

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-white to-teal-50/40 p-4">
      <Card className="w-full max-w-md border-slate-200 shadow-xl shadow-slate-200/60">
        <CardHeader className="items-center text-center">
          <BrandMark size="lg" className="mb-2" />
          <CardTitle className="text-2xl tracking-tight">
            {invitation ? "Activá tu cuenta" : "Invitación no disponible"}
          </CardTitle>
          <CardDescription className="text-balance">
            {invitation
              ? "Activá tu cuenta de profesional y definí tu contraseña."
              : "Este enlace ya no está disponible."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {invitation ? (
            <AcceptInvitationForm
              token={token}
              email={invitation.email}
              name={invitation.name}
              licenseNumber={invitation.licenseNumber}
            />
          ) : (
            <div className="space-y-4 text-center">
              <p className="text-sm text-slate-600">
                Este enlace de invitación no es válido o ya no está disponible. Si creés que es un
                error, contactá al administrador para que te envíe uno nuevo.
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
