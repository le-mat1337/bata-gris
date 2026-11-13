import {
  detailsInput,
  detailsRequestSchema,
  validateDetails,
  detailsUpdate,
  type PatientDetails,
} from "@/lib/patients/details"
import { registrationBase } from "@/lib/patients/registration"
import { calculateAgeFromBirthDate } from "@/lib/consultations/patient"
import { z } from "zod"
import { patientEditSchema } from "@/lib/patients/schema"
import {
  fieldErrors,
  getAuthenticatedStaff,
  privateJson,
  writePatient,
} from "@/lib/patients/server"
import { apiError } from "@/lib/care/server"
import { translateMessage } from "@/lib/i18n/server"
import { buildPatientInsert } from "@/lib/consultations/mappers"

type Context = { params: Promise<{ id: string }> }
export async function GET(_request: Request, { params }: Context) {
  const auth = await getAuthenticatedStaff()
  if (auth.doctorId === null) return auth.response
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return apiError(404, "patients.errors.unavailable")
  const { data, error } = await auth.supabase.rpc("patient_admin_read", { p_id: id })
  if (error) return apiError(500, "patients.errors.loadFailed")
  if (!data) return apiError(404, "patients.errors.unavailable")
  return privateJson({ patient: data })
}
export async function PATCH(request: Request, { params }: Context) {
  const auth = await getAuthenticatedStaff()
  if (auth.doctorId === null) return auth.response
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) return apiError(404, "patients.errors.unavailable")
  const { data: current, error: readError } = await auth.supabase.rpc("patient_admin_read", { p_id: id })
  if (readError) return apiError(500, "patients.errors.checkFailed")
  if (!current) return apiError(404, "patients.errors.unavailable")
  const body = await request.json().catch(() => null)
  if (auth.role === "secretary" && (body?.complementaryStudies || body?.data?.complementaryStudies)) return apiError(403, "patients.errors.fieldNotAllowed")
  if (body && typeof body === "object" && "registration" in body) {
    const requestData = detailsRequestSchema.safeParse(body)
    // Los errores de campo salen traducidos en el idioma del pedido, con el texto del formulario (ADR-042).
    if (!requestData.success)
      return privateJson(
        { error: await translateMessage("patients.errors.invalidFields"), errors: await fieldErrors(requestData.error.issues) },
        400,
      )
    const base = registrationBase.safeParse(requestData.data.registration)
    if (!base.success)
      return privateJson(
        { error: await translateMessage("patients.errors.invalidFields"), errors: await fieldErrors(base.error.issues) },
        400,
      )
    const original = detailsInput(current as PatientDetails)
    const errors = validateDetails(base.data, original)
    if (Object.keys(errors).length)
      return privateJson(
        {
          error: await translateMessage("patients.errors.invalidHighlighted"),
          errors: await fieldErrors(Object.entries(errors).map(([key, message]) => ({ path: [key], message }))),
        },
        400,
      )
    const update = detailsUpdate(base.data, original)
    if ("birth_date" in update)
      update.age = base.data.birthDate ? calculateAgeFromBirthDate(base.data.birthDate) : null
    if (auth.role === "doctor" && requestData.data.complementaryStudies !== (current.complementary_studies || ""))
      update.complementary_studies = requestData.data.complementaryStudies.trim() || null
    // Reconcile a lost response, including normalized telephone/name values, without another write.
    if (
      Object.entries(update).every(
        ([key, value]) =>
          JSON.stringify((current as Record<string, unknown>)[key]) === JSON.stringify(value),
      )
    )
      return privateJson({ patient: current })
    const result = await writePatient(auth.supabase, update, {
      id,
      version: requestData.data.version,
      confirmDocumentMatch: requestData.data.confirmDocumentMatch,
    })
    if (result.response) return result.response
    return privateJson({ patient: result.patient })
  }
  const parsed = patientEditSchema.safeParse(body)
  if (!parsed.success) return apiError(400, "patients.errors.invalidRecord")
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
  if (!Object.keys(update).length) return apiError(400, "patients.errors.noChanges")
  const result = await writePatient(auth.supabase, update, {
    id,
    version: parsed.data.version,
    confirmDocumentMatch: parsed.data.confirmDocumentMatch,
  })
  if (result.response) return result.response
  return privateJson({ patient: result.patient })
}
