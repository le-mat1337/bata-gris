import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { instructionClient, sameOrigin } from "@/lib/care/instruction-server"
import { personalUpdateSchema } from "@/lib/care/personal"
import { personalBody, personalResult } from "@/lib/care/personal-server"
type Context = { params: Promise<{ circleId: string }> }

// CU-11: un integrante activo corrige los datos de una persona cargada por la familia, con versión esperada.
export async function PUT(request: Request, { params }: Context) {
  try {
    sameOrigin(request)
    const { circleId } = await params
    const parsed = personalUpdateSchema.safeParse(await personalBody(request))
    if (!parsed.success) throw new CareError(400, "careNetwork.errors.checkData")
    const client = await instructionClient(circleId)
    const { data, error } = await client.rpc("care_personal_update", { p_circle: circleId, p_command: parsed.data })
    return privateJson(personalResult(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
