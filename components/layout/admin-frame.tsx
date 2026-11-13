import { getTranslations } from "next-intl/server"
import { createClient } from "@/lib/supabase/server"
import { staffSession } from "@/lib/scheduling/session"
import { AdminHeader } from "@/components/layout/admin-header"

/**
 * Encabezado de Administración (mockup 01): marca, «Ir a la app clínica» solo para
 * cuentas con personal habilitado, y menú de cuenta con Salir. Cada página llama a
 * requireAdmin() antes de renderizarlo, así no se revela /admin a quien no es admin.
 */
export async function AdminFrame({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const [
    {
      data: { user },
    },
    auth,
    care,
    t,
  ] = await Promise.all([
    supabase.auth.getUser(),
    staffSession(),
    supabase.from("care_profiles").select("user_id").maybeSingle(),
    getTranslations("staffShell.account"),
  ])
  return (
    <>
      <AdminHeader
        name={auth.staff?.name ?? user?.email ?? t("admin")}
        clinical={Boolean(auth.staff)}
        hasCare={!care.error && Boolean(care.data)}
      />
      {children}
    </>
  )
}
