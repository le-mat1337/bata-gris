import { Agregar } from "@/components/care/proto/onboarding"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("add") }
}
export default function AgregarPage() {
  return <Agregar />
}
