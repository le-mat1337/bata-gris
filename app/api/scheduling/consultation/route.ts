import { z } from "zod"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
export async function GET(request: Request) {
  const auth = await clinicalSession()
  if (auth.response) return auth.response
  const id = new URL(request.url).searchParams.get("id")
  if (!z.string().uuid().safeParse(id).success)
    return privateClinical({ error: "No disponible" }, 404)
  const { data, error } = await auth.client.rpc("consultation_appointment", { p_id: id })
  if (error) return privateClinical({ error: "No disponible" }, 503)
  return privateClinical(data ?? { appointment: null, waiting: [] })
}
