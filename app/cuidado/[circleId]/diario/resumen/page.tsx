import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Resumen para el médico" }
export default async function CareResumenPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="resumen" />
}
