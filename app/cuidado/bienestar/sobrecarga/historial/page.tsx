import { CareWellbeing } from "@/components/care/wellbeing"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("burdenHistory") }
}
export default function SobrecargaHistorialPage() { return <CareWellbeing view="sobrecarga-historial" /> }
