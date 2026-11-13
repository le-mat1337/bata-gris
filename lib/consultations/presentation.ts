import type { ConsultationStatus } from "./types"
import type { Translator } from "@/lib/i18n/types"

/** Estado de la consulta para la interfaz: etiqueta y acción salen de consultations.presentation.<estado> (ADR-042). */
export const CONSULTATION_PRESENTATION: Record<ConsultationStatus, { className: string }> = {
  draft: { className: "status-warning" },
  validated: { className: "status-success" },
}

export function consultationPresentation(status: ConsultationStatus, t: Translator<"consultations">) {
  return {
    className: CONSULTATION_PRESENTATION[status].className,
    label: t(`presentation.${status}.label`),
    action: t(`presentation.${status}.action`),
  }
}
