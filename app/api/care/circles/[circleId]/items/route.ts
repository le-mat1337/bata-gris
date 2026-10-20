import { careFailure, CareError, privateJson } from "@/lib/care/server"
import { instructionClient, limitedBody, sameOrigin } from "@/lib/care/instruction-server"
import { circleItemsSchema, itemCommandSchema, itemKindSchema, itemProblem } from "@/lib/care/quick-items"
type Context = { params: Promise<{ circleId: string }> }

// Turnos, médicos del familiar, trámites, gastos y cobertura del círculo (prototipo de la CEO).
function result(data: { status: number; code?: string } | null, error: unknown) {
  if (error || !data) throw new CareError(503, "No pudimos comprobar el resultado. Reintentá.")
  if (data.status === 409) throw new CareError(409, "Otra persona cambió este dato. Actualizá la lista antes de volver a guardar.")
  if (data.status === 404) throw new CareError(404, "Acceso no disponible")
  if (data.status === 403) throw new CareError(403, "Solo quien la escribió puede cambiarla.")
  if (data.status !== 200) throw new CareError(400, data.code === "volume_limit" ? "Se alcanzó el límite de registros." : "Revisá los datos.")
  return data
}
export async function GET(request: Request, { params }: Context) {
  try {
    const { circleId } = await params
    const q = new URL(request.url).searchParams
    if ([...q.keys()].some((k) => k !== "kind") || q.getAll("kind").length !== 1) throw new CareError(400, "Revisá la consulta.")
    const kind = itemKindSchema.safeParse(q.get("kind"))
    if (!kind.success) throw new CareError(400, "Revisá la consulta.")
    const client = await instructionClient(circleId)
    const { data, error } = await client.rpc("care_circle_items_list", { p_circle: circleId, p_kind: kind.data })
    return privateJson(circleItemsSchema.parse(result(data, error)))
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    sameOrigin(request)
    const { circleId } = await params
    let raw: unknown
    try {
      raw = JSON.parse((await limitedBody(request, 20000)).toString("utf8"))
    } catch (e) {
      if (e instanceof CareError) throw e
      throw new CareError(400, "Revisá los datos.")
    }
    const parsed = itemCommandSchema.safeParse(raw)
    if (!parsed.success) throw new CareError(400, "Revisá los datos.")
    const problem = itemProblem(parsed.data)
    if (problem) throw new CareError(400, problem)
    const client = await instructionClient(circleId)
    const c = parsed.data
    const { data, error } = await client.rpc("care_circle_item_write", { p_circle: circleId, p_id: c.id, p_kind: c.kind, p_expected: c.expectedVersion, p_data: c.delete ? null : c.data, p_delete: c.delete })
    return privateJson(result(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
