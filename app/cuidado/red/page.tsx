import { RedScreen } from "@/components/care/sections/para-vos"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("network") }
}
export default function RedPage() {
  return <RedScreen />
}
