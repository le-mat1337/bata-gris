import { Landing2 } from "@/components/care/proto/landing"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careAccess.meta")
  return { title: { absolute: t("know") } }
}
export default function CareKnowPage() {
  return <Landing2 />
}
