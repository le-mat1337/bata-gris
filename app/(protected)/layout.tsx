import type React from "react"
import { WorkProtection } from "@/components/consultations/work-protection"
import { redirect } from "next/navigation"
import { AppShell } from "@/components/layout/app-shell"
import { isCurrentUserAdmin } from "@/lib/admin/auth"
import { staffSession } from "@/lib/scheduling/session"
export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const auth = await staffSession()
  const care = await auth.client.from("care_profiles").select("user_id").maybeSingle()
  const hasCare = !care.error && Boolean(care.data)
  if (!auth.staff) {
    if (auth.response?.status === 401) redirect("/login")
    if (await isCurrentUserAdmin()) redirect("/admin")
    if (hasCare) redirect("/cuidado")
    return (
      <main className="mx-auto max-w-lg space-y-4 p-8">
        <h1 className="text-xl font-semibold">Cuenta no disponible</h1>
        <p>Contactá al administrador para comprobar tu acceso.</p>
        <form action="/logout" method="post">
          <button className="underline">Cerrar sesión</button>
        </form>
      </main>
    )
  }
  const { data: doctor } =
    auth.staff.role === "doctor"
      ? await auth.client
          .from("doctors")
          .select("license_number")
          .eq("id", auth.staff.user_id)
          .maybeSingle()
      : { data: null }
  if (auth.staff.role === "doctor" && !doctor?.license_number) redirect("/profile")
  return (
    <WorkProtection>
      <AppShell
        key={`${auth.staff.user_id}:${auth.staff.hospital_id}:${auth.staff.role}`}
        doctor={{
          name: auth.staff.name,
          license_number: doctor?.license_number ?? "",
        }}
        role={auth.staff.role}
        hospitalName={auth.hospital?.name}
        hasCare={hasCare}
        isAdmin={await isCurrentUserAdmin()}
      >
        {children}
      </AppShell>
    </WorkProtection>
  )
}
