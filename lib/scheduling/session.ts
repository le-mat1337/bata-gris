import "server-only"
import { createClient } from "@/lib/supabase/server"
import { NextResponse } from "next/server"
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
      response: NextResponse.json({ error: "Sesión requerida" }, { status: 401 }),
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
      response: NextResponse.json({ error: "No se pudo comprobar la cuenta" }, { status: 503 }),
    }
  if (!data || data.deactivated_at || !hospital?.data?.active)
    return {
      client,
      staff: null,
      response: NextResponse.json({ error: "Cuenta no habilitada" }, { status: 403 }),
    }
  return { client, staff: data as Staff, hospital: hospital.data, response: null }
}
