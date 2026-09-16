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
      <DashboardMetrics data={data} initialEnabledMetrics={preferences} />
    </div>
  )
}
