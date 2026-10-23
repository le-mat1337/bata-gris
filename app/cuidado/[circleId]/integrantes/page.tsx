import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Integrantes" }
export default async function CareIntegrantesPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="integrantes" />
}
