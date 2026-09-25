import { NextRequest } from "next/server"
import { clinicalSession, privateClinical } from "@/lib/clinical/server"
import { blockSchema, metricsPeriod, metricsSchema } from "@/lib/metrics/clinical"
export async function GET(request: NextRequest) {
  const auth = await clinicalSession()
  if (auth.response) return auth.response
  const params = request.nextUrl.searchParams
  try {
    const period = metricsPeriod(params),
      block = blockSchema.parse(params.get("block")),
      state = params.get("state") ?? "confirmado"
    if (!["confirmado", "provisional"].includes(state))
      return privateClinical({ error: "Estado inválido" }, 400)
    const { data, error } = await auth.client.rpc("metrics_block", {
      p_start: period.start,
      p_end: period.end,
      p_block: block,
      p_state: state,
    })
    const parsed = metricsSchema.safeParse(data)
    if (error || !parsed.success)
      return privateClinical(
        {
          error: "No se pudo consultar este bloque. No equivale a cero registros.",
        },
        503,
      )
    return privateClinical(parsed.data)
  } catch {
    return privateClinical({ error: "Revisá el período y los filtros." }, 400)
  }
}
