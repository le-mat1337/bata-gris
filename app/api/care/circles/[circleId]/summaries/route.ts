import { instructionClient, uuid } from "@/lib/care/instruction-server"
import { careFailure, CareError, privateJson } from "@/lib/care/server"
import {
  summaryCommandSchema,
  summaryRecordSchema,
  summaryListSchema,
} from "@/lib/care/summaries"
import {
  careParse,
  queryKeys,
  summaryResult,
  summaryExport,
} from "@/lib/care/summary-server"
type Context = { params: Promise<{ circleId: string }> }
export async function GET(request: Request, { params }: Context) {
  try {
    const { circleId } = await params,
      client = await instructionClient(circleId),
      q = new URL(request.url).searchParams
    queryKeys(q, ["id", "preview", "cursor", "operation", "format"])
    if (q.has("operation")) {
      const { data, error } = await client.rpc("care_summary_receipt", {
        p_circle: circleId,
        p_operation: uuid(q.get("operation")!),
      })
      return summaryResult(data, error)
    }
    if (q.has("id")) {
      if (q.has("preview") && q.get("preview") !== "true")
        throw new CareError(400, "careSummaries.errors.query")
      const id = uuid(q.get("id")!)
      const read = async () => {
        const { data, error } = await client.rpc("care_summary_read", {
          p_circle: circleId,
          p_id: id,
          p_preview: q.has("preview"),
        })
        if (error) throw new CareError(503, "careSummaries.errors.summaryLoad")
        if (!data) throw new CareError(404, "common.errors.accessUnavailable")
        return summaryRecordSchema.parse(data)
      }
      return q.has("format")
        ? await summaryExport(q.get("format")!, read)
        : privateJson(await read())
    }
    if (q.has("format") || q.has("preview"))
      throw new CareError(400, "careSummaries.errors.query")
    const { data, error } = await client.rpc("care_summary_list", {
      p_circle: circleId,
      p_cursor: q.has("cursor") ? uuid(q.get("cursor")!) : null,
    })
    if (error) throw new CareError(503, "careSummaries.errors.versionsLoad")
    if (!data) throw new CareError(404, "common.errors.accessUnavailable")
    return privateJson(summaryListSchema.parse(data))
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const command = await careParse(request, summaryCommandSchema),
      { circleId } = await params,
      client = await instructionClient(circleId)
    const { data, error } = await client.rpc("care_summary_command", {
      p_circle: circleId,
      p_command: command,
    })
    return summaryResult(data, error)
  } catch (e) {
    return careFailure(e)
  }
}
