import { cn } from "@/lib/utils"
import { priorityKey, priorityLabel, type PriorityLevel } from "@/lib/ui-priority"

/** Prioridad orientativa con número, etiqueta y color (nunca solo color). */
export function PriorityBadge({ level, className }: { level: PriorityLevel; className?: string }) {
  return (
    <span className={cn("pri", className)} data-level={priorityKey(level)}>
      <span className="pri-num" aria-hidden="true">{level ?? "–"}</span>
      <span>
        <span className="sr-only">{level ? `Prioridad ${level}: ` : "Prioridad: "}</span>
        {priorityLabel(level)}
      </span>
    </span>
  )
}
