import type { AdminDoctorUsageRow } from "@/lib/admin/usage-analytics"
import type { Translator } from "@/lib/i18n/types"
import { relativeMoment } from "@/lib/ui-patient"

// Textos del uso por profesional: reciben el traductor de la pantalla (ADR-042).
type T = Translator<"admin">

/** Duración en palabras: «1 h 13 min», «8 min», «menos de 1 min» o «—». */
export function duration(seconds: number, t: T) {
  if (!seconds) return "—"
  const minutes = Math.round(seconds / 60)
  if (minutes < 1) return t("usage.duration.lessThanMinute")
  const h = Math.floor(minutes / 60)
  return h ? t("usage.duration.hoursMinutes", { hours: h, minutes: String(minutes % 60).padStart(2, "0") }) : t("usage.duration.minutes", { minutes })
}
export const activity = (iso: string | null, t: T) => (iso ? relativeMoment(iso).replace(/^./, (c) => c.toUpperCase()) : t("usage.noActivity"))
export function modality(row: AdminDoctorUsageRow, t: T) {
  const parts: string[] = []
  if (row.audioInputConsultations) parts.push(t("usage.modality.audio", { count: row.audioInputConsultations }))
  if (row.manualInputConsultations) parts.push(t("usage.modality.manual", { count: row.manualInputConsultations }))
  if (row.mixedInputConsultations) parts.push(t("usage.modality.mixed", { count: row.mixedInputConsultations }))
  if (row.unknownInputConsultations) parts.push(t("usage.modality.unknown", { count: row.unknownInputConsultations }))
  return parts.length ? parts.join(" · ").replace(/^./, (c) => c.toUpperCase()) : "—"
}
export function feedback(row: AdminDoctorUsageRow, t: T) {
  if (row.aiFeedbackUseful === 0 && row.aiFeedbackNotUseful === 0) return "—"
  return t("usage.feedback", { useful: row.aiFeedbackUseful, notUseful: row.aiFeedbackNotUseful })
}
export const recorded = (row: AdminDoctorUsageRow, t: T) =>
  row.totalRecordingDurationSeconds
    ? t("usage.recorded", { total: duration(row.totalRecordingDurationSeconds, t), average: duration(row.averageRecordingDurationSeconds, t) })
    : "—"
