import Link from "next/link"
import { DashboardMetrics } from "@/components/dashboard/dashboard-metrics"
import { createClient } from "@/lib/supabase/server"
import { getDoctorDashboardData } from "@/lib/dashboard/queries"
import { getDoctorDashboardPreferences } from "@/lib/dashboard/preferences"

export const dynamic = "force-dynamic"

export default async function MetricsPage() {
  const supabase = await createClient()
  const [data, preferences] = await Promise.all([
    getDoctorDashboardData(supabase),
    getDoctorDashboardPreferences(supabase, { throwOnError: true }),
  ])
  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Métricas</h1>
      <div className="space-y-2 rounded-xl border bg-card p-4 text-sm text-muted-foreground">
        <p>
          Totales, estados, modalidades y descargas: todo tu historial. Actividad diaria: últimos 30 días
          móviles, agrupados por fecha UTC.
        </p>
        <p>
          Estados y modalidades cuentan consultas; género y edad cuentan fichas de pacientes, una vez por
          ficha (sin deduplicación por documento). No son pacientes únicos verificados.
        </p>
        <p>
          Promedio de grabación: suma de duraciones técnicas positivas dividida por consultas con duración
          positiva. Las descargas cuentan eventos, incluidos los repetidos. Las consultas mixtas cuentan en
          uso de audio y de escritura; la distribución las muestra en un grupo separado.
        </p>
      </div>
      <Link className="inline-flex min-h-11 items-center underline" href="/metrics/population">Consultar población atendida por período</Link>
      <DashboardMetrics data={data} initialEnabledMetrics={preferences} />
    </div>
  )
}
