import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Stethoscope } from "lucide-react"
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
    <main className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-blue-100">
            <Stethoscope className="h-6 w-6 text-blue-600" />
          </div>
          <CardTitle className="text-2xl">InterOMed</CardTitle>
          <CardDescription>
            {invitation
              ? "Activá tu cuenta de profesional y definí tu contraseña."
              : "Invitación no disponible."}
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
              <p className="text-sm text-gray-600">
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
