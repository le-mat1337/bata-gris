import { instructionClient, uuid } from "@/lib/care/instruction-server"
import { careFailure, CareError, privateJson } from "@/lib/care/server"
import {
  newsCommandSchema,
  newsDetailSchema,
  newsListSchema,
  newsCategorySchema,
} from "@/lib/care/news"
import { careParse, queryKeys, summaryResult } from "@/lib/care/summary-server"
import { validDate } from "@/lib/care/instructions"
type Context = { params: Promise<{ circleId: string }> }
export async function GET(request: Request, { params }: Context) {
  try {
    const { circleId } = await params,
      client = await instructionClient(circleId),
      q = new URL(request.url).searchParams
    queryKeys(q, [
      "id",
      "cursor",
      "category",
      "from",
      "to",
      "zone",
      "withdrawn",
      "operation",
    ])
    if (q.has("operation")) {
      const { data, error } = await client.rpc("care_summary_receipt", {
        p_circle: circleId,
        p_operation: uuid(q.get("operation")!),
      })
      return summaryResult(data, error)
    }
    if (
      ["from", "to"].some((k) => q.has(k) && !validDate(q.get(k)!)) ||
      (q.has("category") &&
        !newsCategorySchema.safeParse(q.get("category")).success) ||
      (q.has("withdrawn") && q.get("withdrawn") !== "true")
    )
      throw new CareError(400, "careSummaries.errors.filters")
    const { data, error } = await client.rpc("care_news_read", {
      p_circle: circleId,
      p_id: q.has("id") ? uuid(q.get("id")!) : null,
      p_cursor: q.has("cursor") ? uuid(q.get("cursor")!) : null,
      p_category: q.get("category"),
      p_from: q.get("from"),
      p_to: q.get("to"),
      p_zone: q.get("zone") || "UTC",
      p_withdrawn: q.has("withdrawn"),
    })
    if (error) throw new CareError(503, "careSummaries.errors.newsLoad")
    if (!data) throw new CareError(404, "common.errors.accessUnavailable")
    return privateJson(
      q.has("id") ? newsDetailSchema.parse(data) : newsListSchema.parse(data),
    )
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const command = await careParse(request, newsCommandSchema),
      { circleId } = await params,
      client = await instructionClient(circleId)
    const { data, error } = await client.rpc("care_news_command", {
      p_circle: circleId,
      p_command: command,
    })
    return summaryResult(data, error)
  } catch (e) {
    return careFailure(e)
  }
}
