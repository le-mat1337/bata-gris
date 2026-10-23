import { initials } from "@/lib/patients/directory"
import { cn } from "@/lib/utils"

const SIZES = { sm: "size-10 text-meta", md: "size-12 text-body-sm", lg: "size-14 text-body" }

/** Iniciales del paciente; decorativo, el nombre siempre está escrito al lado. */
export function PatientAvatar({ name, size = "md", className }: { name: string | null; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("grid shrink-0 place-items-center rounded-full bg-brand-soft font-bold text-brand-ink", SIZES[size], className)}>
      {initials(name)}
    </span>
  )
}
