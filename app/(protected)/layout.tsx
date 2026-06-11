import type React from "react"
import { redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { LogOut, Stethoscope } from "lucide-react"
import { createClient } from "@/lib/supabase/server"

/**
 * Layout de la zona protegida (el prototipo legacy vive acá).
 * Defensa en profundidad además del proxy:
 * - sin sesión → /login
 * - sin perfil médico completo → /profile (la matrícula es obligatoria)
 *
 * Muestra el nombre y matrícula REALES del médico autenticado. El header
 * hardcodeado interno del prototipo se reemplaza en la Sesión 5.
 */
export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    redirect("/login")
  }

  const { data: doctor } = await supabase
    .from("doctors")
    .select("name, license_number")
    .eq("id", user.id)
    .maybeSingle()

  if (!doctor?.name || !doctor?.license_number) {
    redirect("/profile")
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <Stethoscope className="h-5 w-5 text-blue-600" />
            <span className="font-semibold text-blue-900">InterOMed</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right text-sm">
              <p className="font-medium text-gray-900">{doctor.name}</p>
              <p className="text-gray-500">Matrícula: {doctor.license_number}</p>
            </div>
            <form action="/logout" method="post">
              <Button type="submit" variant="outline" size="sm">
                <LogOut className="mr-1 h-4 w-4" />
                Salir
              </Button>
            </form>
          </div>
        </div>
      </header>
      <div className="flex-1">{children}</div>
    </div>
  )
}
