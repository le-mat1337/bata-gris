import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("today") }
}
// C1 (ADR-037): la lista del día de todas las personas que cuida la cuenta.
export default function CareHoyPage() {
  return <CarePortalPage screen="hoy" />
}
