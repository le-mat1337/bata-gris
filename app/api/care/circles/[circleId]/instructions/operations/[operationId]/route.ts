import { careFailure } from "@/lib/care/server"
import { instructionClient, instructionResult, uuid } from "@/lib/care/instruction-server"
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ circleId: string; operationId: string }> },
) {
  try {
    const { circleId, operationId } = await params
    const client = await instructionClient(circleId)
    const { data, error } = await client.rpc("care_instruction_operation", {
      p_circle: circleId,
      p_operation: uuid(operationId),
    })
    return await instructionResult(data, error)
  } catch (e) {
    return careFailure(e)
  }
}
