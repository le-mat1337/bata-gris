import { requireAdmin } from "@/lib/admin/auth"
import { getAdminDoctorUsageRows, summarizeUsageOverview } from "@/lib/admin/usage-analytics"
import { normalizeUsageRange, rangeToFilters, usageRangeLabel } from "@/lib/admin/usage-range"
import { AdminPage } from "@/components/admin/admin-page"
import { AdminUsageOverviewCards } from "@/components/admin/admin-usage-overview"
import { AdminDoctorUsageTable } from "@/components/admin/admin-doctor-usage-table"
import { UsageRangeFilter } from "../usage-range-filter"

/** Administración · Uso: métricas agregadas de uso por profesional (no clínicas). */
export const dynamic = "force-dynamic"

export default async function UsagePage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  await requireAdmin()
  const range = normalizeUsageRange((await searchParams).range)
  const rows = await getAdminDoctorUsageRows(rangeToFilters(range))
  const overview = summarizeUsageOverview(rows)
  const ordered = [...rows].sort((a, b) => (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""))
  return (
    <AdminPage section="uso">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body text-ink-muted">{usageRangeLabel(range)}</p>
        <UsageRangeFilter active={range} />
      </div>
      <AdminUsageOverviewCards overview={overview} rows={rows} />
      {overview.totalConsultations === 0 && <p className="text-body-sm text-ink-muted">Sin actividad en este rango. Probá con «Todo».</p>}
      <section aria-labelledby="uso-medicos" className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card">
        <div className="space-y-0.5">
          <h2 id="uso-medicos" className="text-section">
            Por médico
          </h2>
          <p className="text-body-sm text-ink-muted">Datos de uso agregados, sin contenido clínico. Ordenado por última actividad.</p>
        </div>
        <AdminDoctorUsageTable rows={ordered} />
      </section>
    </AdminPage>
  )
}
