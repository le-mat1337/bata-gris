import { Stethoscope } from "lucide-react"
import { cn } from "@/lib/utils"
import { APP_NAME } from "@/lib/brand"

/**
 * Marca de BataGris: ícono en un cuadrado índigo + nombre (mockups 01 y 02 del rework).
 * `variant="compact"` muestra solo el ícono.
 */
export function BrandMark({ variant = "full", className }: { variant?: "full" | "compact"; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2.5 text-section font-bold text-ink", className)}>
      <span className="brand-symbol grid h-9 w-9 place-items-center rounded-control">
        <Stethoscope className="h-[1.125rem] w-[1.125rem]" aria-hidden="true" />
      </span>
      {variant === "full" && APP_NAME}
    </span>
  )
}
