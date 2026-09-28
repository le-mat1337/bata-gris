import type { GuidedReview } from "@/lib/schemas/guided-review"
import { guidedIssue, guidedText, allExcluded } from "./guided-review"
import type { MedicalResult } from "@/lib/schemas/medical-result"
import {
  clinicalValidationRequestSchema,
  editedTextSchema,
  rejectionNoteSchema,
  REQUIRED_SECTION_KEYS,
  type ClinicalValidationRequest,
  type SectionKey,
  type ValidationAction,
} from "@/lib/schemas/clinical-validation"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"

export interface SectionReviewState {
  guided?: GuidedReview
  draft?: GuidedReview
  rejectionDraft?: string
  action: ValidationAction | null
  editedText: string
  note: string
}
export const INITIAL_SECTION_STATE: SectionReviewState = { action: null, editedText: "", note: "" }
export function isResolved(state: SectionReviewState): boolean {
  if (state.draft || state.rejectionDraft !== undefined) return false
  if (state.guided && (guidedIssue(state.guided) || allExcluded(state.guided))) return false
  if (state.action === "accepted") return true
  if (state.action === "edited")
    return editedTextSchema.safeParse(state.editedText).success && state.note.trim().length <= 2000
  if (state.action === "rejected") return rejectionNoteSchema.safeParse(state.note).success
  return false
}
export function reviewStatus(state: SectionReviewState): string {
  if (!isResolved(state))
    return state.action === "edited"
      ? "Editando — revisá el texto"
      : state.action === "rejected"
        ? "Falta motivo válido"
        : "Pendiente de revisión"
  return state.action === "accepted"
    ? "Revisada · aceptada"
    : state.action === "edited"
      ? "Revisada · editada"
      : "Revisada · rechazada"
}
/** Único payload para previa y envío. No contiene originales ni datos de firma. */
export function reviewRequest(
  analysis: ClinicalAnalysis,
  sections: Record<SectionKey, SectionReviewState>,
  notes: string,
  medicalResult?: MedicalResult | null,
) {
  if (!REQUIRED_SECTION_KEYS.every((key) => isResolved(sections[key]))) return null
  const payload: ClinicalValidationRequest = {
    ...(medicalResult ? { validationVersion: "clinical-validation.v2" as const, medicalResult } : {}),
    ...(Object.values(sections).some((s) => s.guided)
      ? { validationVersion: "clinical-validation.v3" as const }
      : {}),
    sourceAiMetadata: analysis.metadata,
    sections: REQUIRED_SECTION_KEYS.map((sectionKey) => {
      const state = sections[sectionKey]
      if (state.action === "edited")
        return {
          sectionKey,
          action: "edited",
          final: state.guided ? guidedText(state.guided, analysis) : state.editedText.trim(),
          ...(state.guided ? { guided: state.guided } : {}),
          ...(state.note.trim() ? { note: state.note.trim() } : {}),
        }
      if (state.action === "rejected")
        return { sectionKey, action: "rejected", final: null, note: state.note.trim() }
      return { sectionKey, action: "accepted" }
    }),
    ...(notes.trim() ? { validationNotes: notes.trim() } : {}),
  }
  if (
    medicalResult?.triage.origen === "ia_aceptada" &&
    (sections.triage.action !== "accepted" ||
      medicalResult.triage.nivel !== analysis.analysis.triage.nivel ||
      medicalResult.triage.fundamento !== analysis.analysis.triage.fundamento)
  )
    return null
  const parsed = clinicalValidationRequestSchema.safeParse(payload)
  return parsed.success ? parsed.data : null
}
