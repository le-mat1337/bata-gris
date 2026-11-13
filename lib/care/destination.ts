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
  // Qué consulta falló y por qué, sin datos de la persona: el error es intermitente y no se reprodujo en local.
  const motivo = (r: { error: { code: string; message: string } | null; status: number }) =>
    r.error ? { status: r.status, code: r.error.code, message: r.error.message.slice(0, 160) } : null
  if (staff.error || admin.error || care.error)
    // i18n-ignore: error interno (registro y check-ingreso-destino.mjs); no se muestra
    throw Error("No se pudo comprobar la cuenta", { cause: { staff: motivo(staff), admin: motivo(admin), care: motivo(care) } })
  let work: string | null = null
  if (staff.data && !staff.data.deactivated_at) {
    const hospital = await client
      .from("hospitals")
      .select("active")
      .eq("id", staff.data.hospital_id)
      .maybeSingle()
    // i18n-ignore: error interno; no se muestra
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
/** Destino justo después de un ingreso correcto. Si no se puede elegir el panel, la sesión ya está abierta: se vuelve a
 *  `respaldo` (/login), donde el proxy lo elige de nuevo, en vez de mostrar un error. Queda registrado sin datos de la
 *  persona, para encontrar la causa del «No se pudo comprobar la cuenta» intermitente. */
export async function destinoTrasIngreso(client: SupabaseClient, user: User, next: unknown, respaldo: string) {
  try {
    return await loginDestination(client, user, next)
  } catch (e) {
    console.error("[ingreso] no se pudo elegir el panel", JSON.stringify((e as Error).cause ?? (e as Error).message))
    return respaldo
  }
}
