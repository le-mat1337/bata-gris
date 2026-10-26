import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Integrantes" }
export default async function CareIntegrantesPage({ params, searchParams }: { params: Promise<{ circleId: string }>; searchParams: Promise<{ invitar?: string }> }) {
  return <CarePortalPage circleId={(await params).circleId} screen="integrantes" startNew={(await searchParams).invitar === "1"} />
}
