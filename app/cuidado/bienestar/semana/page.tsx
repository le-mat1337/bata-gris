import { CareWellbeing } from "@/components/care/wellbeing"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("week") }
}
// C2 (ADR-038): check-in semanal con puntaje de bienestar, privado de la cuenta.
export default function SemanaPage() { return <CareWellbeing view="semana" /> }
