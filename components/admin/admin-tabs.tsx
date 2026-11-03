import Link from "next/link"
import { cn } from "@/lib/utils"

export type AdminSection = "personal" | "uso" | "hospitales" | "cuidado" | "web"
const SECTIONS: [AdminSection, string, string][] = [
  ["personal", "Personal", "/admin"],
  ["uso", "Uso", "/admin/uso"],
  ["hospitales", "Hospitales", "/admin/hospitals"],
  ["cuidado", "Cuidado", "/admin/cuidado"],
  ["web", "Web", "/admin/web"],
]

/** Secciones de Administración: enlaces con la sección actual marcada. */
export function AdminTabs({ section }: { section: AdminSection }) {
  return (
    <nav aria-label="Secciones de administración" className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
      {SECTIONS.map(([key, label, href]) => (
        <Link
          key={key}
          href={href}
          aria-current={key === section ? "page" : undefined}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-body-sm font-semibold",
            key === section ? "border-brand text-brand-ink" : "border-transparent text-ink-muted hover:text-ink",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
