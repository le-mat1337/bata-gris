import type { NewConsultationPatientInput, PatientGender } from "./types"

/**
 * Mapeos del payload de la API → modelo Supabase.
 * Solo server-side (los usa /api/consultations); no meter lógica de UI acá.
 */

/** `gender` del payload → enum `patient_gender` (cualquier otra cosa → unknown). */
export function mapGender(gender: unknown): PatientGender {
  return gender === "female" || gender === "male" || gender === "non_binary" || gender === "other"
    ? gender
    : "unknown"
}

/**
 * Identidad mínima del paciente → fila de `patients`.
 * Minimización deliberada de PII (docs/DATA_MODEL.md): domicilio, teléfono,
 * email, nacionalidad y persona a cargo NO están modelados; el caller debe
 * pasar `doctorId` derivado de la sesión, nunca del cliente.
 */
export function buildPatientInsert(patient: NewConsultationPatientInput, doctorId: string) {
  return {
    doctor_id: doctorId,
    full_name: patient.fullName?.trim() || null,
    dni: patient.dni?.trim() || null,
    age:
      typeof patient.age === "number" && patient.age >= 0 && patient.age <= 130
        ? Math.trunc(patient.age)
        : null,
    gender: mapGender(patient.gender),
    coverage: patient.coverage?.trim() || null,
  }
}
