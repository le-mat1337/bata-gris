import type { ReactNode } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { cn } from "@/lib/utils"

/** Encabezado común: volver, un único título de página, una línea de contexto y las acciones. */
export function PageHeader({ title, description, back, actions, className, children }: { title: ReactNode; description?: ReactNode; back?: { href: string; label: string }; actions?: ReactNode; className?: string; children?: ReactNode }) {
  return (
    <header className={cn("space-y-3", className)}>
      {back && (
        <Link href={back.href} className="inline-flex min-h-11 items-center gap-2 text-body-sm font-semibold text-brand-ink hover:underline">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-title-sm break-words sm:text-title">{title}</h1>
          {description && <p className="text-body text-ink-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </header>
  )
}
