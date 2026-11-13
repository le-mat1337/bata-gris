import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { instructionClient, uuid } from "@/lib/care/instruction-server"
import { instructionDetailSchema } from "@/lib/care/instructions"
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ circleId: string; instructionId: string }> },
) {
  try {
    const { circleId, instructionId } = await params
    const client = await instructionClient(circleId)
    const { data, error } = await client.rpc("care_instruction_read", {
      p_circle: circleId,
      p_id: uuid(instructionId),
    })
    if (error) throw new CareError(503, "careInstructions.errors.loadHistory")
    if (!data) throw new CareError(404, "common.errors.accessUnavailable")
    return privateJson(instructionDetailSchema.parse(data))
  } catch (e) {
    return careFailure(e)
  }
}
