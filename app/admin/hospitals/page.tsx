import Link from "next/link"
import { requireAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { HospitalManagement } from "./management"
import { AdminFrame } from "@/components/layout/admin-frame"
export default async function HospitalPage() {
  await requireAdmin()
  const client = createAdminClient()
  const [hospitals, people] = await Promise.all([
    client.from("hospitals").select("id,name,zone,active").order("name"),
    client
      .from("staff_profiles")
      .select("user_id,hospital_id,name,email,role,deactivated_at")
      .order("name"),
  ])
  if (hospitals.error || people.error) throw Error("No se pudo cargar la administración")
  return (
    <AdminFrame>
    <main id="contenido" className="mx-auto max-w-5xl space-y-6 p-6">
      <Link href="/admin" className="underline">
        Volver a administración e invitaciones
      </Link>
      <h1 className="text-2xl font-semibold">Hospitales y personal</h1>
      <HospitalManagement hospitals={hospitals.data} people={people.data} />
    </main>
    </AdminFrame>
  )
}
