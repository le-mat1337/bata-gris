import type { ConsultationStatus } from "./types"

/** Presentación común. Los enlaces nunca disparan una transición clínica. */
export const CONSULTATION_PRESENTATION: Record<
  ConsultationStatus,
  { label: string; action: string; className: string }
> = {
  draft: {
    label: "Consulta sin completar",
    action: "Continuar consulta",
    className: "bg-slate-100 text-slate-700 border-slate-300",
  },
  summarized: {
    label: "Resumen confirmado",
    action: "Ir a generar análisis",
    className: "bg-teal-50 text-teal-800 border-teal-300",
  },
  transcribed: {
    label: "Formato anterior",
    action: "Ver detalle",
    className: "bg-slate-100 text-slate-700 border-slate-300",
  },
  ai_generated: {
    label: "Revisión médica pendiente",
    action: "Revisar análisis",
    className: "bg-amber-50 text-amber-800 border-amber-300",
  },
  validated: {
    label: "Consulta validada",
    action: "Ver informe",
    className: "bg-emerald-50 text-emerald-800 border-emerald-300",
  },
}
