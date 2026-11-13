import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("journal") }
}
// «Anotar cómo estoy» (inicio de la persona titular) abre el formulario con ?nueva=1.
export default async function CareDiaryPage({ searchParams }: { searchParams: Promise<{ nueva?: string }> }) {
  return <CarePortalPage screen="diario" startNew={(await searchParams).nueva === "1"} />
}
