import { Registro } from "@/components/care/proto/onboarding"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careShell.titles")
  return { title: t("profile") }
}
export default async function PerfilPage({ searchParams }: { searchParams: Promise<{ nuevo?: string }> }) {
  return <Registro nuevo={(await searchParams).nuevo === "1"} />
}
