import { documentSchema, documentSections } from "@/lib/voice/contracts"
import type { ConsultationStatus } from "@/lib/consultations/types"
import { spanishText, type PatientsT } from "./text"
type DiagnosisStatus = "provisional" | "confirmado" | "descartado"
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
  diagnoses: { text: string; status: DiagnosisStatus; label: string }[]
  summary: { label: string; text: string }[]
  followup: string | null
  referral: string | null
  source: string
}
/** Tarjeta del historial. Los rótulos de las secciones vienen de documentSections (contrato voice.v1). */
export function historyCard(c: HistoryRow, draft?: unknown, t: PatientsT = spanishText().t): HistoryCard {
  const snapshot = c.doctor_validated_output as { document?: unknown } | null
  const result = documentSchema.safeParse(c.status === "validated" ? snapshot?.document : draft)
  const d = result.success ? result.data : null
  return {
    id: c.id,
    status: c.status,
    created_at: c.created_at,
    reason: d?.reason || null,
    diagnoses:
      d?.diagnoses.filter((x) => x.name.trim()).map((x) => ({ text: x.name, status: x.status, label: t(`history.diagnosis.${x.status}`) })) ?? [],
    summary: d ? documentSections(d).filter(([, text]) => text.trim()).map(([label, text]) => ({ label, text })) : [],
    followup: d?.followUp || null,
    referral: null,
    source: t(c.status === "validated" ? "history.source.validated" : "history.source.draft"),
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
