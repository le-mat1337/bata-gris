import type { SupabaseClient, User } from "@supabase/supabase-js"
import { careLoginReturn } from "./contracts"

// Normal session client, shared by login, proxy and account navigation.
export async function accountDestinations(client: SupabaseClient, user: User) {
  const [staff, admin, care] = await Promise.all([
    client
      .from("staff_profiles")
      .select("hospital_id,deactivated_at")
      .eq("user_id", user.id)
      .maybeSingle(),
    client.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle(),
    client.from("care_profiles").select("user_id").eq("user_id", user.id).maybeSingle(),
  ])
  if (staff.error || admin.error || care.error) throw Error("No se pudo comprobar la cuenta")
  let work: string | null = null
  if (staff.data && !staff.data.deactivated_at) {
    const hospital = await client
      .from("hospitals")
      .select("active")
      .eq("id", staff.data.hospital_id)
      .maybeSingle()
    if (hospital.error) throw Error("No se pudo comprobar el hospital")
    if (hospital.data?.active) work = "/inicio"
  }
  const bootstrap = (process.env.BATAGRIS_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  if (!work && (admin.data || (user.email && bootstrap.includes(user.email.trim().toLowerCase()))))
    work = "/admin"
  return {
    work,
    care: Boolean(care.data),
    // Sin panel cae en el tablero, que muestra «Cuenta no disponible»; nunca en la landing de / (bucle).
    destination: work ?? (care.data ? "/cuidado" : "/inicio"),
  }
}
export async function loginDestination(client: SupabaseClient, user: User, next?: unknown) {
  return careLoginReturn(next) ?? (await accountDestinations(client, user)).destination
}
