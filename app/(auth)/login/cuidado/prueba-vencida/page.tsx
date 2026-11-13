import { PruebaVencida } from "@/components/care/proto/landing"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careAccess.meta")
  return { title: t("trialEnded") }
}
export default function CareTrialEndedPage() {
  return <PruebaVencida />
}
