import type React from "react"
import { WorkProtection } from "@/components/consultations/work-protection"
import { redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { LogOut } from "lucide-react"
import { createClient } from "@/lib/supabase/server"
import { AppShell } from "@/components/layout/app-shell"
import { isCurrentUserAdmin } from "@/lib/admin/auth"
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
    .select("name, license_number, deactivated_at")
    .eq("id", user.id)
    .maybeSingle()

  // Baja lógica (Sesión 17): una cuenta desactivada con sesión aún viva no debe
  // acceder al flujo clínico. El ban de Supabase Auth bloquea logins nuevos;
  // esto cubre las sesiones existentes hasta que expiren.
  if (doctor?.deactivated_at) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-50 to-white p-4">
        <div className="w-full max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
          <BrandMark size="lg" className="mx-auto" />
          <h1 className="text-xl font-semibold text-slate-900">Cuenta desactivada</h1>
          <p className="text-sm text-slate-600">
            Tu cuenta fue desactivada por el administrador. Tus datos no fueron eliminados. Si creés que es un
            error, contactá al administrador.
          </p>
          <form action="/logout" method="post">
            <Button type="submit" variant="outline" className="w-full">
              <LogOut className="mr-1 h-4 w-4" />
              Cerrar sesión
            </Button>
          </form>
        </div>
      </div>
    )
  }

  if (!doctor?.name || !doctor?.license_number) {
    redirect("/profile")
  }

  const isAdmin = await isCurrentUserAdmin()
  return (
    <WorkProtection>
      <AppShell doctor={doctor} isAdmin={isAdmin}>
        {children}
      </AppShell>
    </WorkProtection>
  )
}
