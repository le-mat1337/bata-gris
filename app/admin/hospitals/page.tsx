import { requireAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { HospitalManagement } from "./management"
import { AdminPage } from "@/components/admin/admin-page"
export default async function HospitalPage() {
  await requireAdmin()
  const client = createAdminClient()
  const [hospitals, people] = await Promise.all([
    client.from("hospitals").select("id,name,zone,active").order("name"),
    client.from("staff_profiles").select("user_id,hospital_id,name,email,role,deactivated_at").order("name"),
  ])
  // i18n-ignore: error interno para el límite de errores de Next; no se muestra en pantalla
  if (hospitals.error || people.error) throw Error("No se pudo cargar la administración")
  return (
    <AdminPage section="hospitales">
      <HospitalManagement hospitals={hospitals.data} people={people.data} />
    </AdminPage>
  )
}
