import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Avisos" }
export default async function CareAvisosPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="avisos" />
}
