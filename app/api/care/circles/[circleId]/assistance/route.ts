import { z } from "zod"
import { careFailure, CareError, privateJson } from "@/lib/care/server"
import { instructionClient, uuid } from "@/lib/care/instruction-server"
import { careParse, queryKeys } from "@/lib/care/summary-server"
import { assistedCommandSchema } from "@/lib/care/assistance"
import { assistanceConfiguration, assistanceReply, runAssistance } from "@/lib/care/assistance-server"
type Context = { params: Promise<{ circleId: string }> }
export const maxDuration = 60
export async function GET(request: Request, { params }: Context) {
  try {
    const { circleId } = await params, client = await instructionClient(circleId), q = new URL(request.url).searchParams
    queryKeys(q, ["operation", "target", "entity"])
    if (q.has("operation")) {
      const { data, error } = await client.rpc("care_assist_read", { p_circle: circleId, p_id: uuid(q.get("operation")!) })
      return await assistanceReply(data, error)
    }
    if (q.has("entity")) {
      const target = q.get("target")
      if (!["instruction", "news", "follow"].includes(target || "")) throw new CareError(400, "careAssist.errors.badQuery")
      const { data, error } = await client.rpc("care_assist_history", { p_circle: circleId, p_target: target, p_id: uuid(q.get("entity")!) })
      if (error) throw new CareError(503, "careAssist.errors.provenance")
      if (!data) throw new CareError(404, "common.errors.accessUnavailable")
      return privateJson({ history: data })
    }
    const { data, error } = await client.rpc("care_assist_preference")
    if (error || !data) throw new CareError(503, "careAssist.errors.unverified")
    return privateJson({ ...data, ...assistanceConfiguration() })
  } catch (e) { return careFailure(e) }
}
export async function POST(request: Request, { params }: Context) {
  try { return await runAssistance(request, (await params).circleId) } catch (e) { return careFailure(e) }
}
export async function DELETE(request: Request, { params }: Context) {
  try {
    const { circleId } = await params, client = await instructionClient(circleId)
    const { operationId } = await careParse(request, z.object({ operationId: z.string().uuid() }).strict())
    const { data, error } = await client.rpc("care_assist_cancel", { p_circle: circleId, p_id: operationId })
    return await assistanceReply(data, error)
  } catch (e) { return careFailure(e) }
}
export async function PUT(request: Request, { params }: Context) {
  try {
    const { circleId } = await params, client = await instructionClient(circleId)
    const input = await careParse(request, assistedCommandSchema)
    const { data, error } = await client.rpc("care_assist_command", { p_circle: circleId, p_input: input })
    return await assistanceReply(data, error)
  } catch (e) { return careFailure(e) }
}
