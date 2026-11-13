import { Ban, Check, Clock3, LogIn, LogOut, PlayCircle, X, type LucideIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { StatusTag } from "@/components/ui/status-tag"

type Tone = "brand" | "success" | "warning" | "danger" | "neutral"
/** Estado del turno: etiqueta, ícono y color (rework L4). El color nunca va solo. */
export const APPOINTMENT_STATE: Record<string, { tone: Tone; Icon: LucideIcon; dashed?: boolean }> = {
  scheduled: { tone: "brand", Icon: Clock3 },
  waiting: { tone: "warning", Icon: LogIn },
  in_progress: { tone: "success", Icon: PlayCircle },
  attended: { tone: "neutral", Icon: Check },
  absent: { tone: "neutral", Icon: Ban, dashed: true },
  left: { tone: "neutral", Icon: LogOut, dashed: true },
  cancelled: { tone: "danger", Icon: X },
}

export function AppointmentTag({ state, className }: { state: string; className?: string }) {
  const t = useTranslations("schedule")
  const meta = APPOINTMENT_STATE[state] ?? APPOINTMENT_STATE.scheduled
  return (
    <StatusTag tone={meta.tone} dashed={meta.dashed} icon={<meta.Icon aria-hidden="true" />} className={className}>
      {t("appointmentState", { state })}
    </StatusTag>
  )
}
