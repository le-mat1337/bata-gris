import { Bienvenida } from "@/components/care/proto/onboarding"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("welcome") }
}
export default function BienvenidaPage() {
  return <Bienvenida />
}
