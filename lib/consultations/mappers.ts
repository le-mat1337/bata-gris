import type { ConsultationStructuredData, PatientSex } from "./types"

/**
 * Mapeos del payload legacy del formulario → modelo Supabase.
 * Solo server-side (los usa /api/consultations); no meter lógica de UI acá.
 */

/** `genero` legacy ("M"/"F"/"X"/otro) → enum `patient_sex`. */
export function mapSexo(genero: unknown): PatientSex {
  return genero === "M" || genero === "F" || genero === "X" ? genero : "unknown"
}

interface LegacyClinicalFields {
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

/**
 * Campos clínicos legacy → `consultations.structured_data`.
 * Regla clínica: los strings se guardan tal cual — "no informa" significa
 * "no informado", NUNCA se normaliza a "niega"/"sin antecedentes".
 */
export function buildStructuredData(payload: LegacyClinicalFields): ConsultationStructuredData {
  return {
    motivoConsulta: payload.motivoConsulta ?? "",
    sintomas: payload.sintomas ?? "",
    alergias: payload.alergias ?? "",
    medicamentosActuales: payload.medicamentosActuales ?? "",
    habitosToxicos: payload.habitosToxicos ?? "",
    antecedentesQuirurgicos: payload.antecedentesQuirurgicos ?? "",
    enfermedadesPreexistentes: payload.enfermedadesPreexistentes ?? "",
    antecedentesFamiliares: payload.antecedentesFamiliares ?? "",
    estudiosComplementarios: payload.estudiosComplementarios ?? "",
    diagnosticoPresuntivo: payload.diagnosticoPresuntivo ?? "",
    planTerapeutico: payload.planTerapeutico ?? "",
  }
}

interface LegacyPatientFields {
  nombreApellido?: string
  pteid?: string
  edad?: number
  genero?: string
  cobertura?: string
}

/**
 * Datos de identidad legacy → fila de `patients`.
 * Minimización deliberada de PII (docs/DATA_MODEL.md): domicilio, teléfono,
 * email, nacionalidad y persona a cargo NO se persisten; el caller debe
 * pasar `doctorId` derivado de la sesión, nunca del cliente.
 */
export function buildPatientInsert(payload: LegacyPatientFields, doctorId: string) {
  return {
    doctor_id: doctorId,
    full_name: payload.nombreApellido?.trim() || null,
    dni: payload.pteid?.trim() || null,
    age:
      typeof payload.edad === "number" && payload.edad >= 0 && payload.edad <= 130
        ? Math.trunc(payload.edad)
        : null,
    sex: mapSexo(payload.genero),
    coverage: payload.cobertura?.trim() || null,
  }
}
