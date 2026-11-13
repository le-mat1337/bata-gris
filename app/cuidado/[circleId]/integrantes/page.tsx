import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("members") }
}
export default async function CareIntegrantesPage({ params, searchParams }: { params: Promise<{ circleId: string }>; searchParams: Promise<{ invitar?: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="integrantes" startNew={(await searchParams).invitar === "1"} />
}
