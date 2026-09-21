"use client"

import { useState, useSyncExternalStore } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SlidersHorizontal } from "lucide-react"
import { DashboardMetricCard } from "@/components/dashboard/dashboard-metric-card"
import { DashboardPreferencesForm } from "@/components/dashboard/dashboard-preferences-form"
import { DailyActivityChart } from "@/components/dashboard/charts/daily-activity-chart"
import { DistributionBarChart, type BarDatum } from "@/components/dashboard/charts/distribution-bar-chart"
import { DASHBOARD_METRIC_CATALOG, type DashboardMetricKey } from "@/lib/dashboard/metrics"
import type { DoctorDashboardData } from "@/lib/dashboard/queries"

/**
 * Sección "Tus métricas" del dashboard del médico (Sesión 16).
 *
 * Cliente: recibe los agregados YA calculados server-side (RLS, sin contenido
 * clínico ni PII de paciente) y la lista inicial de métricas habilitadas. Decide
 * qué cards/gráficos mostrar según las preferencias, y permite reconfigurarlas
 * vía el formulario (que persiste por API). Renderiza aunque todo esté en cero.
 */

const EMPTY_STATE = "Todavía no hay actividad suficiente para mostrar esta métrica."
const subscribeToHydration = () => () => {}
const clientSnapshot = () => true
const serverSnapshot = () => false

/** Formatea segundos a "M min S s" / "S s" (duración técnica, no clínica). */
function formatDuration(seconds: number): string {
  if (seconds <= 0) return "—"
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (minutes === 0) return `${rest} s`
  if (rest === 0) return `${minutes} min`
  return `${minutes} min ${rest} s`
}

function formatDate(iso: string | null): string {
  if (!iso) return "Sin actividad"
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })
}

/** ¿Alguna barra con valor > 0? Define si el gráfico muestra datos o empty state. */
function hasData(points: { count: number }[]): boolean {
  return points.some((p) => p.count > 0)
}

function ChartCard({
  title,
  hasContent,
  children,
}: {
  title: string
  hasContent: boolean
  children: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-slate-700">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {hasContent ? (
          children
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">{EMPTY_STATE}</p>
        )}
      </CardContent>
    </Card>
  )
}

export function DashboardMetrics({
  data,
  initialEnabledMetrics,
}: {
  data: DoctorDashboardData
  initialEnabledMetrics: DashboardMetricKey[]
}) {
  const [enabled, setEnabled] = useState<Set<DashboardMetricKey>>(new Set(initialEnabledMetrics))
  const [configOpen, setConfigOpen] = useState(false)
  // La zona horaria y los espacios de Intl pueden diferir entre Node y Chromium.
  // La fecha local se presenta después de hidratar, con un primer render idéntico.
  const hydrated = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot)

  const {
    usageSummary,
    dailySeries,
    statusDistribution,
    inputModeDistribution,
    genderDistribution,
    ageDistribution,
  } = data

  // ── Cards escalares ──────────────────────────────────────────────────────
  const cardConfig: Record<string, { label: string; value: string; hint?: string }> = {
    total_consultations: { label: "Total de consultas", value: `${usageSummary.totalConsultations}` },
    validated_consultations: {
      label: "Consultas validadas",
      value: `${usageSummary.validatedConsultations}`,
      hint: `de ${usageSummary.totalConsultations} totales`,
    },
    recording_hours: { label: "Horas registradas", value: `${usageSummary.totalRecordingHours} h` },
    average_recording_duration: {
      label: "Promedio de grabación",
      value: formatDuration(usageSummary.averageRecordingDurationSeconds),
    },
    pdf_downloads: { label: "PDFs descargados", value: `${usageSummary.pdfDownloads}` },
    last_activity: {
      label: "Última actividad",
      value: hydrated || !usageSummary.lastActivityAt ? formatDate(usageSummary.lastActivityAt) : "Cargando fecha…",
    },
  }

  const enabledCards = DASHBOARD_METRIC_CATALOG.filter((m) => m.kind === "card" && enabled.has(m.key))

  // ── Gráficos ───────────────────────────────────────────────────────────────
  const inputModeData: BarDatum[] = inputModeDistribution.map((p) => ({ label: p.inputMode, count: p.count }))
  const statusData: BarDatum[] = statusDistribution.map((p) => ({ label: p.status, count: p.count }))
  const genderData: BarDatum[] = genderDistribution.map((p) => ({ label: p.gender, count: p.count }))
  const ageData: BarDatum[] = ageDistribution.map((p) => ({ label: p.bucket, count: p.count }))

  const showDaily = enabled.has("daily_activity")
  const showInputMode = enabled.has("input_mode_distribution")
  const showStatus = enabled.has("status_distribution")
  const showGender = enabled.has("gender_distribution")
  const showAge = enabled.has("age_distribution")

  const anyChart = showDaily || showInputMode || showStatus || showGender || showAge
  const nothingSelected = enabledCards.length === 0 && !anyChart

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900">Tus métricas</h2>
          <p className="max-w-2xl text-sm text-slate-500">
            Visualizá tu actividad en BataGris. Estos datos son agregados de uso y no incluyen contenido
            clínico.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setConfigOpen((v) => !v)}>
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          Configurar métricas
        </Button>
      </div>

      {configOpen ? (
        <DashboardPreferencesForm
          enabled={[...enabled]}
          onSaved={(next) => {
            setEnabled(new Set(next))
            setConfigOpen(false)
          }}
        />
      ) : null}

      {nothingSelected ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            No hay métricas seleccionadas. Usá “Configurar métricas” para elegir qué ver.
          </CardContent>
        </Card>
      ) : null}

      {enabledCards.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {enabledCards.map((m) => {
            const c = cardConfig[m.key]
            return <DashboardMetricCard key={m.key} label={c.label} value={c.value} hint={c.hint} />
          })}
        </div>
      ) : null}

      {anyChart ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {showDaily ? (
            <ChartCard title="Actividad diaria (últimos 30 días)" hasContent={dailySeries.length > 0}>
              <DailyActivityChart series={dailySeries} />
            </ChartCard>
          ) : null}
          {showInputMode ? (
            <ChartCard title="Modalidad de carga" hasContent={hasData(inputModeData)}>
              <DistributionBarChart data={inputModeData} color="#0d9488" />
            </ChartCard>
          ) : null}
          {showStatus ? (
            <ChartCard title="Estados de consultas" hasContent={hasData(statusData)}>
              <dl className="space-y-3">
                {statusData.map(({ label, count }) => (
                  <div key={label} className="flex items-start justify-between gap-4 border-b pb-2">
                    <dt className="min-w-0 text-sm text-muted-foreground">{label}</dt>
                    <dd className="font-semibold tabular-nums">{count}</dd>
                  </div>
                ))}
              </dl>
            </ChartCard>
          ) : null}
          {showGender ? (
            <ChartCard title="Distribución por género" hasContent={hasData(genderData)}>
              <DistributionBarChart data={genderData} color="#8b5cf6" angledTicks />
            </ChartCard>
          ) : null}
          {showAge ? (
            <ChartCard title="Distribución por edad" hasContent={hasData(ageData)}>
              <DistributionBarChart data={ageData} color="#d97706" angledTicks />
            </ChartCard>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
