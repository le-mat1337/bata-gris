import { createClient } from "@/lib/supabase/server"
import { POPULATION_KEYS, populationPreferencesSchema } from "@/lib/clinical/contracts"
import { MetricsDashboard } from "@/components/metrics/metrics-dashboard"
export const dynamic = "force-dynamic"
export default async function MetricsPage() {
  const client = await createClient()
  const {
    data: { user },
  } = await client.auth.getUser()
  const [clinical, legacy] = await Promise.all([
    client
      .from("clinical_population_preferences")
      .select("enabled")
      .eq("doctor_id", user?.id ?? "")
      .maybeSingle(),
    client
      .from("doctor_dashboard_preferences")
      .select("enabled_metrics")
      .eq("doctor_id", user?.id ?? "")
      .maybeSingle(),
  ])
  const parsed = populationPreferencesSchema.safeParse(clinical.data)
  const error =
    !!clinical.error || (!clinical.data && !!legacy.error) || (!!clinical.data && !parsed.success)
  const enabled = parsed.success
    ? parsed.data.enabled
    : legacy.data
      ? [
          ...(legacy.data.enabled_metrics.includes("gender_distribution") ? ["genero"] : []),
          ...(legacy.data.enabled_metrics.includes("age_distribution") ? ["edad"] : []),
        ]
      : POPULATION_KEYS.filter((k) => !["genero", "visitas"].includes(k))
  return <MetricsDashboard enabled={enabled} preferenceError={error} />
}
