/**
 * Tipos de la capa de consultas.
 *
 * Sesión 5: el formulario legacy desapareció; el flujo nuevo solo maneja la
 * identidad mínima modelada del paciente (nombre/DNI/edad/género/cobertura,
 * todos opcionales). El resto de la PII del prototipo (domicilio, teléfono,
 * email, nacionalidad, persona a cargo) quedó deliberadamente fuera del
 * modelo y no existe ni en la UI ni en la base.
 */

import type { CampoClinico } from "@/lib/schemas/clinical-analysis"

/** Re-export del estado explícito de campo clínico (ver schema Zod). */
export type { CampoClinico } from "@/lib/schemas/clinical-analysis"

/** Género tal como lo modela el enum `patient_gender` de la base (Sesión 9). */
export type PatientGender = "female" | "male" | "non_binary" | "other" | "unknown"

/**
 * Estados del ciclo de vida de una consulta (enum `consultation_status`).
 * Flujo vigente: draft → summarized → ai_generated → validated.
 * `transcribed` es LEGACY (formato anterior a la Sesión 8, minimización de
 * transcripciones): ya no se escribe, pero puede aparecer en filas viejas.
 */
export type ConsultationStatus = "draft" | "summarized" | "transcribed" | "ai_generated" | "validated"

/** Datos opcionales del paciente que acepta `POST /api/consultations`. */
export interface NewConsultationPatientInput {
  fullName?: string
  dni?: string
  age?: number
  gender?: PatientGender
  coverage?: string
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
export interface ConsultationPatient {
  id: string
  full_name: string | null
  dni: string | null
  age: number | null
  gender: PatientGender | null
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

/**
 * Resumen clínico de la consulta (Sesión 8). Texto NO literal, validado por
 * el médico; reemplaza a las transcripciones literales (deprecadas). Null en
 * `draft` y en filas legacy sin resumen.
 */
export type ClinicalSummary = string | null
