import Link from "next/link"
import { USAGE_RANGE_OPTIONS, type UsageRange } from "@/lib/admin/usage-range"
import { cn } from "@/lib/utils"

/**
 * Filtro de rango de fecha del panel admin de uso (Sesión 15).
 *
 * Implementado como links a `/admin?range=…` (sin JS de cliente ni date picker):
 * el server component vuelve a calcular los agregados con el rango activo. El
 * rango activo se resalta. No maneja datos clínicos ni PII.
 */
export function UsageRangeFilter({ active }: { active: UsageRange }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {USAGE_RANGE_OPTIONS.map((option) => {
        const isActive = option.value === active
        return (
          <Link
            key={option.value}
            href={`/admin?range=${option.value}`}
            scroll={false}
            aria-current={isActive ? "true" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm transition-colors",
              isActive
                ? "bg-slate-900 text-white"
                : "border border-slate-200 text-slate-600 hover:bg-slate-50",
            )}
          >
            {option.label}
          </Link>
        )
      })}
    </div>
  )
}
