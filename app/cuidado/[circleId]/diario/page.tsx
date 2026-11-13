import { CarePortalPage } from "@/components/care/portal-page"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("journal") }
}
export default async function CareCircleDiaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ circleId: string }>
  searchParams: Promise<{ nueva?: string }>
}) {
  return <CarePortalPage circleId={(await params).circleId} screen="diario" startNew={(await searchParams).nueva === "1"} />
}
