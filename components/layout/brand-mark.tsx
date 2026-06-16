import { Stethoscope } from "lucide-react"
import { cn } from "@/lib/utils"
import { APP_NAME } from "@/lib/brand"

/**
 * Marca de BataGris: ícono en un cuadrado redondeado teal suave + wordmark.
 * `variant="full"` muestra el nombre; `variant="compact"` solo el ícono.
 * `size` ajusta el ícono/tipografía para headers vs. pantallas de acceso.
 */
interface BrandMarkProps {
  variant?: "full" | "compact"
  size?: "sm" | "md" | "lg"
  className?: string
}

const ICON_BOX = {
  sm: "h-8 w-8 rounded-lg",
  md: "h-10 w-10 rounded-xl",
  lg: "h-12 w-12 rounded-2xl",
}

const ICON = {
  sm: "h-4 w-4",
  md: "h-5 w-5",
  lg: "h-6 w-6",
}

const TEXT = {
  sm: "text-base",
  md: "text-lg",
  lg: "text-2xl",
}

export function BrandMark({ variant = "full", size = "md", className }: BrandMarkProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "flex items-center justify-center bg-accent text-primary ring-1 ring-primary/10",
          ICON_BOX[size],
        )}
      >
        <Stethoscope className={ICON[size]} aria-hidden="true" />
      </span>
      {variant === "full" && (
        <span className={cn("font-semibold tracking-tight text-slate-900", TEXT[size])}>{APP_NAME}</span>
      )}
    </span>
  )
}
