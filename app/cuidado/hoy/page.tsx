import { CarePortalPage } from "@/components/care/portal-page"
export const metadata = { title: "Tu día de hoy" }
// C1 (ADR-037): la lista del día de todas las personas que cuida la cuenta.
export default function CareHoyPage() {
  return <CarePortalPage screen="hoy" />
}
