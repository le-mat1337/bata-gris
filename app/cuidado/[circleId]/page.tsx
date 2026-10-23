import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Inicio" }
export default async function CareCirclePage({
  params,
}: {
  params: Promise<{ circleId: string }>
}) {
  return <CarePortalPage circleId={(await params).circleId} />
}
