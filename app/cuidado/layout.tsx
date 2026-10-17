import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { createClient } from "@/lib/supabase/server"
import "@/components/care/care.css"
export const dynamic = "force-dynamic"
export const metadata = {
  title: "Mi cuidado · BataGris",
  robots: { index: false, follow: false },
  manifest: "/care.webmanifest",
  appleWebApp: { capable: true, title: "BataGris" },
  icons: { apple: "/care/icon-192.png" },
}
export default async function CareLayout({ children }: { children: ReactNode }) {
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user) redirect("/login?care=1")
  return (
    <div className="care-root">
      <div className="care-frame">
        <a href="#care-content" className="sr-only focus:not-sr-only">
          Saltar al contenido
        </a>
        {children}
      </div>
    </div>
  )
}
