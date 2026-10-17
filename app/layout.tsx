import type React from "react"
import type { Metadata } from "next"
import "./globals.css"
import { APP_NAME, APP_DESCRIPTION } from "@/lib/brand"
import { ReminderSession } from "@/components/care/reminder-session"

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION,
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
