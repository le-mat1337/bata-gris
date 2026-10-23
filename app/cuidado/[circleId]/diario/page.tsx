import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Diario" }
export default async function CareCircleDiaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ circleId: string }>
  searchParams: Promise<{ nueva?: string }>
}) {
  return <CarePortalPage circleId={(await params).circleId} screen="diario" startNew={(await searchParams).nueva === "1"} />
}
