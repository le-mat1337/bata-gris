import { careAdministrator } from "@/lib/care/admin"
import { uuid } from "@/lib/care/instruction-server"
import { careFailure, CareError, privateJson } from "@/lib/care/server"
import { careParse, summaryResult } from "@/lib/care/summary-server"
import { recipientCommandSchema } from "@/lib/care/summaries"
type Context = { params: Promise<{ patientId: string }> }
export async function GET(_request: Request, { params }: Context) {
  try {
    const { client } = await careAdministrator(),
      { patientId } = await params
    const { data, error } = await client.rpc("care_summary_admin_read", {
      p_patient: uuid(patientId),
    })
    if (error) throw new CareError(503, "admin.errors.authorizationsUnverified")
    if (!data) throw new CareError(404, "admin.errors.notAvailable")
    return privateJson(data)
  } catch (e) {
    return careFailure(e)
  }
}
export async function POST(request: Request, { params }: Context) {
  try {
    const { actor, client } = await careAdministrator(),
      command = await careParse(request, recipientCommandSchema),
      { patientId } = await params
    const { data, error } = await client.rpc("care_summary_admin_command", {
      p_actor: actor,
      p_patient: uuid(patientId),
      p_command: command,
    })
    return summaryResult(data, error)
  } catch (e) {
    return careFailure(e)
  }
}
