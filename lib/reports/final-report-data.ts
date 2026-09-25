import { specialtyLabel } from "@/lib/consultations/specialties"
import { medicalResultText } from "@/lib/schemas/medical-result"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import {
  REQUIRED_SECTION_KEYS,
  SECTION_LABELS,
  type ClinicalValidation,
  type SectionKey,
  type ValidationAction,
} from "@/lib/schemas/clinical-validation"
import { sectionOriginalToText } from "@/lib/consultations/section-text"
import type { InterconsultationDecision } from "@/lib/consultations/follow-up"
import type { PatientCoverageStatus, PatientGender } from "@/lib/consultations/types"

/**
 * Datos del paciente para el informe (Sesión 12: ficha administrativa
 * extendida). Estos campos son PII administrativa: aparecen en el PDF que
 * descarga el médico, pero NUNCA viajan a OpenAI ni a ningún prompt clínico.
 */
export interface FinalReportPatient {
  fullName: string | null
  documentLabel?: string
  contactOwner?: string
  apartment?: string | null
  dni: string | null
  age: number | null
  birthDate: string | null
  gender: PatientGender | null
  nationality: string | null
  address: string | null
  locality: string | null
  country: string | null
  postalCode: string | null
  phone: string | null
  email: string | null
  coverage: string | null
  coverageStatus: PatientCoverageStatus | null
  complementaryStudies: string | null
}

const EMPTY_REPORT_PATIENT: FinalReportPatient = {
  fullName: null,
  dni: null,
  age: null,
  birthDate: null,
  gender: null,
  nationality: null,
  address: null,
  locality: null,
  country: null,
  postalCode: null,
  phone: null,
  email: null,
  coverage: null,
  coverageStatus: null,
  complementaryStudies: null,
}

/**
 * Normalización de los datos de una consulta `validated` al shape que consume
 * la plantilla PDF (Sesión 10). Todo sale de la DB del lado servidor: el
 * cliente nunca aporta el contenido del informe.
 *
 * Decisiones de seguridad/guardrails:
 * - El informe se titula "Informe clínico validado", NO "diagnóstico final":
 *   los diferenciales sugeridos por IA no se convierten en diagnóstico cerrado.
 * - Solo contenido FINAL validado por el médico. Para una sección `accepted` el
 *   final == original (se reutiliza la serialización guardrail-compliant de
 *   `sectionOriginalToText`); para `edited` se usa el texto del médico; para
 *   `rejected` NO se incluye contenido IA, solo el aviso y el motivo.
 * - NO incluye transcripción literal (no existe; minimización legal Sesión 8).
 */

export const FINAL_REPORT_TITLE = "Informe clínico validado"

/**
 * Labels de sección para el informe. Iguales a SECTION_LABELS salvo los
 * diferenciales, que se rotulan dejando explícito que son impresión clínica
 * validada por el médico, nunca diagnóstico automático (spec Sesión 10).
 */
const REPORT_SECTION_LABELS: Record<SectionKey, string> = {
  ...SECTION_LABELS,
  diagnosticosDiferenciales:
    "Diagnósticos diferenciales / impresión clínica validada por el médico",
}

export interface FinalReportSection {
  key: SectionKey
  label: string
  action: ValidationAction
  /** Texto final validado. null en secciones rechazadas. */
  content: string | null
  /** Motivo del rechazo (solo cuando action === "rejected"). */
  rejectedReason?: string
}

/**
 * Seguimiento clínico para el informe (Sesión 13). Solo se incluye si hay algo
 * cargado (próxima consulta definida o una decisión de interconsulta distinta de
 * "no aplica"). La interconsulta se presenta como DECISIÓN MÉDICA, nunca como
 * mandato de la IA.
 */
export interface FinalReportFollowUp {
  followUpRequired: boolean
  followUpDate: string | null
  followUpNotes: string | null
  /** Solo se muestra si la decisión es distinta de "not_applicable". */
  interconsultationDecision: InterconsultationDecision | null
  interconsultationSpecialty: string | null
  interconsultationNotes: string | null
}

export interface FinalReportData {
  medicalResultText?: string
  reportTitle: string
  consultationId: string
  createdAt: string
  validatedAt: string | null
  doctor: {
    name: string
    licenseNumber: string
    email: string
  }
  patient: FinalReportPatient
  clinicalSummary: string | null
  sections: FinalReportSection[]
  validationNotes: string | null
  /** null cuando no hay seguimiento que mostrar. */
  followUp: FinalReportFollowUp | null
  metadata: {
    validationVersion: string
    promptVersion: string
    modelUsed: string
  }
}

export interface BuildFinalReportInput {
  consultationId: string
  createdAt: string
  validatedAt: string | null
  clinicalSummary: string | null
  validationNotes: string | null
  validation: ClinicalValidation
  /** ai_output parseado: fuente del contenido de secciones aceptadas. Puede ser
   *  null si el ai_output guardado no valida; en ese caso se cae al fallback. */
  analysis: ClinicalAnalysis | null
  doctor: { name: string; licenseNumber: string; email: string }
  patient: FinalReportPatient | null
  /** Datos de seguimiento crudos desde las columnas de `consultations`. */
  followUp: {
    required: boolean | null
    date: string | null
    notes: string | null
    interconsultationDecision: InterconsultationDecision
    interconsultationSpecialty: string | null
    interconsultationNotes: string | null
  }
}

/**
 * Normaliza el seguimiento clínico para el informe. Devuelve null si no hay nada
 * que mostrar: ni próxima consulta definida (required no es booleano) ni una
 * decisión de interconsulta más allá de "no aplica".
 */
export function buildFollowUpReport(
  input: BuildFinalReportInput["followUp"],
): FinalReportFollowUp | null {
  const hasFollowUp = typeof input.required === "boolean"
  const hasInterconsultation = input.interconsultationDecision !== "not_applicable"
  if (!hasFollowUp && !hasInterconsultation) return null

  return {
    followUpRequired: input.required === true,
    followUpDate: input.required === true ? input.date : null,
    followUpNotes: input.notes && input.notes.trim().length > 0 ? input.notes.trim() : null,
    interconsultationDecision: hasInterconsultation ? input.interconsultationDecision : null,
    interconsultationSpecialty:
      hasInterconsultation &&
      input.interconsultationSpecialty &&
      input.interconsultationSpecialty.trim().length > 0
        ? specialtyLabel(input.interconsultationSpecialty)
        : null,
    interconsultationNotes:
      hasInterconsultation &&
      input.interconsultationNotes &&
      input.interconsultationNotes.trim().length > 0
        ? input.interconsultationNotes.trim()
        : null,
  }
}

/**
 * Serializador de respaldo para contenido estructurado opaco (cuando no se
 * dispone del ai_output parseado). Nunca emite JSON crudo como resultado salvo
 * un último recurso muy controlado.
 */
export function formatSectionContent(value: unknown): string {
  if (value === null || value === undefined) return "Sin contenido final."
  if (typeof value === "string") return value.trim() || "Sin contenido final."
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (Array.isArray(value)) {
    if (value.length === 0) return "Sin contenido final."
    return value
      .map((item) => {
        if (item === null || item === undefined) return "- —"
        if (typeof item === "object")
          return `- ${objectToLines(item as Record<string, unknown>).join("; ")}`
        return `- ${String(item)}`
      })
      .join("\n")
  }
  if (typeof value === "object") {
    const lines = objectToLines(value as Record<string, unknown>)
    return lines.length > 0 ? lines.join("\n") : "Sin contenido final."
  }
  return "Sin contenido final."
}

function objectToLines(obj: Record<string, unknown>): string[] {
  return Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => {
      if (Array.isArray(v)) return `${k}: ${v.map((x) => String(x)).join("; ")}`
      if (typeof v === "object") return `${k}: ${JSON.stringify(v)}`
      return `${k}: ${String(v)}`
    })
}

function buildSectionContent(
  key: SectionKey,
  action: ValidationAction,
  final: unknown,
  analysis: ClinicalAnalysis | null,
): string {
  if (action === "edited") {
    return typeof final === "string" && final.trim().length > 0 ? final : "Sin contenido final."
  }
  // accepted: final == original. Preferir la serialización rica del ai_output;
  // si no está disponible, caer al serializador genérico sobre el `final`.
  if (analysis) return sectionOriginalToText(key, analysis)
  return formatSectionContent(final)
}

export function buildFinalReportData(input: BuildFinalReportInput): FinalReportData {
  const sectionsByKey = new Map(
    input.validation.sections.map((section) => [section.sectionKey, section]),
  )

  // Orden canónico (REQUIRED_SECTION_KEYS), no el orden de envío del cliente.
  const sections: FinalReportSection[] = REQUIRED_SECTION_KEYS.map((key) => {
    const section = sectionsByKey.get(key)
    // El schema garantiza que están todas; si faltara, se marca como faltante.
    if (!section) {
      return {
        key,
        label: REPORT_SECTION_LABELS[key],
        action: "rejected",
        content: null,
        rejectedReason: "Sección no encontrada en la validación.",
      }
    }
    if (section.action === "rejected") {
      return {
        key,
        label: REPORT_SECTION_LABELS[key],
        action: "rejected",
        content: null,
        rejectedReason: section.note || "Sin motivo registrado.",
      }
    }
    return {
      key,
      label: REPORT_SECTION_LABELS[key],
      action: section.action,
      content: buildSectionContent(key, section.action, section.final, input.analysis),
    }
  })

  return {
    reportTitle: FINAL_REPORT_TITLE,
    ...("medicalResult" in input.validation
      ? { medicalResultText: medicalResultText(input.validation.medicalResult) }
      : {}),
    consultationId: input.consultationId,
    createdAt: input.createdAt,
    validatedAt: input.validatedAt,
    doctor: input.doctor,
    patient: input.patient ?? EMPTY_REPORT_PATIENT,
    clinicalSummary: input.clinicalSummary,
    sections,
    validationNotes: input.validationNotes,
    followUp: buildFollowUpReport(input.followUp),
    metadata: {
      validationVersion: input.validation.validationVersion,
      promptVersion: input.validation.sourceAiMetadata.promptVersion,
      modelUsed: input.validation.sourceAiMetadata.modelUsed,
    },
  }
}
