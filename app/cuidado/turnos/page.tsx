import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("ownAppointments") }
}
export default function CareOwnTurnosPage() {
  return <CarePortalPage screen="turnos" />
}
