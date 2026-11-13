import { careFailure, CareError, privateJson } from "@/lib/care/server"
import {
  cleanupAttachments,
  instructionClient,
  instructionResult,
  parseInstructionCommand,
} from "@/lib/care/instruction-server"
import { instructionListSchema } from "@/lib/care/instructions"
type Context = { params: Promise<{ circleId: string }> }
export async function GET(_request: Request, { params }: Context) {
  try {
    const { circleId } = await params
    const client = await instructionClient(circleId)
    await cleanupAttachments(client, circleId)
    const { data, error } = await client.rpc("care_instruction_read", {
      p_circle: circleId,
    })
    if (error) throw new CareError(503, "careInstructions.errors.loadInstructions")
    if (!data) throw new CareError(404, "common.errors.accessUnavailable")
    return privateJson(instructionListSchema.parse(data))
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { circleId } = await params
    const client = await instructionClient(circleId)
    const command = await parseInstructionCommand(request)
    const { data, error } = await client.rpc("care_instruction_command", {
      p_circle: circleId,
      p_command: command,
    })
    return await instructionResult(data, error)
  } catch (e) {
    return careFailure(e)
  }
}
