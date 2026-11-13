import { ParaVosScreen } from "@/components/care/sections/para-vos"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("forYou") }
}
export default function ParaVosPage() {
  return <ParaVosScreen />
}
