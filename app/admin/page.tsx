import { redirect } from "next/navigation"
import { getLocale, getTranslations } from "next-intl/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { requireAdmin } from "@/lib/admin/auth"
import { listDoctors, listInvitations, listPasswordResets } from "@/lib/admin/queries"
import type { InvitationRow } from "@/lib/admin/invitations"
import type { PasswordResetAdminRow } from "@/lib/admin/queries"
import { relativeMoment } from "@/lib/ui-patient"
import { formatDateTime } from "@/lib/i18n/format"
import type { AppLocale } from "@/lib/i18n/config"
import { AdminPage } from "@/components/admin/admin-page"
import { AdminPersonal } from "@/components/admin/admin-personal"

/**
 * Administración · Personal. Requiere sesión + admin (requireAdmin → notFound si no, para no
 * revelar que /admin existe). No muestra datos clínicos: solo invitaciones y la identidad de los
 * médicos. El alta de cuentas ocurre en /invite/<token>. El uso por profesional vive en /admin/uso.
 */
export const dynamic = "force-dynamic"

function invitationStatus(inv: InvitationRow) {
  return inv.status === "pending" && new Date(inv.expires_at).getTime() <= Date.now() ? "expired" : inv.status
}
function resetStatus(reset: PasswordResetAdminRow) {
  return reset.status === "pending" && new Date(reset.expires_at).getTime() <= Date.now() ? "expired" : reset.status
}
// Día de alta en la zona del hospital piloto, en palabras y en el idioma de la pantalla («13 de noviembre de 2026»).
const joinedDay = (locale: AppLocale, iso: string) =>
  formatDateTime(locale, iso, { timeZone: "America/Argentina/Tucuman", day: "numeric", month: "long", year: "numeric" })

export default async function AdministrationPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  await requireAdmin()
  // El uso pasó a su propia sección; las direcciones anteriores con ?range= siguen funcionando.
  const { range } = await searchParams
  if (range) redirect(`/admin/uso?range=${encodeURIComponent(Array.isArray(range) ? range[0] : range)}`)
  const [t, tPatients, locale] = await Promise.all([getTranslations("admin"), getTranslations("patients"), getLocale()])
  const now = new Date()
  const moment = (iso: string) => relativeMoment(iso, now, { t: tPatients, locale })
  const [hospitals, invitations, doctors, resets] = await Promise.all([
    createAdminClient().from("hospitals").select("id,name").eq("active", true).order("name"),
    listInvitations(),
    listDoctors(),
    listPasswordResets(),
  ])
  return (
    <AdminPage section="personal">
      <AdminPersonal
        hospitals={hospitals.data ?? []}
        // El centro de la última invitación: la siguiente suele ser para el mismo.
        defaultHospitalId={invitations[0]?.hospital_id ?? ""}
        invitations={invitations.map((i) => ({
          id: i.id,
          name: i.name,
          email: i.email,
          license: i.license_number,
          status: invitationStatus(i),
          expires: moment(i.expires_at),
        }))}
        resets={resets.map((r) => ({
          id: r.id,
          name: r.doctor?.name ?? t("personal.unnamedAccount"),
          email: r.doctor?.email ?? "",
          status: resetStatus(r),
          // Se usa el estado guardado y no el derivado: un pendiente vencido sigue siendo revocable.
          revocable: r.status === "pending",
          self: r.created_by === null,
          created: moment(r.created_at),
          expires: moment(r.expires_at),
        }))}
        doctors={doctors.map((d) => ({
          id: d.id,
          name: d.name,
          email: d.email,
          license: d.license_number,
          created: joinedDay(locale, d.created_at),
          active: d.deactivated_at === null,
        }))}
      />
    </AdminPage>
  )
}
