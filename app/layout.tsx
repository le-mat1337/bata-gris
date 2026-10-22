import type React from "react"
import type { Metadata } from "next"
import { Inter } from "next/font/google"
import "./globals.css"
import { APP_NAME, APP_DESCRIPTION } from "@/lib/brand"
import { ReminderSession } from "@/components/care/reminder-session"
import { Toaster } from "@/components/ui/sonner"
import { ConfirmHost } from "@/components/ui/confirm-dialog"

// Tipografía del lado médico (rework L0): Inter tiene dígitos tabulares para horas, documentos y signos vitales.
// El portal de cuidado conserva DM Sans y Syne desde su propio CSS.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" })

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
    <html lang="es-AR" className={inter.variable} suppressHydrationWarning>
      <body>
        {children}
        <ReminderSession />
        <ConfirmHost />
        <Toaster />
      </body>
    </html>
  )
}
