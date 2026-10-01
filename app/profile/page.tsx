import { staffSession } from "@/lib/scheduling/session"
import { redirect } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { createClient } from "@/lib/supabase/server"
import { isCurrentUserAdmin } from "@/lib/admin/auth"
import { saveProfile } from "./actions"
import { APP_NAME } from "@/lib/brand"

/**
 * Completar/editar el perfil del médico. Requiere sesión (el proxy ya
 * redirige sin sesión; acá se vuelve a chequear server-side).
 * La matrícula es obligatoria: sin perfil completo no se accede al prototipo.
 */
export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const { error } = await searchParams
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const staff = await staffSession()
  if (staff.staff?.role === "secretary") return <main className="mx-auto max-w-lg space-y-4 p-8"><h1 className="text-2xl font-semibold">Mi perfil · Secretaría</h1><p>{staff.hospital?.name}</p>{error && <p role="alert">{error}</p>}<form action={saveProfile} className="space-y-4"><Label htmlFor="name">Nombre y apellido</Label><Input id="name" name="name" defaultValue={staff.staff.name} minLength={2} maxLength={120} required /><Button>Guardar perfil</Button></form></main>
  const { data: doctor } = await supabase
    .from("doctors")
    .select("name, license_number")
    .eq("id", user.id)
    .maybeSingle()

  // Con el signup cerrado, un perfil médico solo nace al aceptar una invitación.
  // Si no existe perfil y el usuario no es admin, no se permite crearlo desde acá:
  // se muestra un mensaje genérico en lugar del formulario (la action también lo bloquea).
  const canEditProfile = Boolean(doctor) || (await isCurrentUserAdmin())

  if (!canEditProfile) {
    return (
      <main className="min-h-screen flex items-center justify-center auth-surface p-4">
        <Card className="account-card w-full max-w-md">
          <CardHeader>
            <CardTitle>Perfil del médico</CardTitle>
            <CardDescription>
              Tu cuenta no tiene perfil médico asignado. Contactá al administrador.
            </CardDescription>
          </CardHeader>
        </Card>
      </main>
    )
  }

  return (
    <main className="min-h-screen flex items-center justify-center auth-surface p-4">
      <Card className="account-card w-full max-w-md">
        <CardHeader>
          <CardTitle>Perfil del médico</CardTitle>
          <CardDescription>
            {doctor
              ? "Editá los datos de tu perfil profesional."
              : `Completá tu perfil profesional para usar ${APP_NAME}. La matrícula es obligatoria.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <Alert className="mb-4 border-red-200 bg-red-50">
              <AlertDescription className="text-red-800">{error}</AlertDescription>
            </Alert>
          )}
          <form action={saveProfile} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={user.email ?? ""} disabled />
              <p className="text-xs text-muted-foreground">Asociado a tu cuenta; no se edita acá.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="name">Nombre y apellido</Label>
              <Input id="name" name="name" defaultValue={doctor?.name ?? ""} minLength={2} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="license_number">Matrícula</Label>
              <Input
                id="license_number"
                name="license_number"
                defaultValue={doctor?.license_number ?? ""}
                minLength={2}
                required
              />
            </div>
            <Button tone="success" type="submit" className="w-full">
              Guardar perfil
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
