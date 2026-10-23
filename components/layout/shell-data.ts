import "server-only"
import { isCurrentUserAdmin } from "@/lib/admin/auth"
import type { Staff, staffSession } from "@/lib/scheduling/session"
import type { ShellAccount } from "@/components/layout/app-shell"

type StaffAuth = Pick<Awaited<ReturnType<typeof staffSession>>, "client"> & { staff: Staff; hospital?: { name?: string } | null }

/** Datos del shell médico; `licenseNumber` vacío significa perfil médico incompleto. */
export async function shellAccount(auth: StaffAuth, hasCare: boolean): Promise<ShellAccount> {
  const [doctor, isAdmin] = await Promise.all([
    auth.staff.role === "doctor"
      ? auth.client.from("doctors").select("license_number").eq("id", auth.staff.user_id).maybeSingle()
      : Promise.resolve({ data: null }),
    isCurrentUserAdmin(),
  ])
  return {
    name: auth.staff.name,
    role: auth.staff.role,
    licenseNumber: doctor.data?.license_number ?? "",
    hospitalName: auth.hospital?.name,
    hasCare,
    isAdmin,
  }
}

export const shellKey = (staff: Staff) => `${staff.user_id}:${staff.hospital_id}:${staff.role}`
