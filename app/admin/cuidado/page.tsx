import { getLocale, getTranslations } from "next-intl/server"
import { requireAdmin } from "@/lib/admin/auth"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { CareManagement, type CareAccessRequest } from "./management"
import type { CareAccountInvitation } from "./account-invites"
import { relativeMoment } from "@/lib/ui-patient"
import { AdminPage } from "@/components/admin/admin-page"
export const dynamic = "force-dynamic"

function accountStatus(i: { status: CareAccountInvitation["status"]; expires_at: string }) {
  return i.status === "pending" && Date.parse(i.expires_at) <= Date.now() ? "expired" : i.status
}

/** Administración · Cuidado (rework L4): misma piel que el resto de Administración. */
export default async function CareAdministration() {
  await requireAdmin()
  const [t, tPatients, locale] = await Promise.all([getTranslations("admin"), getTranslations("patients"), getLocale()])
  const now = new Date()
  const moment = (iso: string) => relativeMoment(iso, now, { t: tPatients, locale })
  const hospitals = await createAdminClient().from("hospitals").select("id,name").eq("active", true).order("name")
  const requests = await (await createClient()).rpc("care_access_requests_list")
  // ADR-034: invitaciones al portal sin ficha (service role, después de requireAdmin()).
  const accounts = await createAdminClient()
    .from("care_account_invitations")
    .select("id,name,email,status,expires_at")
    .order("created_at", { ascending: false })
    .limit(50)
  const accountInvitations = (accounts.data ?? []).map(
    (i): CareAccountInvitation => ({
      id: i.id,
      name: i.name,
      email: i.email,
      status: accountStatus(i),
      expires: moment(i.expires_at),
    }),
  )
  // La fecha se formatea en el servidor: así no cambia al hidratar la página en el navegador.
  const list =
    !requests.error && requests.data?.status === 200
      ? (requests.data.items as { id: string; mail: string; at: string }[]).map((r): CareAccessRequest => ({ id: r.id, mail: r.mail, when: moment(r.at) }))
      : null
  return (
    <AdminPage section="cuidado">
      {hospitals.error ? (
        <p role="alert">{t("care.loadHospitalsError")}</p>
      ) : (
        <CareManagement hospitals={hospitals.data ?? []} requests={list} accountInvitations={accountInvitations} />
      )}
    </AdminPage>
  )
}
