import { NextRequest } from "next/server"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { populationPreferencesSchema } from "@/lib/clinical/contracts"
export async function PUT(req: NextRequest) {
  const auth = await clinicalSession()
  if (auth.response) return auth.response
  const parsed = populationPreferencesSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return privateClinical({ error: "Selección inválida" }, 400)
  const { error } = await auth.client
    .from("clinical_population_preferences")
    .upsert({ doctor_id: auth.doctorId, enabled: parsed.data.enabled })
  return error
    ? privateClinical({ error: "No se pudo guardar la selección" }, 503)
    : privateClinical(parsed.data)
}
