import Link from "next/link"
import { useTranslations } from "next-intl"
import { USAGE_RANGE_OPTIONS, type UsageRange } from "@/lib/admin/usage-range"
import { cn } from "@/lib/utils"

/** Rango del uso por profesional: enlaces a /admin/uso?range=… (el servidor recalcula los agregados). Sin datos clínicos. */
export function UsageRangeFilter({ active }: { active: UsageRange }) {
  const t = useTranslations("admin.usage.range")
  return (
    <nav aria-label={t("label")} className="inline-flex flex-wrap rounded-control border border-line bg-surface-muted p-1">
      {USAGE_RANGE_OPTIONS.map((option) => {
        const isActive = option.value === active
        return (
          <Link
            key={option.value}
            href={`/admin/uso?range=${option.value}`}
            scroll={false}
            aria-current={isActive ? "page" : undefined}
            aria-label={t(`long.${option.key}`)}
            className={cn("inline-flex min-h-9 items-center rounded-md px-3 text-body-sm font-semibold", isActive ? "bg-surface text-ink shadow-card" : "text-ink-muted hover:text-ink")}
          >
            {t(`short.${option.key}`)}
          </Link>
        )
      })}
    </nav>
  )
}
