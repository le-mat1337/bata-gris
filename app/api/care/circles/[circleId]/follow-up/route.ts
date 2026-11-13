import { CareError, careFailure, privateJson } from "@/lib/care/server"
import {
  instructionClient,
  instructionResult,
  limitedBody,
  sameOrigin,
  uuid,
} from "@/lib/care/instruction-server"
import { followCommandSchema, followListSchema, followReadSchema } from "@/lib/care/follow-up"
import { validDate } from "@/lib/care/instructions"
type Context = { params: Promise<{ circleId: string }> }
export async function GET(request: Request, { params }: Context) {
  try {
    const { circleId } = await params
    const client = await instructionClient(circleId)
    const q = new URL(request.url).searchParams
    if ([...q.keys()].some((k) => !["schedule", "from", "to", "operation", "cursor"].includes(k)))
      throw new CareError(400, "careInstructions.errors.reviewQuery")
    if (q.has("operation")) {
      const { data, error } = await client.rpc("care_follow_receipt", {
        p_circle: circleId,
        p_operation: uuid(q.get("operation")!),
      })
      return await instructionResult(data, error)
    }
    if (q.has("schedule")) {
      const from = q.get("from") || "",
        to = q.get("to") || ""
      if (
        !validDate(from) ||
        !validDate(to) ||
        to < from ||
        (Date.parse(to) - Date.parse(from)) / 86400000 > 30
      )
        throw new CareError(400, "careFollowUp.errors.range")
      const { data, error } = await client.rpc("care_follow_read", {
        p_circle: circleId,
        p_schedule: uuid(q.get("schedule")!),
        p_from: from,
        p_to: to,
      })
      if (error) throw new CareError(503, "careFollowUp.errors.readFailed")
      if (!data) throw new CareError(404, "common.errors.accessUnavailable")
      return privateJson(followReadSchema.parse(data))
    }
    const { data, error } = await client.rpc("care_follow_list", {
      p_circle: circleId,
      p_cursor: q.has("cursor") ? uuid(q.get("cursor")!) : null,
    })
    if (error) throw new CareError(503, "careFollowUp.errors.readFailed")
    if (!data) throw new CareError(404, "common.errors.accessUnavailable")
    return privateJson(followListSchema.parse(data))
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    sameOrigin(request)
    const { circleId } = await params
    const client = await instructionClient(circleId)
    let input: unknown
    try {
      input = JSON.parse((await limitedBody(request, 65536)).toString("utf8"))
    } catch (e) {
      if (e instanceof CareError) throw e
      throw new CareError(400, "careInstructions.errors.reviewPayload")
    }
    const parsed = followCommandSchema.safeParse(input)
    if (!parsed.success) throw new CareError(400, "careFollowUp.errors.reviewFields")
    const { data, error } = await client.rpc("care_follow_command", {
      p_circle: circleId,
      p_command: parsed.data,
    })
    return await instructionResult(data, error)
  } catch (e) {
    return careFailure(e)
  }
}
