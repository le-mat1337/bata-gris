import type { MedicalResult } from "@/lib/schemas/medical-result"
import type { ClinicalAnalysis } from "@/lib/schemas/clinical-analysis"
import { REQUIRED_SECTION_KEYS, type SectionKey } from "@/lib/schemas/clinical-validation"
import {
  partialReviewSchema,
  type PartialReview,
  type PartialReviewResponse,
} from "@/lib/schemas/partial-review"
import { INITIAL_SECTION_STATE, type SectionReviewState } from "./review"
import { sectionOriginalToText } from "./section-text"

export function packReview(
  analysis: ClinicalAnalysis,
  sections: Record<SectionKey, SectionReviewState>,
  validationNotes: string,
  medicalResult?: MedicalResult | null,
): PartialReview {
  return partialReviewSchema.parse({
    schemaVersion: Object.values(sections).some((s) => s.guided || s.draft || s.rejectionDraft !== undefined)
      ? "partial-review.v3"
      : medicalResult === undefined
        ? "partial-review.v1"
        : "partial-review.v2",
    validationNotes,
    ...(medicalResult === undefined ? {} : { medicalResult }),
    sections: REQUIRED_SECTION_KEYS.map((sectionKey) => {
      const state = sections[sectionKey]
      return {
        sectionKey,
        action: state.action,
        note: state.note,
        ...(state.guided ? { guided: state.guided } : {}),
        ...(state.draft ? { draft: state.draft } : {}),
        ...(state.rejectionDraft !== undefined ? { rejectionDraft: state.rejectionDraft } : {}),
        editedText:
          !state.guided &&
          state.editedText !== "" &&
          state.editedText === sectionOriginalToText(sectionKey, analysis)
            ? { kind: "original" }
            : { kind: "text", value: state.editedText },
      }
    }),
  })
}
export function unpackReview(content: PartialReview, originals: PartialReviewResponse["originalTexts"]) {
  const sections = Object.fromEntries(
    REQUIRED_SECTION_KEYS.map((key) => [key, { ...INITIAL_SECTION_STATE }]),
  ) as Record<SectionKey, SectionReviewState>
  for (const section of content.sections) {
    const editedText =
      section.editedText.kind === "original" ? originals?.[section.sectionKey] : section.editedText.value
    if (editedText === undefined) throw new Error("No se pudo reconstruir la revisión")
    sections[section.sectionKey] = {
      action: section.action,
      note: section.note,
      editedText,
      ...("guided" in section && section.guided ? { guided: section.guided } : {}),
      ...("draft" in section && section.draft ? { draft: section.draft } : {}),
      ...("rejectionDraft" in section && section.rejectionDraft !== undefined
        ? { rejectionDraft: section.rejectionDraft }
        : {}),
    }
  }
  return {
    sections,
    notes: content.validationNotes,
    medicalResult: "medicalResult" in content ? content.medicalResult : undefined,
  }
}
// Orden estable para comparar contenido, sin hashes ni almacenamiento del navegador.
export function sameReview(a: PartialReview | null, b: PartialReview | null) {
  const canonical = (value: PartialReview | null) =>
    value &&
    JSON.stringify({
      ...value,
      sections: REQUIRED_SECTION_KEYS.map(
        (sectionKey) =>
          value.sections.find((s) => s.sectionKey === sectionKey) ?? {
            sectionKey,
            action: null,
            editedText: { kind: "text", value: "" },
            note: "",
          },
      ),
    })
  return canonical(a) === canonical(b)
}
