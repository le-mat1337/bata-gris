import type { NewConsultationPatientInput, PatientCoverageStatus, PatientGender } from "./types"
import { buildFullName, calculateAgeFromBirthDate, normalizeEmptyString } from "./patient"

/**
 * Mapeos del payload de la API → modelo Supabase.
 * Solo server-side (los usa /api/consultations); no meter lógica de UI acá.
 *
 * Sesión 12: la ficha administrativa extendida (apellido, fecha de nacimiento,
 * nacionalidad, domicilio, contacto, estudios complementarios) se persiste en
 * `patients`, pero NUNCA se envía a OpenAI, no se loguea y no entra al análisis
 * clínico de IA (ver docs/SECURITY_AND_PRIVACY.md).
 */

/** `gender` del payload → enum `patient_gender` (cualquier otra cosa → unknown). */
export function mapGender(gender: unknown): PatientGender {
  return gender === "female" || gender === "male" || gender === "non_binary" || gender === "other"
    ? gender
    : "unknown"
}

/** `coverageStatus` del payload → columna `coverage_status` (o null si no informado). */
export function mapCoverageStatus(status: unknown): PatientCoverageStatus | null {
  return status === "with_coverage" || status === "without_coverage" || status === "unknown" ? status : null
}

/**
 * Ficha administrativa del paciente → fila de `patients` para INSERT.
 * `full_name` se construye desde nombre + apellido (o se cae al `fullName`
 * legacy). `age` se deriva de `birth_date` cuando es válida, para mantener
 * compatibilidad con lectores legacy de la columna `age`. El caller debe pasar
 * `doctorId` derivado de la sesión, nunca del cliente.
 */
export function buildPatientInsert(patient: NewConsultationPatientInput, doctorId: string) {
  const birthDate = normalizeEmptyString(patient.birthDate)
  const ageFromBirth = birthDate ? calculateAgeFromBirthDate(birthDate) : null
  return {
    doctor_id: doctorId,
    full_name: buildFullName(patient.firstName, patient.lastName, patient.fullName),
    first_name: normalizeEmptyString(patient.firstName),
    last_name: normalizeEmptyString(patient.lastName),
    dni: normalizeEmptyString(patient.dni),
    birth_date: birthDate,
    age: ageFromBirth,
    gender: mapGender(patient.gender),
    nationality: normalizeEmptyString(patient.nationality),
    address: normalizeEmptyString(patient.address),
    locality: normalizeEmptyString(patient.locality),
    country: normalizeEmptyString(patient.country),
    postal_code: normalizeEmptyString(patient.postalCode),
    phone: normalizeEmptyString(patient.phone),
    email: normalizeEmptyString(patient.email),
    coverage: normalizeEmptyString(patient.coverage),
    coverage_status: mapCoverageStatus(patient.coverageStatus),
    complementary_studies: normalizeEmptyString(patient.complementaryStudies),
  }
}

/** Campos de identidad/admin que disparan la creación de un paciente. */
const PATIENT_PRESENCE_FIELDS = [
  "full_name",
  "first_name",
  "last_name",
  "dni",
  "birth_date",
  "nationality",
  "address",
  "locality",
  "country",
  "postal_code",
  "phone",
  "email",
  "coverage",
  "complementary_studies",
] as const

/**
 * ¿La ficha trae algún dato identificatorio/administrativo? Determina si se
 * crea un paciente o la consulta queda anónima. `gender`/`coverage_status` no
 * cuentan: solos no identifican (gender default = unknown).
 */
export function hasPatientData(row: ReturnType<typeof buildPatientInsert>): boolean {
  return PATIENT_PRESENCE_FIELDS.some((field) => row[field] != null)
}

/**
 * Update conservador al reutilizar un paciente por DNI: solo pisa columnas para
 * las que el formulario trae un valor nuevo no vacío. NUNCA borra datos
 * existentes con null cuando el médico dejó un campo vacío. `gender`/
 * `coverage_status` solo se actualizan si traen un valor concreto distinto de
 * "no informado", para no degradar lo ya cargado. Devuelve null si no hay nada
 * que actualizar.
 */
export function buildPatientAdminUpdate(
  patient: NewConsultationPatientInput,
): Record<string, string | number | null> | null {
  const row = buildPatientInsert(patient, "")
  const update: Record<string, string | number | null> = {}

  for (const field of PATIENT_PRESENCE_FIELDS) {
    const value = row[field]
    if (value != null) update[field] = value
  }

  const gender = mapGender(patient.gender)
  if (gender !== "unknown") update.gender = gender

  const coverageStatus = mapCoverageStatus(patient.coverageStatus)
  if (coverageStatus != null && coverageStatus !== "unknown") update.coverage_status = coverageStatus

  return Object.keys(update).length > 0 ? update : null
}
