import type { Translator } from "@/lib/i18n/types"
import type { ConsultationDocument } from "./contracts"

// Secciones del documento clínico por id (los campos de documentSchema), con rótulos del idioma pedido (ADR-042).
// Pantalla y PDF reciben `t` del espacio «voice». En es-AR el resultado es idéntico al de documentSections() de
// contracts.ts, que conserva el contrato voice.v1 (scripts/check-voice-i18n.mjs lo compara).
export const DOCUMENT_SECTIONS = [
  "reason",
  "summary",
  "findings",
  "diagnoses",
  "recommendations",
  "doctorTreatment",
  "medicationOptions",
  "alarms",
  "followUp",
  "triage",
  "limitations",
] as const
export type DocumentSectionId = (typeof DOCUMENT_SECTIONS)[number]
export type DocumentSection = { id: DocumentSectionId; label: string; text: string }

/** «2 · Naranja · Muy urgente» o «Información insuficiente» (C-05: número, color y etiqueta). */
export function triageText(level: ConsultationDocument["triage"]["level"], t: Translator<"voice">) {
  return level
    ? `${level} · ${t(`priority.colors.level${level}`)} · ${t(`priority.levels.level${level}`)}`
    : t("priority.none")
}

export function documentSectionTexts(d: ConsultationDocument, t: Translator<"voice">): DocumentSection[] {
  const text: Record<DocumentSectionId, string> = {
    reason: d.reason,
    summary: d.summary,
    findings: d.findings,
    diagnoses: d.diagnoses
      .map((x) => `${x.name} (${t(`diagnosis.inline.${x.status}`)})${x.basis ? ` — ${x.basis}` : ""}`)
      .join("\n"),
    recommendations: d.recommendations,
    doctorTreatment: d.doctorTreatment,
    medicationOptions: d.medicationOptions
      .map((x) => `${x.name}: ${x.rationale}\n${x.references.map((r) => `${r.title}: ${r.url}`).join("\n")}`)
      .join("\n\n"),
    alarms: d.alarms,
    followUp: d.followUp,
    triage: `${triageText(d.triage.level, t)}\n${d.triage.rationale}${
      d.triage.missing.length ? `\n${t("document.missing", { items: d.triage.missing.join("; ") })}` : ""
    }`,
    limitations: d.limitations.join("\n"),
  }
  return DOCUMENT_SECTIONS.map((id) => ({ id, label: t(`sections.${id}`), text: text[id] }))
}
