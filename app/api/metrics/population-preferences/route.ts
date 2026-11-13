import { NextRequest } from "next/server"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { populationPreferencesSchema } from "@/lib/clinical/contracts"
import { apiError } from "@/lib/care/server"
export async function PUT(req: NextRequest) {
  const auth = await clinicalSession()
  if (auth.response) return auth.response
  const parsed = populationPreferencesSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError(400, "metrics.errors.invalidSelection")
  const { error } = await auth.client
    .from("clinical_population_preferences")
    .upsert({ doctor_id: auth.doctorId, enabled: parsed.data.enabled })
  return error ? apiError(503, "metrics.errors.selectionNotSaved") : privateClinical(parsed.data)
}
