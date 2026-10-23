import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Turnos y médicos" }
export default async function CareTurnosPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="turnos" />
}
