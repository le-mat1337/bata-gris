import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

type StatusTone = "brand" | "success" | "warning" | "danger" | "neutral"

/** Etiqueta de estado: un adjetivo con ícono, sin enlace. El color acompaña al texto, no lo reemplaza. */
export function StatusTag({ tone, icon, dashed, className, children }: { tone: StatusTone; icon?: ReactNode; dashed?: boolean; className?: string; children: ReactNode }) {
  return (
    <span className={cn("tag", `tone-${tone}`, dashed && "tag-dashed", className)}>
      {icon}
      {children}
    </span>
  )
}
