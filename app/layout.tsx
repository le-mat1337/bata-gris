import type React from "react"
import type { Metadata } from "next"
import { Inter, Lora, Montserrat, Nunito_Sans } from "next/font/google"
import "./globals.css"
import { APP_NAME, APP_DESCRIPTION } from "@/lib/brand"
import { ReminderSession } from "@/components/care/reminder-session"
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

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION,
  // Favicon del prototipo de la CEO: la mascota de Bata Gris.
  icons: { icon: [{ url: "/care/brand/favicon.png", type: "image/png" }] },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="es-AR" className={`${inter.variable} ${montserrat.variable} ${nunitoSans.variable} ${lora.variable}`} suppressHydrationWarning>
      <body>
        {children}
        <ReminderSession />
        <ConfirmHost />
        <Toaster />
      </body>
    </html>
  )
}
