import { CarePortalPage } from "@/components/care/portal-page"
export default async function CareCircleExpensesPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="gastos" />
}
