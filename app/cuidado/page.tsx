import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: { absolute: t("homeAbsolute") } }
}
export default function CarePage() {
  return <CarePortalPage />
}
