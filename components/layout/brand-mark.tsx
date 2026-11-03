import { cn } from "@/lib/utils"
import { APP_NAME } from "@/lib/brand"
import { LogoTile } from "@/components/brand/logo"

/**
 * Marca de BataGris: el logo en su baldosa + nombre (CU-13; antes, estetoscopio de los mockups 01 y 02).
 * `variant="compact"` muestra solo el logo.
 */
export function BrandMark({ variant = "full", className }: { variant?: "full" | "compact"; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2.5 text-section font-bold text-ink", className)}>
      <LogoTile />
      {variant === "full" && APP_NAME}
    </span>
  )
}
