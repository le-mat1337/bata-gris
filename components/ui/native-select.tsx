import * as React from "react"
import { cn } from "@/lib/utils"

/** Select nativo con el estilo único de campo: en celulares conserva el selector del sistema. */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => <select ref={ref} className={cn("field-input", className)} {...props} />,
)
NativeSelect.displayName = "NativeSelect"
