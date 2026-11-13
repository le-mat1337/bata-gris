import type React from "react"
import { WorkProtection } from "@/components/consultations/work-protection"
import { redirect } from "next/navigation"
import { AppShell } from "@/components/layout/app-shell"
import { AccountUnavailable } from "@/components/layout/minimal-frame"
import { shellAccount, shellKey } from "@/components/layout/shell-data"
import { isCurrentUserAdmin } from "@/lib/admin/auth"
import { staffSession } from "@/lib/scheduling/session"
import { getLocale } from "next-intl/server"
import { staffAppMetadataFor, staffAppViewport } from "@/lib/pwa/staff-app"
import { AreaIntl } from "@/components/i18n/area-intl"
export async function generateMetadata() {
  return staffAppMetadataFor(await getLocale())
}
export const viewport = staffAppViewport
export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const auth = await staffSession()
  const care = await auth.client.from("care_profiles").select("user_id").maybeSingle()
  const hasCare = !care.error && Boolean(care.data)
  if (!auth.staff) {
    if (auth.response?.status === 401) redirect("/login")
    if (await isCurrentUserAdmin()) redirect("/admin")
    if (hasCare) redirect("/cuidado")
    return (
      <AreaIntl area="staff">
        <AccountUnavailable unverified={auth.response?.status === 503} />
      </AreaIntl>
    )
  }
  const account = await shellAccount({ ...auth, staff: auth.staff }, hasCare)
  if (account.role === "doctor" && !account.licenseNumber) redirect("/profile")
  return (
    <AreaIntl area="staff">
      <WorkProtection>
        <AppShell key={shellKey(auth.staff)} account={account}>
          {children}
        </AppShell>
      </WorkProtection>
    </AreaIntl>
  )
}
