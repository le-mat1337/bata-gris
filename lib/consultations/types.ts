import type { ExtendedPatient as importType } from "@/lib/patients/presentation"
/**
 * Tipos de la capa de consultas.
 *
 * Sesión 5: el formulario legacy desapareció y el flujo solo manejaba la
 * identidad mínima del paciente. Sesión 12: por requerimiento de gestión
 * clínica se agrega una ficha administrativa extendida (apellido, fecha de
 * nacimiento, nacionalidad, domicilio, contacto, estudios complementarios).
 * Esa PII administrativa sigue protegida por RLS y NUNCA se envía a OpenAI,
 * no se loguea ni participa del análisis clínico de IA
 * (ver docs/SECURITY_AND_PRIVACY.md).
 */

/** Género tal como lo modela el enum `patient_gender` de la base (Sesión 9). */
export type PatientGender = "female" | "male" | "non_binary" | "other" | "unknown"

/**
 * Estado de cobertura declarado (Sesión 12). `null`/ausente = no informado;
 * nunca se inventa cobertura. `coverage` (texto libre) lo complementa.
 */
export type PatientCoverageStatus = "with_coverage" | "without_coverage" | "unknown"

/** Business state; capture and processing live in voice_sessions. */
export type ConsultationStatus = "draft" | "validated"

/** Datos de la ficha administrativa, independiente del alta breve de consulta. */
export interface NewConsultationPatientInput {
  firstName?: string
  lastName?: string
  fullName?: string
  dni?: string
  birthDate?: string
  gender?: PatientGender
  nationality?: string
  address?: string
  locality?: string
  country?: string
  postalCode?: string
  phone?: string
  email?: string
  coverage?: string
  coverageStatus?: PatientCoverageStatus
  complementaryStudies?: string
}

/** Proyección mínima del documento para búsquedas y listados. */
export interface ConsultationStructuredData {
  motivoConsulta?: string
  [key: string]: unknown
}

/** Paciente asociado tal como lo devuelve la API de listado/detalle. */
export interface ConsultationPatient extends importType {
  id: string
  full_name: string | null
  first_name: string | null
  last_name: string | null
  dni: string | null
  age: number | null
  birth_date: string | null
  gender: PatientGender | null
  nationality: string | null
  address: string | null
  locality: string | null
  country: string | null
  postal_code: string | null
  phone: string | null
  email: string | null
  coverage: string | null
  coverage_status: PatientCoverageStatus | null
  complementary_studies: string | null
}

/** Decisión médica final sobre la interconsulta/derivación (Sesión 13). */
export type InterconsultationDecision = "pending" | "accepted" | "dismissed" | "not_applicable"

/** Item del listado `GET /api/consultations`. */
export interface ConsultationListItem {
  id: string
  status: ConsultationStatus
  created_at: string
  structured_data: ConsultationStructuredData | null
  /** Seguimiento clínico (Sesión 13); null en filas previas/sin definir. */
  follow_up_required: boolean | null
  interconsultation_decision: InterconsultationDecision | null
  patient: ConsultationPatient | null
}

/**
 * Resumen clínico de la consulta (Sesión 8). Texto NO literal, validado por
 * el médico; reemplaza a las transcripciones literales (deprecadas). Null en
 * `draft` y en filas legacy sin resumen.
 */
export type ClinicalSummary = string | null
