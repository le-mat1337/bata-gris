import { CareWellbeing } from "@/components/care/wellbeing"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("burden") }
}
export default function SobrecargaPage() { return <CareWellbeing view="sobrecarga" /> }
