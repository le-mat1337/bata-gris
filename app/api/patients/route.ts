import { patientCreateSchema } from "@/lib/patients/schema"
import { getAuthenticatedDoctor, privateJson, writePatient } from "@/lib/patients/server"
import { buildPatientInsert, hasPatientData } from "@/lib/consultations/mappers"
export async function POST(request: Request) {
  const auth = await getAuthenticatedDoctor()
  if (auth.doctorId === null) return auth.response
  const parsed = patientCreateSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return privateJson({ error: "Revisá los campos de la ficha" }, 400)
  const row = buildPatientInsert(parsed.data.data, auth.doctorId)
  if (!hasPatientData(row)) return privateJson({ error: "Completá al menos un dato de la ficha" }, 400)
  const { doctor_id: owner, ...adminData } = row
  void owner
  const result = await writePatient(auth.supabase, adminData, {
    confirmDocumentMatch: parsed.data.confirmDocumentMatch,
  })
  if (result.response) return result.response
  return privateJson({ patientId: result.patient.id })
}
