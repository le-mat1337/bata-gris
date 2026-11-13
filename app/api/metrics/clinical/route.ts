import { NextRequest } from "next/server"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { blockSchema, metricsPeriod, metricsSchema } from "@/lib/metrics/clinical"
import { apiError } from "@/lib/care/server"
export async function GET(request: NextRequest) {
  const auth = await clinicalSession()
  if (auth.response) return auth.response
  const params = request.nextUrl.searchParams
  try {
    const period = metricsPeriod(params),
      block = blockSchema.parse(params.get("block")),
      state = params.get("state") ?? "confirmado"
    if (!["confirmado", "provisional"].includes(state)) return apiError(400, "metrics.errors.invalidState")
    const { data, error } = await auth.client.rpc("metrics_block", {
      p_start: period.start,
      p_end: period.end,
      p_block: block,
      p_state: state,
    })
    const parsed = metricsSchema.safeParse(data)
    if (error || !parsed.success) return apiError(503, "metrics.errors.block")
    return privateClinical(parsed.data)
  } catch {
    return apiError(400, "metrics.errors.filters")
  }
}
