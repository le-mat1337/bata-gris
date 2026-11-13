import { CareError, careFailure, privateJson } from "@/lib/care/server"
import { sameOrigin } from "@/lib/care/instruction-server"
import { wellbeingClient } from "@/lib/care/wellbeing-server"
import { personalCreateSchema } from "@/lib/care/personal"
import { personalBody, personalResult } from "@/lib/care/personal-server"

// CU-11: la cuenta de cuidado carga a una persona nueva, sin hospital, y queda como cuidador/a.
// Sesión ordinaria; la RPC comprueba el perfil de cuidado, valida y limita.
export async function POST(request: Request) {
  try {
    sameOrigin(request)
    const parsed = personalCreateSchema.safeParse(await personalBody(request))
    if (!parsed.success) throw new CareError(400, "careNetwork.errors.checkData")
    const client = await wellbeingClient()
    const { data, error } = await client.rpc("care_personal_create", { p_command: parsed.data })
    return privateJson(personalResult(data, error))
  } catch (e) {
    return careFailure(e)
  }
}
