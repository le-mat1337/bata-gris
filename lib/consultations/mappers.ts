import type { NewConsultationPatientInput, PatientSex } from "./types"

/**
 * Mapeos del payload de la API → modelo Supabase.
 * Solo server-side (los usa /api/consultations); no meter lógica de UI acá.
 */

/** `sex` del payload → enum `patient_sex` (cualquier otra cosa → unknown). */
export function mapSexo(sex: unknown): PatientSex {
  return sex === "M" || sex === "F" || sex === "X" ? sex : "unknown"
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
    sex: mapSexo(patient.sex),
    coverage: patient.coverage?.trim() || null,
  }
}
