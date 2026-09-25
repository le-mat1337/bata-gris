import { documentSchema, normalizeDocument } from "@/lib/patients/registration"
import { getAuthenticatedDoctor, privateJson } from "@/lib/patients/server"
export async function POST(request: Request) {
  const auth = await getAuthenticatedDoctor()
  if (auth.doctorId === null) return auth.response
  const parsed = documentSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return privateJson({ error: "Revisá el documento" }, 400)
  const v = parsed.data
  if (v.documentUnknown) return privateJson({ matches: [] })
  const { data, error } = await auth.supabase.rpc("patient_document_matches", {
    p_type: v.documentType,
    p_country: v.documentCountry,
    p_number: normalizeDocument(v.dni),
  })
  if (error)
    return privateJson({ error: "No se pudieron comprobar las coincidencias. Reintentá." }, 500)
  return privateJson({ matches: data })
}
