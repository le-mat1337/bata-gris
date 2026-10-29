import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import type { Viewport } from "next"
import { createClient } from "@/lib/supabase/server"
import "@/components/care/care.css"
import "@/components/care/proto.css"
import { ToastProvider } from "@/components/care/proto/shell"
import { CareFrame } from "@/components/care/frame/care-frame"
import { CareNoAccess } from "@/components/care/proto/no-access"
import { readCare } from "@/lib/care/server"
import { accountDestinations } from "@/lib/care/destination"
export const dynamic = "force-dynamic"
export const metadata = {
  title: { default: "Bata Gris", template: "%s · Bata Gris" },
  robots: { index: false, follow: false },
  manifest: "/care.webmanifest",
  appleWebApp: { capable: true, title: "Bata Gris", statusBarStyle: "default" as const },
  icons: {
    icon: [{ url: "/care/brand/favicon.png", type: "image/png" }],
    apple: "/care/brand/apple-touch-icon.png",
  },
}
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F5F4FB",
}
export default async function CareLayout({ children }: { children: ReactNode }) {
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) redirect("/login?care=1")
  // Staff without a care profile or links would see a space whose actions all fail (HAL-C04).
  // A read error falls through: the portal shows it and never an empty patient list.
  let noAccess = false
  let work: string | null = null
  try {
    work = (await accountDestinations(client, user)).work
  } catch {}
  try {
    const care = await readCare()
    noAccess = "profile" in care && !care.profile && care.patients.length === 0
  } catch {}
  return <ToastProvider>{noAccess ? <CareNoAccess work={work} /> : <CareFrame work={work}>{children}</CareFrame>}</ToastProvider>
}
