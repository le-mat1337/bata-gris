import { clinicalValidationSchema, SECTION_LABELS } from "@/lib/schemas/clinical-validation"
import { partialReviewSchema } from "@/lib/schemas/partial-review"
import { formatSectionContent } from "@/lib/reports/final-report-data"
import type { ConsultationStatus } from "@/lib/consultations/types"
import { specialtyLabel } from "@/lib/consultations/specialties"
import { calendarLabel } from "@/lib/home/dates"

export type HistoryRow = {
  id: string
  status: ConsultationStatus
  created_at: string
  clinical_summary: string | null
  structured_data: unknown
  doctor_validated_output: unknown
  follow_up_required: boolean | null
  follow_up_date: string | null
  follow_up_notes: string | null
  interconsultation_decision: string | null
  interconsultation_specialty: string | null
  interconsultation_notes: string | null
}
export type HistoryCard = {
  id: string
  status: ConsultationStatus
  created_at: string
  reason: string | null
  diagnoses: { text: string; label: string }[]
  summary: { label: string; text: string }[]
  followup: string | null
  referral: string | null
  source: string
}
function clinicalText(v: unknown): string | null {
  if (typeof v === "string") return v.trim() || null
  if (!v || typeof v !== "object") return null
  const f = v as { estado?: string; valor?: unknown }
  if (f.estado === "negado_explicitamente") return "Negado explícitamente"
  return f.estado === "informado" && typeof f.valor === "string" ? f.valor.trim() || null : null
}
export function historyCard(c: HistoryRow, review?: unknown): HistoryCard {
  const final = clinicalValidationSchema.safeParse(c.doctor_validated_output)
  const partial = partialReviewSchema.safeParse(review)
  const medical =
    c.status === "validated"
      ? final.success && "medicalResult" in final.data
        ? final.data.medicalResult
        : null
      : partial.success && partial.data.schemaVersion === "partial-review.v2"
        ? partial.data.medicalResult
        : null
  const structured =
    c.structured_data && typeof c.structured_data === "object"
      ? (c.structured_data as Record<string, unknown>)
      : {}
  const followup =
    c.follow_up_required === false
      ? "Sin seguimiento indicado"
      : c.follow_up_required
        ? [
            c.follow_up_date ? calendarLabel(c.follow_up_date) : "Fecha no definida",
            c.follow_up_notes,
          ]
            .filter(Boolean)
            .join(" · ")
        : null
  const referral =
    c.interconsultation_decision === "accepted"
      ? [
          "Derivación indicada",
          c.interconsultation_specialty ? specialtyLabel(c.interconsultation_specialty) : null,
          c.interconsultation_notes,
        ]
          .filter(Boolean)
          .join(" · ")
      : c.interconsultation_decision === "pending"
        ? "Decisión de derivación pendiente"
        : c.interconsultation_decision === "dismissed"
          ? "Derivación descartada"
          : null
  const summary = [
    { label: "Resumen clínico guardado", text: c.clinical_summary || "No registrado" },
  ]
  const diagnoses: HistoryCard["diagnoses"] = []
  if (medical) {
    for (const d of medical.diagnosticos)
      if (d.descripcion.trim())
        diagnoses.push({
          text: d.descripcion,
          label: { confirmado: "Confirmado", provisional: "Presuntivo", descartado: "Descartado" }[
            d.estado
          ],
        })
    for (const [key, label] of [
      ["hallazgos", "Hallazgos relevantes"],
      ["indicaciones", "Indicaciones médicas"],
      ["pautasAlarma", "Pautas de alarma"],
      ["seguimiento", "Seguimiento previsto"],
    ] as const)
      summary.push({ label, text: clinicalText(medical[key]) || "No registrado" })
  } else if (c.status === "validated" && final.success) {
    // Historical accepted/edited sections keep their original clinical meaning.
    for (const section of final.data.sections) {
      if (section.action === "rejected" || section.final == null) continue
      if (section.sectionKey === "diagnosticosDiferenciales" && Array.isArray(section.final)) {
        for (const d of section.final)
          if (d && typeof d === "object" && typeof d.nombre === "string")
            diagnoses.push({ text: d.nombre, label: "Diferencial histórico (no confirmado)" })
      }
      summary.push({
        label: `${SECTION_LABELS[section.sectionKey]} · registro histórico`,
        text: formatSectionContent(section.final),
      })
    }
  }
  if (followup) summary.push({ label: "Plan de seguimiento registrado", text: followup })
  summary.push({ label: "Derivaciones", text: referral || "No registradas" })
  return {
    id: c.id,
    status: c.status,
    created_at: c.created_at,
    reason: medical ? clinicalText(medical.motivo) : clinicalText(structured.motivoConsulta),
    diagnoses,
    summary,
    followup,
    referral,
    source:
      c.status !== "validated"
        ? "Contenido guardado pendiente de validación médica"
        : medical
          ? "Resultado médico validado"
          : "Registro histórico: no contiene un resultado médico en el formato actual",
  }
}
export type HistoryFilters = {
  period: "all" | "month" | "year"
  status: "all" | "pending" | "validated"
  sort: "latest" | "oldest"
  page: number
}
export type HistoryMemory = {
  filters: HistoryFilters
  expanded: string | null
  scroll: number
  focus?: string
}
export const initialHistoryFilters: HistoryFilters = {
  period: "all",
  status: "all",
  sort: "latest",
  page: 1,
}
