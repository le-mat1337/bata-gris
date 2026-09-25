import { METRICS_ZONE, shiftDay, type MetricBlock, type metricsPeriod } from "./clinical"

export function metricsRequest(
  block: MetricBlock,
  period: ReturnType<typeof metricsPeriod>,
  state: string,
) {
  // Only diagnoses depend on their selected state. Equivalent date ranges share data.
  const diagnosisState = block === "diagnosticos" ? state : "confirmado"
  const params = new URLSearchParams({
    period: period.start && period.end ? "custom" : "all",
    block,
    state: diagnosisState,
  })
  if (period.start && period.end) {
    params.set("start", period.start)
    params.set("through", shiftDay(period.end, -1))
  }
  return {
    key: JSON.stringify([
      "clinical-metrics",
      METRICS_ZONE,
      period.start,
      period.end,
      block,
      diagnosisState,
    ]),
    url: `/api/metrics/clinical?${params}`,
  }
}
export type MetricsRequest = ReturnType<typeof metricsRequest>
