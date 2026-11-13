import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("expenses") }
}
export default function CareExpensesPage() {
  return <CarePortalPage screen="gastos" />
}
