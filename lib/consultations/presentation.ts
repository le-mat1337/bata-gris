import type { ConsultationStatus } from "./types"
export const CONSULTATION_PRESENTATION: Record<ConsultationStatus, { label: string; action: string; className: string }> = {
 draft: { label: "Por terminar", action: "Continuar consulta", className: "status-warning" },
 validated: { label: "Confirmada", action: "Ver consulta", className: "status-success" },
}
