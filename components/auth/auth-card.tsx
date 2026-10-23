import { CircleAlert } from "lucide-react"
import { BrandMark } from "@/components/layout/brand-mark"
import { cn } from "@/lib/utils"

/** Tarjeta única de las pantallas sin sesión del lado médico (mockup 02). */
export function AuthCard({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <main
      id="contenido"
      className="auth-surface flex min-h-dvh items-start justify-center px-4 py-10 sm:items-center sm:py-16"
    >
      <div
        className={cn(
          "w-full rounded-card border-t-4 border-brand bg-surface p-6 shadow-overlay sm:p-8",
          wide ? "max-w-[480px]" : "max-w-[440px]",
        )}
      >
        <BrandMark className="mb-6" />
        {children}
      </div>
    </main>
  )
}

export function AuthHeading({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <h1 className="text-title-sm">{title}</h1>
      {children && <p className="text-body text-ink-muted">{children}</p>}
    </div>
  )
}

export function AuthAlert({ children, tone = "danger" }: { children: React.ReactNode; tone?: "danger" | "info" }) {
  return tone === "danger" ? (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-control border border-danger-border bg-danger-soft p-3 text-body-sm text-danger-ink"
    >
      <CircleAlert className="mt-0.5 size-[1.125rem] shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  ) : (
    <div role="status" className="rounded-control border border-brand-border bg-brand-soft p-3 text-body-sm text-brand-ink">
      {children}
    </div>
  )
}

export const AI_NOTICE =
  "Sistema de apoyo a la decisión clínica no autónomo. Toda salida de IA requiere validación médica. Prototipo con casos ficticios."
