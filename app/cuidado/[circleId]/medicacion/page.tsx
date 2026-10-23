import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Medicación" }
export default async function CareMedicacionPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="medicacion" />
}
