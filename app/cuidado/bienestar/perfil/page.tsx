import { CareWellbeing } from "@/components/care/wellbeing"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("wellbeingProfile") }
}
export default function WellbeingProfilePage() { return <CareWellbeing view="perfil" /> }
