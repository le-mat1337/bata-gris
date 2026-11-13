import { registrationRequestSchema, registrationRow } from "@/lib/patients/registration"
import { getAuthenticatedStaff, privateJson, patientWriteError, validationText } from "@/lib/patients/server"
import { translateMessage } from "@/lib/i18n/server"
export async function POST(request: Request) {
  const auth = await getAuthenticatedStaff()
  if (auth.doctorId === null) return auth.response
  const parsed = registrationRequestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    const issues = await Promise.all(
      parsed.error.issues.map(async (issue) => ({ ...issue, message: await validationText(issue.message) })),
    )
    return privateJson({ error: await translateMessage("patients.errors.invalidRecord"), issues }, 400)
  }
  const { data, error } = await auth.supabase.rpc("register_patient", {
    p_data: registrationRow(parsed.data.data),
    p_attempt_id: parsed.data.attemptId,
    p_confirmed_ids: parsed.data.confirmedMatchIds,
  })
  if (error) return patientWriteError(error.code)
  if (data?.code === "document_match")
    return privateJson({ ...data, error: await translateMessage("patients.errors.reviewMatches") }, 409)
  if (data?.code) return patientWriteError(data.code)
  return privateJson(data)
}
