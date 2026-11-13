import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("instructions") }
}
export default async function CareIndicacionesPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="indicaciones" />
}
