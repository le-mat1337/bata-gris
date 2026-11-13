import type { AdminDoctorUsageRow } from "@/lib/admin/usage-analytics"
import type { Translator } from "@/lib/i18n/types"
import { relativeMoment } from "@/lib/ui-patient"
import type { PatientText } from "@/lib/patients/text"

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
/** «Hoy a las 15:05» · «Today at 3:05 PM»: el momento sale del traductor de pacientes (`text`), como en el resto. */
export const activity = (iso: string | null, t: T, text: PatientText) =>
  iso ? relativeMoment(iso, new Date(), text).replace(/^./, (c) => c.toUpperCase()) : t("usage.noActivity")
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
