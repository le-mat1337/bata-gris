import { registrationRequestSchema, registrationRow } from "@/lib/patients/registration"
import { getAuthenticatedDoctor, privateJson, patientWriteError } from "@/lib/patients/server"
export async function POST(request: Request) {
  const auth = await getAuthenticatedDoctor()
  if (auth.doctorId === null) return auth.response
  const parsed = registrationRequestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success)
    return privateJson({ error: "Revisá los campos de la ficha", issues: parsed.error.issues }, 400)
  const { data, error } = await auth.supabase.rpc("register_patient", {
    p_data: registrationRow(parsed.data.data),
    p_attempt_id: parsed.data.attemptId,
    p_confirmed_ids: parsed.data.confirmedMatchIds,
  })
  if (error) return patientWriteError(error.code)
  if (data?.code === "document_match")
    return privateJson(
      { ...data, error: "Revisá las fichas con este documento antes de continuar." },
      409,
    )
  if (data?.code) return patientWriteError(data.code)
  return privateJson(data)
}
