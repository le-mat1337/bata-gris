import { z } from "zod"
import { homeDay, isCalendarDay } from "@/lib/home/dates"
export const METRICS_ZONE = "America/Argentina/Tucuman"
export const blockSchema = z.enum([
  "cohorte",
  "diagnosticos",
  "triage",
  "seguimientos",
  "derivaciones",
  "edad",
  "cobertura",
  "genero",
  "visitas",
])
export type MetricBlock = z.infer<typeof blockSchema>
export const BLOCK_LABELS: Record<MetricBlock, string> = {
  cohorte: "Indicadores principales",
  diagnosticos: "Diagnósticos registrados",
  triage: "Triage registrado en las consultas",
  seguimientos: "Seguimientos indicados",
  derivaciones: "Derivaciones aceptadas",
  edad: "Edad",
  cobertura: "Cobertura registrada",
  genero: "Género administrativo",
  visitas: "Primera consulta y reconsulta",
}
const count = z.number().int().nonnegative()
export const metricsSchema = z.object({
  total: count,
  patients: count,
  anonymous: count,
  followUp: count,
  referrals: count,
  pendingReferrals: count,
  compatible: count,
  unavailable: count,
  diagnosed: count,
  emptyDiagnoses: count,
  unclassified: count,
  incomplete: count,
  base: count,
  rows: z.array(z.object({ key: z.string(), label: z.string(), count })),
})
export type ClinicalMetrics = z.infer<typeof metricsSchema>
export function shiftDay(day: string, amount: number) {
  const d = new Date(day + "T12:00:00Z")
  d.setUTCDate(d.getUTCDate() + amount)
  return d.toISOString().slice(0, 10)
}
export function metricsPeriod(params: URLSearchParams, now = new Date()) {
  const today = homeDay(now, METRICS_ZONE),
    month = today.slice(0, 7) + "-01"
  const mode = params.get("period") ?? "month"
  if (mode === "all") return { mode, start: null, end: null }
  if (mode === "custom") {
    const start = params.get("start") ?? "",
      through = params.get("through") ?? ""
    if (
      !isCalendarDay(start) ||
      !isCalendarDay(through) ||
      start > through ||
      through >= "9999-12-31"
    )
      throw Error("Revisá las fechas y el orden del período.")
    return { mode, start, end: shiftDay(through, 1) }
  }
  if (mode === "previous")
    return { mode, start: shiftDay(month, -1).slice(0, 7) + "-01", end: month }
  if (mode === "30") return { mode, start: shiftDay(today, -29), end: shiftDay(today, 1) }
  if (mode !== "month") throw Error("Período inválido")
  const next = new Date(month + "T12:00:00Z")
  next.setUTCMonth(next.getUTCMonth() + 1)
  return { mode, start: month, end: next.toISOString().slice(0, 10) }
}
