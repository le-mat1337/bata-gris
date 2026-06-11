/**
 * Tipos de la capa de consultas.
 *
 * Sesión 5: el formulario legacy desapareció; el flujo nuevo solo maneja la
 * identidad mínima modelada del paciente (nombre/DNI/edad/sexo/cobertura,
 * todos opcionales). El resto de la PII del prototipo (domicilio, teléfono,
 * email, nacionalidad, persona a cargo) quedó deliberadamente fuera del
 * modelo y no existe ni en la UI ni en la base.
 */

/** Sexo tal como lo modela el enum `patient_sex` de la base. */
export type PatientSex = "M" | "F" | "X" | "unknown"

/** Estados del ciclo de vida de una consulta (enum `consultation_status`). */
export type ConsultationStatus = "draft" | "transcribed" | "ai_generated" | "validated"

/** Datos opcionales del paciente que acepta `POST /api/consultations`. */
export interface NewConsultationPatientInput {
  fullName?: string
  dni?: string
  age?: number
  sex?: PatientSex
  coverage?: string
}

/**
 * Datos clínicos legacy que pueden vivir en `consultations.structured_data`
 * (consultas creadas antes de la Sesión 5). Las consultas nuevas nacen con
 * `structured_data = {}`; la estructuración IA llega en la Sesión 6.
 */
export interface ConsultationStructuredData {
  motivoConsulta?: string
  sintomas?: string
  alergias?: string
  medicamentosActuales?: string
  habitosToxicos?: string
  antecedentesQuirurgicos?: string
  enfermedadesPreexistentes?: string
  antecedentesFamiliares?: string
  estudiosComplementarios?: string
  diagnosticoPresuntivo?: string
  planTerapeutico?: string
}

/** Paciente asociado tal como lo devuelve la API de listado/detalle. */
export interface ConsultationPatient {
  id: string
  full_name: string | null
  dni: string | null
  age: number | null
  sex: PatientSex | null
  coverage: string | null
}

/** Item del listado `GET /api/consultations`. */
export interface ConsultationListItem {
  id: string
  status: ConsultationStatus
  created_at: string
  structured_data: ConsultationStructuredData | null
  patient: ConsultationPatient | null
}
