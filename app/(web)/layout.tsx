import type { Metadata, Viewport } from "next"
import type { ReactNode } from "react"
import "@/components/web/web.css"
import { AreaIntl } from "@/components/i18n/area-intl"

// Landing pública de labatagris.com (fase B, ADR-036): indexable, sin manifest (no se instala).
export const metadata: Metadata = {
  title: { absolute: "La Bata Gris · Cuidamos a quienes cuidan" },
  description: "Una plataforma que cuida a quienes cuidan, poniendo a las personas en el centro de la consulta.",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: { title: "La Bata Gris · Cuidamos a quienes cuidan", description: "Lo que pasa en casa llega a la consulta. Lo que se indica en la consulta se cumple en casa.", url: "/" },
}
export const viewport: Viewport = { themeColor: "#1A0C2A" }

export default function WebLayout({ children }: { children: ReactNode }) {
  return <AreaIntl area="web">{children}</AreaIntl>
}
