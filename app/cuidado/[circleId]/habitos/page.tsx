import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Hábitos y avisos" }
export default async function CareHabitosPage({ params }: { params: Promise<{ circleId: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="habitos" />
}
