import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Indicaciones" }
export default async function CareIndicacionesPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="indicaciones" />
}
