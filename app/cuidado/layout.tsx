import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import type { Viewport } from "next"
import { createClient } from "@/lib/supabase/server"
import "@/components/care/care.css"
import "@/components/care/proto.css"
import { ToastProvider } from "@/components/care/proto/shell"
import { CareNoAccess } from "@/components/care/proto/no-access"
import { readCare } from "@/lib/care/server"
import { accountDestinations } from "@/lib/care/destination"
export const dynamic = "force-dynamic"
export const metadata = {
  title: "Bata Gris",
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
  themeColor: "#FBFAFD",
}
export default async function CareLayout({ children }: { children: ReactNode }) {
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) redirect("/login?care=1")
  // Staff without a care profile or links would see a space whose actions all fail (HAL-C04).
  // A read error falls through: the portal shows it and never an empty patient list.
  let noAccess: string | null | undefined
  try {
    const care = await readCare()
    if ("profile" in care && !care.profile && care.patients.length === 0)
      noAccess = (await accountDestinations(client, user).catch(() => ({ work: null }))).work
  } catch {}
  return (
    <div className="care-root">
      <div className="app-frame">
        <div className="app-shell">
          <a href="#care-content" className="sr-only focus:not-sr-only">
            Saltar al contenido
          </a>
          <ToastProvider>{noAccess !== undefined ? <CareNoAccess work={noAccess} /> : children}</ToastProvider>
        </div>
      </div>
    </div>
  )
}
