import * as React from "react"
import { CircleAlert } from "lucide-react"
import { cn } from "@/lib/utils"

/** Campo con etiqueta, ayuda y error asociados al control (aria-describedby / aria-invalid). */
export function Field({ id, label, hint, error, className, children }: { id: string; label: React.ReactNode; hint?: React.ReactNode; error?: React.ReactNode; className?: string; children: React.ReactElement<Record<string, unknown>> }) {
  const hintId = hint ? `${id}-ayuda` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined
  const control = React.cloneElement(children, { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-body-sm font-semibold">{label}</label>
      {control}
      {error && <p id={errorId} className="flex items-start gap-1.5 text-body-sm font-medium text-danger-ink"><CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{error}</p>}
      {hint && <p id={hintId} className="text-body-sm text-ink-muted">{hint}</p>}
    </div>
  )
}
