import type { AdminDoctorUsageRow } from "@/lib/admin/usage-analytics"
import { relativeMoment } from "@/lib/ui-patient"

/** Duración en palabras: «1 h 13 min», «8 min», «menos de 1 min» o «—». */
export function duration(seconds: number) {
  if (!seconds) return "—"
  const minutes = Math.round(seconds / 60)
  if (minutes < 1) return "menos de 1 min"
  const h = Math.floor(minutes / 60)
  return h ? `${h} h ${String(minutes % 60).padStart(2, "0")} min` : `${minutes} min`
}
export const activity = (iso: string | null) => (iso ? relativeMoment(iso).replace(/^./, (c) => c.toUpperCase()) : "Sin actividad")
export function modality(row: AdminDoctorUsageRow) {
  const parts: string[] = []
  if (row.audioInputConsultations) parts.push(`Audio ${row.audioInputConsultations}`)
  if (row.manualInputConsultations) parts.push(`escrita ${row.manualInputConsultations}`)
  if (row.mixedInputConsultations) parts.push(`mixta ${row.mixedInputConsultations}`)
  if (row.unknownInputConsultations) parts.push(`sin dato ${row.unknownInputConsultations}`)
  return parts.length ? parts.join(" · ").replace(/^./, (c) => c.toUpperCase()) : "—"
}
export function feedback(row: AdminDoctorUsageRow) {
  if (row.aiFeedbackUseful === 0 && row.aiFeedbackNotUseful === 0) return "—"
  return `Útil ${row.aiFeedbackUseful} · no útil ${row.aiFeedbackNotUseful}`
}
export const recorded = (row: AdminDoctorUsageRow) =>
  row.totalRecordingDurationSeconds ? `${duration(row.totalRecordingDurationSeconds)} · ${duration(row.averageRecordingDurationSeconds)} por consulta` : "—"
