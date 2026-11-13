import { documentSchema, normalizeDocument } from "@/lib/patients/registration"
import { apiError } from "@/lib/care/server"
import { getAuthenticatedStaff, privateJson } from "@/lib/patients/server"
export async function POST(request: Request) {
  const auth = await getAuthenticatedStaff()
  if (auth.doctorId === null) return auth.response
  const parsed = documentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return apiError(400, "patients.errors.invalidDocument")
  const v = parsed.data
  if (v.documentUnknown) return privateJson({ matches: [] })
  const { data, error } = await auth.supabase.rpc("patient_document_matches", {
    p_type: v.documentType,
    p_country: v.documentCountry,
    p_number: normalizeDocument(v.dni),
  })
  if (error) return apiError(500, "patients.errors.matchesFailed")
  return privateJson({ matches: data })
}
