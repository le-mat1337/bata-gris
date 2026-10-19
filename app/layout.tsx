import type React from "react"
import type { Metadata } from "next"
import "./globals.css"
import { APP_NAME, APP_DESCRIPTION } from "@/lib/brand"
import { ReminderSession } from "@/components/care/reminder-session"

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
    <html lang="es-AR" suppressHydrationWarning>
      <body>{children}<ReminderSession /></body>
    </html>
  )
}
