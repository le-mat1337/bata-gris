import type { ConsultationStatus } from "./types"
import type { Translator } from "@/lib/i18n/types"
import legacy from "@/messages/es-AR/consultations.json"

/** Estado de la consulta para la interfaz: etiqueta y acción salen de consultations.presentation.<estado> (ADR-042). */
export const CONSULTATION_PRESENTATION: Record<
  ConsultationStatus,
  {
    className: string
    /** @deprecated Texto fijo en español para home-dashboard y dashboard/queries hasta que usen consultationPresentation(). */
    label: string
    /** @deprecated Ídem `label`. */
    action: string
  }
> = {
  draft: { className: "status-warning", ...legacy.presentation.draft },
  validated: { className: "status-success", ...legacy.presentation.validated },
}

export function consultationPresentation(status: ConsultationStatus, t: Translator<"consultations">) {
  return {
    className: CONSULTATION_PRESENTATION[status].className,
    label: t(`presentation.${status}.label`),
    action: t(`presentation.${status}.action`),
  }
}
