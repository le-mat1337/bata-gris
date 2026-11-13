import { useTranslations } from "next-intl"
import { cn } from "@/lib/utils"
import { priorityKey, priorityLabel, type PriorityLevel } from "@/lib/ui-priority"

/** Prioridad orientativa con número, etiqueta y color (nunca solo color). Sirve en servidor y cliente. */
export function PriorityBadge({ level, className }: { level: PriorityLevel; className?: string }) {
  const t = useTranslations("voice")
  return (
    <span className={cn("pri", className)} data-level={priorityKey(level)}>
      <span className="pri-num" aria-hidden="true">{level ?? "–"}</span>
      <span>
        <span className="sr-only">
          {level ? t("priority.srLevel", { level }) : t("priority.srNone")}{" "}
        </span>
        {priorityLabel(level, t)}
      </span>
    </span>
  )
}
