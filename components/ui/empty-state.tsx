import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** Estado vacío común. Un fallo de carga nunca usa este componente: se muestra como error con reintento. */
export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("grid place-items-center gap-3 rounded-card border border-dashed border-line-strong bg-surface p-8 text-center", className)}>
      {icon && <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand-ink [&_svg]:size-5" aria-hidden="true">{icon}</span>}
      <div className="space-y-1">
        <p className="text-block">{title}</p>
        {description && <p className="text-body-sm text-ink-muted">{description}</p>}
      </div>
      {action}
    </div>
  )
}
