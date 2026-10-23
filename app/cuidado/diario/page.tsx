import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Diario" }
// «Anotar cómo estoy» (inicio de la persona titular) abre el formulario con ?nueva=1.
export default async function CareDiaryPage({ searchParams }: { searchParams: Promise<{ nueva?: string }> }) {
  return <CarePortalPage screen="diario" startNew={(await searchParams).nueva === "1"} />
}
