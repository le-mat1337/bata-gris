import { requireAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { CareManagement, type CareAccessRequest } from "./management"
import { relativeMoment } from "@/lib/ui-patient"
import { AdminPage } from "@/components/admin/admin-page"
export const dynamic = "force-dynamic"

/** Administración · Cuidado (rework L4): misma piel que el resto de Administración. */
export default async function CareAdministration() {
  await requireAdmin()
  const hospitals = await createAdminClient().from("hospitals").select("id,name").eq("active", true).order("name")
  const requests = await (await createClient()).rpc("care_access_requests_list")
  // La fecha se formatea en el servidor: así no cambia al hidratar la página en el navegador.
  const list =
    !requests.error && requests.data?.status === 200
      ? (requests.data.items as { id: string; mail: string; at: string }[]).map((r): CareAccessRequest => ({ id: r.id, mail: r.mail, when: relativeMoment(r.at) }))
      : null
  return (
    <AdminPage section="cuidado">
      {hospitals.error ? (
        <p role="alert">No pudimos cargar los hospitales. Recargá para reintentar.</p>
      ) : (
        <CareManagement hospitals={hospitals.data ?? []} requests={list} />
      )}
    </AdminPage>
  )
}
