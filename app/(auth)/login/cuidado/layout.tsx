import type { ReactNode } from "react"
import type { Viewport } from "next"
import "@/components/care/care.css"
import "@/components/care/proto.css"
import { getTranslations } from "next-intl/server"
export async function generateMetadata() {
  const t = await getTranslations("careAccess.meta")
  return {
    title: { default: "Bata Gris", template: "%s · Bata Gris" },
    description: t("description"),
    manifest: "/care.webmanifest",
  }
}
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#F5F4FB" }
export default function CarePublicLayout({ children }: { children: ReactNode }) {
  return children
}
