import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Trámites y estudios" }
export default async function CareTramitesPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="tramites" />
}
