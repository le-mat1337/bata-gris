import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("medication") }
}
export default async function CareMedicacionPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="medicacion" />
}
