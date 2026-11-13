import { z } from "zod"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { apiError } from "@/lib/care/server"
export async function GET(request: Request) {
  const auth = await clinicalSession()
  if (auth.response) return auth.response
  const id = new URL(request.url).searchParams.get("id")
  if (!z.string().uuid().safeParse(id).success) return apiError(404, "schedule.errors.unavailable")
  const { data, error } = await auth.client.rpc("consultation_appointment", { p_id: id })
  if (error) return apiError(503, "schedule.errors.unavailable")
  return privateClinical(data ?? { appointment: null, waiting: [] })
}
