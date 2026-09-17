import { z } from "zod"
import { patientEditSchema } from "@/lib/patients/schema"
import { getAuthenticatedDoctor, PATIENT_SELECT, privateJson, writePatient } from "@/lib/patients/server"
import { buildPatientInsert } from "@/lib/consultations/mappers"

type Context = { params: Promise<{ id: string }> }
export async function GET(_request: Request, { params }: Context) {
  const auth = await getAuthenticatedDoctor()
  if (auth.doctorId === null) return auth.response
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return privateJson({ error: "Paciente no disponible" }, 404)
  const { data, error } = await auth.supabase
    .from("patients")
    .select(PATIENT_SELECT)
    .eq("id", id)
    .maybeSingle()
  if (error) return privateJson({ error: "No se pudo cargar la ficha" }, 500)
  if (!data) return privateJson({ error: "Paciente no disponible" }, 404)
  return privateJson({ patient: data })
}
export async function PATCH(request: Request, { params }: Context) {
  const auth = await getAuthenticatedDoctor()
  if (auth.doctorId === null) return auth.response
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return privateJson({ error: "Paciente no disponible" }, 404)
  const { data: current, error: readError } = await auth.supabase
    .from("patients")
    .select(PATIENT_SELECT)
    .eq("id", id)
    .maybeSingle()
  if (readError) return privateJson({ error: "No se pudo comprobar la ficha" }, 500)
  if (!current) return privateJson({ error: "Paciente no disponible" }, 404)
  const parsed = patientEditSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return privateJson({ error: "Revisá los campos de la ficha" }, 400)
  // PATCH solo cambia claves presentes. Los vacíos explícitos permiten borrar.
  const mapped = buildPatientInsert(parsed.data.data, auth.doctorId)
  const columns: Record<string, string> = {
    firstName: "first_name",
    lastName: "last_name",
    fullName: "full_name",
    dni: "dni",
    birthDate: "birth_date",
    gender: "gender",
    nationality: "nationality",
    address: "address",
    locality: "locality",
    country: "country",
    postalCode: "postal_code",
    phone: "phone",
    email: "email",
    coverage: "coverage",
    coverageStatus: "coverage_status",
    complementaryStudies: "complementary_studies",
  }
  const update: Record<string, unknown> = {}
  for (const key of Object.keys(parsed.data.data)) {
    const column = columns[key]
    update[column] = mapped[column as keyof typeof mapped]
  }
  if ("firstName" in parsed.data.data || "lastName" in parsed.data.data) {
    update.full_name =
      [
        update.first_name === undefined ? current.first_name : update.first_name,
        update.last_name === undefined ? current.last_name : update.last_name,
      ]
        .filter(Boolean)
        .join(" ") || null
  }
  if ("birthDate" in parsed.data.data) update.age = mapped.age
  if (!Object.keys(update).length) return privateJson({ error: "No hay cambios para guardar" }, 400)
  const result = await writePatient(auth.supabase, update, {
    id,
    version: parsed.data.version,
    confirmDocumentMatch: parsed.data.confirmDocumentMatch,
  })
  if (result.response) return result.response
  return privateJson({ patient: result.patient })
}
