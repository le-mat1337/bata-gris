/**
 * Tipos de la capa de consultas (Sesión 4: persistencia Supabase).
 *
 * `LegacyPatientFormData` describe el shape del formulario legacy del
 * prototipo. Varios de sus campos (domicilio, teléfono, email, nacionalidad,
 * persona a cargo) son PII deliberadamente NO modelada en el MVP: existen en
 * la UI legacy pero el servidor los descarta y nunca llegan a la base.
 * El rediseño real del flujo (y de este formulario) es de la Sesión 5.
 */

export interface LegacyPatientFormData {
  // Datos del paciente (solo nombre/dni/edad/sexo/cobertura se persisten)
  nombreApellido: string
  pteid: string
  edad: number
  fechaNacimiento: string
  genero: string
  nacionalidad: string
  Domicilio: string
  Telefono: string
  Email: string
  cobertura: string
  "Persona a cargo": string
  "Telefono de Persona a cargo": string

  // Datos clínicos (se persisten en consultations.structured_data)
  motivoConsulta: string
  sintomas: string
  alergias: string
  enfermedadesPreexistentes: string
  antecedentesFamiliares: string
  diagnosticoPresuntivo: string
  planTerapeutico: string
  "Estudios Complementarios": string
  medicamentosActuales: string
  habitosToxicos: string
  antecedentesQuirurgicos: string
}

/** Sexo tal como lo modela el enum `patient_sex` de la base. */
export type PatientSex = "M" | "F" | "X" | "unknown"

/** Datos clínicos legacy que viven en `consultations.structured_data`. */
export interface ConsultationStructuredData {
  motivoConsulta: string
  sintomas: string
  alergias: string
  medicamentosActuales: string
  habitosToxicos: string
  antecedentesQuirurgicos: string
  enfermedadesPreexistentes: string
  antecedentesFamiliares: string
  estudiosComplementarios: string
  diagnosticoPresuntivo: string
  planTerapeutico: string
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
  status: "draft" | "transcribed" | "ai_generated" | "validated"
  created_at: string
  structured_data: ConsultationStructuredData
  patient: ConsultationPatient | null
}
