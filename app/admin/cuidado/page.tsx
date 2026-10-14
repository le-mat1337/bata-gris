import Link from "next/link"
import { requireAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { CareManagement } from "./management"
export const dynamic = "force-dynamic"
export default async function CareAdministration() {
  await requireAdmin()
  const hospitals = await createAdminClient()
    .from("hospitals")
    .select("id,name")
    .eq("active", true)
    .order("name")
  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <Link className="underline" href="/admin">
        Volver a administración
      </Link>
      <header className="page-banner tone-account space-y-2">
        <h1 className="text-2xl font-semibold">Accesos de cuidado</h1>
        <p>
          Invitá a pacientes y cuidadores a una ficha existente. Este vínculo habilita el espacio de
          cuidado y no la historia clínica completa.
        </p>
      </header>
      {hospitals.error ? (
        <p role="alert">No pudimos cargar los hospitales. Recargá para reintentar.</p>
      ) : (
        <CareManagement hospitals={hospitals.data ?? []} />
      )}
    </main>
  )
}
