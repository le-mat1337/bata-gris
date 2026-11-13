import type { Metadata, Viewport } from "next"
import type { ReactNode } from "react"
import { getLocale } from "next-intl/server"
import "@/components/web/web.css"
import { AreaIntl } from "@/components/i18n/area-intl"
import { contenidoDe } from "@/lib/web/contenido"

// Landing pública de labatagris.com (fase B, ADR-036): sin manifest (no se instala). Idiomas (ADR-042): se indexa
// solo en español, con canónica en «/»; el inglés (con ?lang=en-US o la cookie) se muestra pero no se indexa.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const { MARCA, HERO } = contenidoDe(locale)
  const title = `${MARCA} · ${HERO.titulo}`
  return {
    title: { absolute: title },
    description: HERO.subtitulo,
    alternates: { canonical: "/" },
    robots: locale === "en-US" ? { index: false, follow: true } : { index: true, follow: true },
    openGraph: { title, description: HERO.frase, url: "/" },
  }
}
export const viewport: Viewport = { themeColor: "#1A0C2A" }

export default function WebLayout({ children }: { children: ReactNode }) {
  return <AreaIntl area="web">{children}</AreaIntl>
}
