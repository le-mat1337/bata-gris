import type { ConsultationStatus } from "./types"

/** Presentación común. Los enlaces nunca disparan una transición clínica. */
export const CONSULTATION_PRESENTATION: Record<
  ConsultationStatus,
  { label: string; action: string; className: string }
> = {
  draft: {
    label: "Consulta sin completar",
    action: "Continuar consulta",
    className: "status-neutral",
  },
  summarized: {
    label: "Resumen confirmado",
    action: "Ir a generar análisis",
    className: "status-info",
  },
  transcribed: {
    label: "Formato anterior",
    action: "Ver detalle",
    className: "status-neutral",
  },
  ai_generated: {
    label: "Revisión médica pendiente",
    action: "Revisar análisis",
    className: "status-warning",
  },
  validated: {
    label: "Consulta validada",
    action: "Ver informe",
    className: "status-success",
  },
}
