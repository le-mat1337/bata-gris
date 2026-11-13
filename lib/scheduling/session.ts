import "server-only"
import { createClient } from "@/lib/supabase/server"
import { apiError } from "@/lib/care/server"
export type Staff = {
  user_id: string
  hospital_id: string
  role: "doctor" | "secretary"
  name: string
  email: string
  deactivated_at: string | null
}
export async function staffSession() {
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  if (!user)
    return {
      client,
      staff: null,
      response: await apiError(401, "staffShell.errors.sessionRequired"),
    }
  const { data, error } = await client
    .from("staff_profiles")
    .select("user_id,hospital_id,role,name,email,deactivated_at")
    .eq("user_id", user.id)
    .maybeSingle()
  const hospital = data
    ? await client
        .from("hospitals")
        .select("id,name,zone,active")
        .eq("id", data.hospital_id)
        .maybeSingle()
    : null
  if (error || hospital?.error)
    return {
      client,
      staff: null,
      response: await apiError(503, "staffShell.errors.accountUnverified"),
    }
  if (!data || data.deactivated_at || !hospital?.data?.active)
    return {
      client,
      staff: null,
      response: await apiError(403, "staffShell.errors.accountDisabled"),
    }
  return { client, staff: data as Staff, hospital: hospital.data, response: null }
}
