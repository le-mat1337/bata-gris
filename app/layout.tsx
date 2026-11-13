import type React from "react"
import type { Metadata } from "next"
import { Inter, Lora, Montserrat, Nunito_Sans } from "next/font/google"
import "./globals.css"
import { getLocale, getTranslations } from "next-intl/server"
import { APP_NAME } from "@/lib/brand"
import { AreaIntl } from "@/components/i18n/area-intl"
import { ReminderSession } from "@/components/care/reminder-session"
import { InstallPromptListener } from "@/components/brand/install-prompt"
import { Toaster } from "@/components/ui/sonner"
import { ConfirmHost } from "@/components/ui/confirm-dialog"

// Tipografía del lado médico (rework L0): Inter tiene dígitos tabulares para horas, documentos y signos vitales.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" })
// Guía de marca (L9, ADR-033): Montserrat en títulos y cifras, Nunito Sans en el texto y Lora solo en la frase de
// marca. Por ahora solo las usa el cuidado: van en <html> para que también las tomen sus diálogos (se montan fuera
// del portal) y sin precarga, así las pantallas del médico no las descargan.
const montserrat = Montserrat({ subsets: ["latin"], variable: "--font-montserrat", display: "swap", preload: false })
const nunitoSans = Nunito_Sans({ subsets: ["latin"], variable: "--font-nunito-sans", display: "swap", preload: false })
const lora = Lora({ subsets: ["latin"], style: ["italic"], variable: "--font-lora", display: "swap", preload: false })

// Íconos e imagen para compartir: los archivos icon.png, apple-icon.png, favicon.ico y opengraph-image.png de app/
// (logo nuevo, CU-13). APP_URL fija el dominio de las URL absolutas que piden las redes.
// Idioma por pedido (ADR-042): la descripción y el locale de Open Graph siguen al idioma resuelto por el proxy.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale()
  const t = await getTranslations("common.brand")
  return {
    metadataBase: new URL(process.env.APP_URL || "https://labatagris.com"),
    title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
    description: t("description"),
    openGraph: { siteName: "La Bata Gris", locale: locale.replace("-", "_"), type: "website" },
    twitter: { card: "summary_large_image" },
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang={await getLocale()} className={`${inter.variable} ${montserrat.variable} ${nunitoSans.variable} ${lora.variable}`} suppressHydrationWarning>
      <body>
        <AreaIntl area="root">
          {children}
          <ReminderSession />
          <InstallPromptListener />
          <ConfirmHost />
          <Toaster />
        </AreaIntl>
      </body>
    </html>
  )
}
