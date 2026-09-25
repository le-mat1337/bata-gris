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

import type { CampoClinico } from "@/lib/schemas/clinical-analysis"

/** Re-export del estado explícito de campo clínico (ver schema Zod). */
export type { CampoClinico } from "@/lib/schemas/clinical-analysis"

/** Género tal como lo modela el enum `patient_gender` de la base (Sesión 9). */
export type PatientGender = "female" | "male" | "non_binary" | "other" | "unknown"

/**
 * Estado de cobertura declarado (Sesión 12). `null`/ausente = no informado;
 * nunca se inventa cobertura. `coverage` (texto libre) lo complementa.
 */
export type PatientCoverageStatus = "with_coverage" | "without_coverage" | "unknown"

/**
 * Estados del ciclo de vida de una consulta (enum `consultation_status`).
 * Flujo vigente: draft → summarized → ai_generated → validated.
 * `transcribed` es LEGACY (formato anterior a la Sesión 8, minimización de
 * transcripciones): ya no se escribe, pero puede aparecer en filas viejas.
 */
export type ConsultationStatus =
  | "draft"
  | "summarized"
  | "transcribed"
  | "ai_generated"
  | "validated"

/**
 * Datos opcionales del paciente que acepta `POST /api/consultations`.
 * Ficha administrativa extendida (Sesión 12); todos los campos son opcionales
 * y el paciente puede seguir siendo anónimo. `fullName` se mantiene solo por
 * compatibilidad: para filas nuevas se construye desde `firstName`/`lastName`.
 */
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

/**
 * Shape laxo de `consultations.structured_data` para la UI de listado.
 *
 * Conviven dos formatos:
 * - Legacy (pre-Sesión 5): strings planos (p. ej. `motivoConsulta: "fiebre"`).
 * - Sesión 6 en adelante: campos con estado explícito (`CampoClinico<T>` de
 *   `lib/schemas/clinical-analysis.ts`), donde la omisión NUNCA es ausencia.
 *
 * La UI debe tolerar ambos; para el shape estricto nuevo usar
 * `StructuredClinicalData` del schema Zod.
 */
export interface ConsultationStructuredData {
  motivoConsulta?: string | CampoClinico<string>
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
