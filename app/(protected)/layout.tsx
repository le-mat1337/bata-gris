import type React from "react"
import type { Metadata, Viewport } from "next"
import { WorkProtection } from "@/components/consultations/work-protection"
import { redirect } from "next/navigation"
import { AppShell } from "@/components/layout/app-shell"
import { AccountUnavailable } from "@/components/layout/minimal-frame"
import { shellAccount, shellKey } from "@/components/layout/shell-data"
import { isCurrentUserAdmin } from "@/lib/admin/auth"
import { staffSession } from "@/lib/scheduling/session"
// Lado médico instalable (CU-13): su propio manifest, con id fijo /medico.
export const metadata: Metadata = {
  manifest: "/medico.webmanifest",
  appleWebApp: { capable: true, title: "BataGris", statusBarStyle: "default" },
  robots: { index: false, follow: false },
}
export const viewport: Viewport = { themeColor: "#ffffff" }
export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const auth = await staffSession()
  const care = await auth.client.from("care_profiles").select("user_id").maybeSingle()
  const hasCare = !care.error && Boolean(care.data)
  if (!auth.staff) {
    if (auth.response?.status === 401) redirect("/login")
    if (await isCurrentUserAdmin()) redirect("/admin")
    if (hasCare) redirect("/cuidado")
    return <AccountUnavailable unverified={auth.response?.status === 503} />
  }
  const account = await shellAccount({ ...auth, staff: auth.staff }, hasCare)
  if (account.role === "doctor" && !account.licenseNumber) redirect("/profile")
  return (
    <WorkProtection>
      <AppShell key={shellKey(auth.staff)} account={account}>
        {children}
      </AppShell>
    </WorkProtection>
  )
}
