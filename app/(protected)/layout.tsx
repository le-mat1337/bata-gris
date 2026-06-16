import type React from "react"
import { redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { LogOut } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { BrandMark } from "@/components/layout/brand-mark"

/**
 * Layout de la zona protegida (el prototipo legacy vive acá).
 * Defensa en profundidad además del proxy:
 * - sin sesión → /login
 * - sin perfil médico completo → /profile (la matrícula es obligatoria)
 *
 * Muestra el nombre y matrícula REALES del médico autenticado.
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
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur supports-[backdrop-filter]:bg-white/70">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <BrandMark size="sm" />
          <div className="flex items-center gap-4">
            <div className="text-right text-sm">
              <p className="font-medium text-slate-900">{doctor.name}</p>
              <p className="text-slate-500">Matrícula: {doctor.license_number}</p>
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
